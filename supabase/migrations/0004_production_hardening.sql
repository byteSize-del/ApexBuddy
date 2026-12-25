-- ═══════════════════════════════════════════════════════════════════════════
-- ApexBuddy — Supabase migration 0004_production_hardening.sql
-- Run this in: Supabase Dashboard → SQL Editor → New query → Run
-- Run it AFTER 0003_cooldowns.sql. Safe to re-run (idempotent).
--
-- ⚠ Deploy order: run this migration BEFORE deploying the app version that
--   uses private Realtime channels and the YouTube relay rate limiter.
--   Until it is applied, private channels are rejected by Realtime.
--
-- Adds:
--   1. public.api_rate_limits + check_rate_limit() — Postgres-backed per-user
--      rate limiter for the YouTube relay.
--   2. public.viewer_points_stats() — whole-table totals for the Points page.
--   3. Indexes for filtered trigger-log queries.
--   4. Realtime Authorization RLS policies on realtime.messages for private
--      broadcast channels named `apexbuddy:<overlay_key>` (owner = publish +
--      read; anonymous OBS overlay = read only when the key exists).
-- ═══════════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────────
-- 1. API RATE LIMITS (fixed-window counter per user + bucket)
--    Only touched through check_rate_limit() (SECURITY DEFINER). RLS is on and
--    there are no policies, so authenticated/anon clients cannot read or write
--    this table directly.
-- ───────────────────────────────────────────────────────────────────────────

create table if not exists public.api_rate_limits (
  user_id      uuid not null references auth.users (id) on delete cascade,
  bucket       text not null check (char_length(bucket) between 1 and 64),
  window_start timestamptz not null,
  count        integer not null default 0 check (count >= 0),
  primary key (user_id, bucket)
);

alter table public.api_rate_limits enable row level security;
revoke all on table public.api_rate_limits from public, anon, authenticated;

-- Atomically increments the caller's counter for p_bucket in the current fixed
-- window of p_window_sec seconds and reports whether they are still under
-- p_limit. Returns:
--   { allowed: boolean, count: integer, limit: integer, retry_after_sec: integer }
create or replace function public.check_rate_limit(
  p_bucket text,
  p_limit integer,
  p_window_sec integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid          uuid := auth.uid();
  v_bucket       text := left(btrim(coalesce(p_bucket, '')), 64);
  v_limit        integer := coalesce(p_limit, 240);
  v_window       integer := coalesce(p_window_sec, 60);
  v_now          timestamptz := now();
  v_window_start timestamptz;
  v_row          public.api_rate_limits%rowtype;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if v_bucket = '' then
    raise exception 'invalid_bucket' using errcode = '22023';
  end if;
  if v_limit < 1 or v_limit > 10000 then
    raise exception 'invalid_limit' using errcode = '22023';
  end if;
  if v_window < 1 or v_window > 86400 then
    raise exception 'invalid_window' using errcode = '22023';
  end if;

  v_window_start := to_timestamp(floor(extract(epoch from v_now) / v_window) * v_window);

  insert into public.api_rate_limits (user_id, bucket, window_start, count)
  values (v_uid, v_bucket, v_window_start, 1)
  on conflict (user_id, bucket) do update
    set window_start = excluded.window_start,
        count = case
          when public.api_rate_limits.window_start = excluded.window_start
            then public.api_rate_limits.count + 1
          else 1
        end
  returning * into v_row;

  return jsonb_build_object(
    'allowed', v_row.count <= v_limit,
    'count', v_row.count,
    'limit', v_limit,
    'retry_after_sec', greatest(
      1,
      ceil(extract(epoch from (v_window_start + make_interval(secs => v_window) - v_now)))::integer
    )
  );
end;
$$;

revoke all on function public.check_rate_limit(text, integer, integer) from public, anon;
grant execute on function public.check_rate_limit(text, integer, integer) to authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- 2. VIEWER POINTS STATS (whole-table totals, not limited to one page)
--    SECURITY DEFINER so totals cover every viewer row while still filtering
--    to auth.uid(). Returns zeroed totals for unauthenticated callers.
-- ───────────────────────────────────────────────────────────────────────────

create or replace function public.viewer_points_stats()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'viewer_count', count(*),
    'with_points_count', count(*) filter (where v.points > 0),
    'total_points', coalesce(sum(v.points), 0),
    'total_earned', coalesce(sum(v.total_earned), 0),
    'total_spent', coalesce(sum(v.total_spent), 0)
  )
  from public.viewer_points v
  where v.user_id = (select auth.uid());
