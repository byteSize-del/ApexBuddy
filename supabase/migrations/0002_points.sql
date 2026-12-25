-- ═══════════════════════════════════════════════════════════════════════════
-- ApexBuddy — Supabase migration 0002_points.sql
-- Run this in: Supabase Dashboard → SQL Editor → New query → Run
-- Run it AFTER 0001_init.sql. Safe to re-run (idempotent).
--
-- Adds the Viewer Loyalty Points system:
--   • commands.point_cost (0 = free) — paid chat commands
--   • profiles points rules + overlay leaderboard settings
--   • public.viewer_points (per-streamer viewer balances, RLS read-own only)
--   • trigger_logs.status gains 'insufficient_points'
--   • RPCs: award_chat_points(), spend_viewer_points(),
--           adjust_viewer_points(), get_overlay_leaderboard()
-- ═══════════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────────
-- 1. PROFILE + COMMAND COLUMNS
-- ───────────────────────────────────────────────────────────────────────────

alter table public.profiles
  add column if not exists points_per_message       integer not null default 10,
  add column if not exists points_chat_cooldown_sec integer not null default 30,
  add column if not exists points_starting_balance  integer not null default 100,
  add column if not exists overlay_leaderboard_enabled boolean not null default false,
  add column if not exists overlay_leaderboard_size    integer not null default 5;

alter table public.profiles drop constraint if exists profiles_points_per_message_check;
alter table public.profiles
  add constraint profiles_points_per_message_check
  check (points_per_message between 0 and 1000);

alter table public.profiles drop constraint if exists profiles_points_chat_cooldown_sec_check;
alter table public.profiles
  add constraint profiles_points_chat_cooldown_sec_check
  check (points_chat_cooldown_sec between 0 and 3600);

alter table public.profiles drop constraint if exists profiles_points_starting_balance_check;
alter table public.profiles
  add constraint profiles_points_starting_balance_check
  check (points_starting_balance between 0 and 1000000);

alter table public.profiles drop constraint if exists profiles_overlay_leaderboard_size_check;
alter table public.profiles
  add constraint profiles_overlay_leaderboard_size_check
  check (overlay_leaderboard_size between 1 and 20);

alter table public.commands
  add column if not exists point_cost integer not null default 0;

alter table public.commands drop constraint if exists commands_point_cost_check;
alter table public.commands
  add constraint commands_point_cost_check
  check (point_cost between 0 and 1000000);

-- ───────────────────────────────────────────────────────────────────────────
-- 2. VIEWER POINTS TABLE
--    One row per (streamer, viewer). viewer_key is:
--      "yt:<authorChannelId>"                    when YouTube gives us the channel id
--      "name:<lowercased author display name>"   otherwise
-- ───────────────────────────────────────────────────────────────────────────

create table if not exists public.viewer_points (
  user_id        uuid not null references public.profiles (id) on delete cascade,
  viewer_key     text not null check (char_length(viewer_key) between 1 and 160),
  display_name   text not null default 'Viewer' check (char_length(display_name) between 1 and 80),
  points         integer not null default 0 check (points between 0 and 1000000000),
  total_earned   integer not null default 0 check (total_earned between 0 and 1000000000),
  total_spent    integer not null default 0 check (total_spent between 0 and 1000000000),
  last_earned_at timestamptz,
  first_seen_at  timestamptz not null default now(),
  last_seen_at   timestamptz not null default now(),
  primary key (user_id, viewer_key)
);

create index if not exists viewer_points_user_points_idx
  on public.viewer_points (user_id, points desc, display_name asc);

create index if not exists viewer_points_user_last_seen_idx
  on public.viewer_points (user_id, last_seen_at desc);

-- ───────────────────────────────────────────────────────────────────────────
-- 3. TRIGGER LOG STATUS: add 'insufficient_points'
--    (0001 declared the check inline on the column, so Postgres named it
--     trigger_logs_status_check.)
-- ───────────────────────────────────────────────────────────────────────────

alter table public.trigger_logs drop constraint if exists trigger_logs_status_check;
alter table public.trigger_logs
  add constraint trigger_logs_status_check
  check (status in ('played', 'cooldown', 'insufficient_points'));

-- ───────────────────────────────────────────────────────────────────────────
-- 4. ROW LEVEL SECURITY — viewer_points
--    The dashboard may read its own viewers. All writes go through the
--    SECURITY DEFINER RPCs below so balances, totals and clamps stay atomic.
-- ───────────────────────────────────────────────────────────────────────────