$$;

revoke all on function public.viewer_points_stats() from public, anon;
grant execute on function public.viewer_points_stats() to authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- 3. TRIGGER LOG INDEXES for status/source filtered Activity Log queries
-- ───────────────────────────────────────────────────────────────────────────

create index if not exists trigger_logs_user_status_created_idx
  on public.trigger_logs (user_id, status, created_at desc);

create index if not exists trigger_logs_user_source_created_idx
  on public.trigger_logs (user_id, source, created_at desc);

-- ───────────────────────────────────────────────────────────────────────────
-- 4. REALTIME AUTHORIZATION — private broadcast channels
--    Topic format: apexbuddy:<lowercased overlay_key uuid>
--
--    The overlay is anonymous and public.profiles is RLS-protected, so the
--    topic-to-profile checks live in tiny SECURITY DEFINER boolean helpers.
--    They only ever answer yes/no for an exact overlay key and never reveal
--    user ids, emails or overlay keys.
--
--    NOTE: RLS is already enabled on realtime.messages and the migration role
--    cannot ALTER that table. Do NOT add ALTER TABLE ... ENABLE ROW LEVEL
--    SECURITY here — creating/dropping policies is allowed and sufficient.
--
--    MANUAL STEP: in Supabase Dashboard → Realtime → Settings, turn OFF
--    "Allow public access" (as recommended by Supabase's Realtime
--    Authorization docs) so only authorized private channels can be joined.
-- ───────────────────────────────────────────────────────────────────────────

create or replace function public.realtime_overlay_topic_exists(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p_topic = 'apexbuddy:' || lower(p.overlay_key::text)
  );
$$;

revoke all on function public.realtime_overlay_topic_exists(text) from public;
grant execute on function public.realtime_overlay_topic_exists(text) to anon;

create or replace function public.realtime_owner_owns_topic(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p_topic = 'apexbuddy:' || lower(p.overlay_key::text)
  );
$$;

revoke all on function public.realtime_owner_owns_topic(text) from public;
grant execute on function public.realtime_owner_owns_topic(text) to authenticated;

-- Owner (signed-in dashboard) may read / join their own overlay topic.
drop policy if exists "apexbuddy_owner_read_broadcast" on realtime.messages;
create policy "apexbuddy_owner_read_broadcast"
  on realtime.messages
  for select
  to authenticated
  using (
    extension = 'broadcast'
    and public.realtime_owner_owns_topic((select realtime.topic()))
  );

-- Owner may publish broadcasts to their own overlay topic.
drop policy if exists "apexbuddy_owner_send_broadcast" on realtime.messages;
create policy "apexbuddy_owner_send_broadcast"
  on realtime.messages
  for insert
  to authenticated
  with check (
    extension = 'broadcast'
    and public.realtime_owner_owns_topic((select realtime.topic()))
  );

-- Anonymous OBS overlay may only receive broadcasts on existing overlay topics.
drop policy if exists "apexbuddy_overlay_read_broadcast" on realtime.messages;
create policy "apexbuddy_overlay_read_broadcast"
  on realtime.messages
  for select
  to anon
  using (
    extension = 'broadcast'
    and public.realtime_overlay_topic_exists((select realtime.topic()))
  );