alter table public.viewer_points enable row level security;

revoke all on table public.viewer_points from anon, authenticated;
grant select on table public.viewer_points to authenticated;

drop policy if exists "viewer_points_select_own" on public.viewer_points;
create policy "viewer_points_select_own"
  on public.viewer_points for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- ───────────────────────────────────────────────────────────────────────────
-- 5. RPC: AWARD CHAT POINTS (owner only, called as chat messages arrive)
--    • First sight of a viewer creates their row with the starting balance.
--    • Every chat message earns points_per_message, rate-limited per viewer
--      by points_chat_cooldown_sec (last_earned_at). The first message also
--      earns immediately on top of the starting balance.
--    • points_per_message = 0 pauses chat earning (starting balance still
--      applies to new viewers).
-- ───────────────────────────────────────────────────────────────────────────

create or replace function public.award_chat_points(p_viewer_key text, p_display_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := auth.uid();
  v_key       text := left(btrim(coalesce(p_viewer_key, '')), 160);
  v_name      text := left(btrim(coalesce(nullif(p_display_name, ''), 'Viewer')), 80);
  v_profile   public.profiles%rowtype;
  v_row       public.viewer_points%rowtype;
  v_created   boolean := false;
  v_bonus     integer := 0;
  v_chat      integer := 0;
  v_awarded   integer := 0;
  v_can_earn  boolean := false;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if v_key = '' then
    raise exception 'invalid_viewer_key' using errcode = '22023';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if not found then
    raise exception 'profile_not_found' using errcode = 'P0002';
  end if;

  insert into public.viewer_points (user_id, viewer_key, display_name, points, total_earned)
  values (v_uid, v_key, v_name, v_profile.points_starting_balance, v_profile.points_starting_balance)
  on conflict (user_id, viewer_key) do nothing;

  if found then
    v_created := true;
    v_bonus := v_profile.points_starting_balance;
  end if;

  select * into v_row
    from public.viewer_points
   where user_id = v_uid and viewer_key = v_key
   for update;

  v_can_earn := v_profile.points_per_message > 0
    and (
      v_row.last_earned_at is null
      or now() - v_row.last_earned_at >= make_interval(secs => v_profile.points_chat_cooldown_sec)
    );

  if v_can_earn then
    v_chat := v_profile.points_per_message;
    update public.viewer_points
       set points         = least(1000000000, points + v_chat),
           total_earned   = total_earned + (least(1000000000, points + v_chat) - points),
           display_name   = v_name,
           last_earned_at = now(),
           last_seen_at   = now()
     where user_id = v_uid and viewer_key = v_key
     returning * into v_row;
  else
    update public.viewer_points
       set display_name = v_name,
           last_seen_at = now()
     where user_id = v_uid and viewer_key = v_key
     returning * into v_row;
  end if;

  v_awarded := v_bonus + v_chat;

  return jsonb_build_object(
    'viewer_key', v_row.viewer_key,
    'display_name', v_row.display_name,
    'points', v_row.points,
    'awarded', v_awarded,
    'chat_points', v_chat,
    'starting_bonus', v_bonus,
    'created', v_created
  );
end;
$$;

revoke all on function public.award_chat_points(text, text) from public, anon;
grant execute on function public.award_chat_points(text, text) to authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- 6. RPC: SPEND VIEWER POINTS (owner only)
--    Atomically checks + deducts. Returns ok=false with a reason when the
--    viewer is unknown ("not_found") or short on points ("insufficient").
-- ───────────────────────────────────────────────────────────────────────────

create or replace function public.spend_viewer_points(p_viewer_key text, p_cost integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_key  text := left(btrim(coalesce(p_viewer_key, '')), 160);
  v_cost integer := coalesce(p_cost, 0);
  v_row  public.viewer_points%rowtype;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if v_key = '' then
    raise exception 'invalid_viewer_key' using errcode = '22023';
  end if;
  if v_cost < 0 or v_cost > 1000000 then
    raise exception 'invalid_cost' using errcode = '22023';
  end if;

  select * into v_row
    from public.viewer_points
   where user_id = v_uid and viewer_key = v_key
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found', 'points', 0, 'cost', v_cost, 'missing', v_cost);
  end if;

  if v_cost = 0 then
    return jsonb_build_object('ok', true, 'points', v_row.points, 'spent', 0, 'cost', 0);
  end if;

  if v_row.points < v_cost then
    return jsonb_build_object(
      'ok', false,
      'reason', 'insufficient',
      'points', v_row.points,
      'cost', v_cost,
      'missing', v_cost - v_row.points
    );
  end if;

  update public.viewer_points
     set points      = points - v_cost,
         total_spent = total_spent + v_cost
   where user_id = v_uid and viewer_key = v_key
   returning * into v_row;

  return jsonb_build_object('ok', true, 'points', v_row.points, 'spent', v_cost, 'cost', v_cost);
end;
$$;

revoke all on function public.spend_viewer_points(text, integer) from public, anon;
grant execute on function public.spend_viewer_points(text, integer) to authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- 7. RPC: MANUALLY ADJUST VIEWER POINTS (owner only)
--    Positive delta adds (clamped at 1,000,000,000 balance); negative delta
--    deducts and clamps at 0. Creates the viewer row with 0 points if the
--    streamer grants points to someone who has never chatted.
-- ───────────────────────────────────────────────────────────────────────────

create or replace function public.adjust_viewer_points(p_viewer_key text, p_display_name text, p_delta integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_key     text := left(btrim(coalesce(p_viewer_key, '')), 160);
  v_name    text := left(btrim(coalesce(nullif(p_display_name, ''), 'Viewer')), 80);
  v_delta   integer := coalesce(p_delta, 0);
  v_row     public.viewer_points%rowtype;
  v_before  integer;
  v_applied integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if v_key = '' then
    raise exception 'invalid_viewer_key' using errcode = '22023';
  end if;
  if v_delta = 0 or abs(v_delta) > 1000000 then
    raise exception 'invalid_delta' using errcode = '22023';
  end if;

  insert into public.viewer_points (user_id, viewer_key, display_name, points, total_earned)
  values (v_uid, v_key, v_name, 0, 0)
  on conflict (user_id, viewer_key) do nothing;

  select * into v_row
    from public.viewer_points
   where user_id = v_uid and viewer_key = v_key
   for update;

  v_before := v_row.points;

  if v_delta > 0 then
    update public.viewer_points
       set points       = least(1000000000, points + v_delta),
           total_earned = total_earned + (least(1000000000, points + v_delta) - points),
           display_name = v_name,
           last_seen_at = now()
     where user_id = v_uid and viewer_key = v_key
     returning * into v_row;
  else
    update public.viewer_points
       set points      = greatest(0, points + v_delta),
           total_spent = total_spent + (points - greatest(0, points + v_delta)),
           display_name = v_name,
           last_seen_at = now()
     where user_id = v_uid and viewer_key = v_key
     returning * into v_row;
  end if;

  v_applied := v_row.points - v_before;

  return jsonb_build_object(
    'viewer_key', v_row.viewer_key,
    'display_name', v_row.display_name,
    'points', v_row.points,
    'applied', v_applied,
    'delta', v_delta
  );
end;
$$;

revoke all on function public.adjust_viewer_points(text, text, integer) from public, anon;
grant execute on function public.adjust_viewer_points(text, text, integer) to authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- 8. RPC: SANITIZED OVERLAY LEADERBOARD (called by the anonymous OBS overlay)
--    Input: the secret overlay_key UUID. Returns null when the key is unknown.
--    Output: { enabled, size, entries: [{ rank, display_name, points }] }.
--    No user ids, emails, viewer keys or tokens ever leave the database.
-- ───────────────────────────────────────────────────────────────────────────

create or replace function public.get_overlay_leaderboard(p_key uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_enabled boolean;
  v_size    integer;
  v_entries jsonb;
begin
  select p.id, p.overlay_leaderboard_enabled, p.overlay_leaderboard_size
    into v_user_id, v_enabled, v_size
    from public.profiles p
   where p.overlay_key = p_key;

  if v_user_id is null then
    return null;
  end if;

  if not v_enabled then
    return jsonb_build_object('enabled', false, 'size', v_size, 'entries', '[]'::jsonb);
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('rank', t.rn, 'display_name', t.display_name, 'points', t.points)
      order by t.rn
    ),
    '[]'::jsonb
  )
    into v_entries
    from (
      select
        row_number() over (order by v.points desc, v.display_name asc) as rn,
        v.display_name,
        v.points
      from public.viewer_points v
      where v.user_id = v_user_id
        and v.points > 0
      order by v.points desc, v.display_name asc
      limit v_size
    ) t;

  return jsonb_build_object('enabled', true, 'size', v_size, 'entries', v_entries);
end;
$$;

revoke all on function public.get_overlay_leaderboard(uuid) from public;
grant execute on function public.get_overlay_leaderboard(uuid) to anon, authenticated;
