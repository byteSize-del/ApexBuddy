-- ═══════════════════════════════════════════════════════════════════════════
-- ApexBuddy — Supabase migration 0006_public_commands.sql
-- Run this in: Supabase Dashboard → SQL Editor → New query → Run
-- Run it AFTER 0005_chat_bot.sql. Safe to re-run (idempotent).
--
-- Adds:
--   1. public.profiles.public_slug — clean unique URL slug for /commands/[channel]
--   2. public.slugify_channel(text) — deterministic URL-safe slug helper
--   3. Trigger assigning a unique public_slug automatically when a channel links
--   4. Backfill for existing profiles
--   5. Sanitized SECURITY DEFINER RPC public.get_public_commands(p_channel text)
--      returning only public channel info + enabled sound/text commands
--      (never emails, user IDs, overlay keys, tokens, audio URLs, or timers)
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Slug helper ------------------------------------------------------------
create or replace function public.slugify_channel(p_raw text)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(btrim(coalesce(p_raw, ''))), '^@+', ''),
        '[^a-z0-9]+', '-', 'g'
      ),
      '^-+|-+$', '', 'g'
    ),
    42
  );
$$;

-- 2. Profile column + unique constraint -------------------------------------
alter table public.profiles
  add column if not exists public_slug text;

alter table public.profiles drop constraint if exists profiles_public_slug_check;
alter table public.profiles
  add constraint profiles_public_slug_check
  check (public_slug is null or public_slug ~ '^[a-z0-9][a-z0-9_-]{1,47}$');

create unique index if not exists profiles_public_slug_unique_idx
  on public.profiles (public_slug)
  where public_slug is not null;

-- 3. Automatic unique slug trigger ------------------------------------------
create or replace function public.assign_unique_public_slug(
  p_profile_id uuid,
  p_title text,
  p_channel_id text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_base      text;
  v_candidate text;
  v_suffix    integer := 0;
begin
  v_base := public.slugify_channel(p_title);
  if v_base = '' or char_length(v_base) < 2 then
    v_base := public.slugify_channel(p_channel_id);
  end if;
  if v_base = '' or char_length(v_base) < 2 then
    v_base := 'ch-' || left(replace(p_profile_id::text, '-', ''), 8);
  end if;

  v_candidate := left(v_base, 48);
  while exists (
    select 1
      from public.profiles p
     where p.public_slug = v_candidate
       and p.id <> p_profile_id
  ) loop
    v_suffix := v_suffix + 1;
    v_candidate := left(v_base, 48 - char_length('-' || v_suffix::text)) || '-' || v_suffix::text;
  end loop;

  return v_candidate;
end;
$$;

revoke all on function public.assign_unique_public_slug(uuid, text, text) from public, anon, authenticated;

create or replace function public.trg_set_profile_public_slug()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.public_slug is not null then
    new.public_slug := nullif(public.slugify_channel(new.public_slug), '');
  end if;

  if new.public_slug is null and (new.yt_channel_title is not null or new.yt_channel_id is not null) then
    new.public_slug := public.assign_unique_public_slug(new.id, new.yt_channel_title, new.yt_channel_id);
  end if;

  return new;
end;
$$;

revoke all on function public.trg_set_profile_public_slug() from public, anon, authenticated;

drop trigger if exists set_profile_public_slug on public.profiles;
create trigger set_profile_public_slug
  before insert or update of yt_channel_title, yt_channel_id, public_slug
  on public.profiles
  for each row
  execute function public.trg_set_profile_public_slug();

-- 4. Backfill existing linked profiles --------------------------------------
do $$
declare
  r record;
begin
  for r in
    select id, yt_channel_title, yt_channel_id
      from public.profiles
     where public_slug is null
       and (yt_channel_title is not null or yt_channel_id is not null)
     order by created_at asc
  loop
    update public.profiles
       set public_slug = public.assign_unique_public_slug(r.id, r.yt_channel_title, r.yt_channel_id)
     where id = r.id;
  end loop;
end;
$$;

-- 5. Public sanitized RPC for /commands/[channel] ---------------------------
create or replace function public.get_public_commands(p_channel text)
returns jsonb
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_raw     text := lower(btrim(regexp_replace(coalesce(p_channel, ''), '^@+', '')));
  v_slug    text := public.slugify_channel(p_channel);
  v_profile record;
  v_sounds  jsonb;
  v_texts   jsonb;
begin
  if v_raw = '' and v_slug = '' then
    return null;
  end if;

  select
    p.id,
    coalesce(p.public_slug, nullif(v_slug, ''), lower(p.yt_channel_id)) as slug,
    coalesce(nullif(btrim(p.yt_channel_title), ''), 'YouTube Channel') as title,
    p.yt_channel_avatar as avatar,
    p.yt_subscriber_count as subscriber_count
  into v_profile
  from public.profiles p
  where (v_slug <> '' and lower(p.public_slug) = v_slug)
     or (v_raw <> '' and lower(coalesce(p.yt_channel_id, '')) = v_raw)
     or (v_slug <> '' and public.slugify_channel(p.yt_channel_title) = v_slug)
  order by
    case when lower(p.public_slug) = v_slug then 0 else 1 end,
    p.created_at asc
  limit 1;

  if not found then
    return null;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'trigger', c.trigger,
        'label', c.label,
        'category', c.category,
        'point_cost', c.point_cost,
        'cooldown_sec', c.cooldown_sec,
        'user_cooldown_sec', c.user_cooldown_sec
      )
      order by c.category asc, c.trigger asc
    ),
    '[]'::jsonb
  )
  into v_sounds
  from public.commands c
  where c.user_id = v_profile.id
    and c.enabled = true;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'trigger', t.trigger,
        'response', t.response,
        'cooldown_sec', t.cooldown_sec,
        'user_cooldown_sec', t.user_cooldown_sec
      )
      order by t.trigger asc
    ),
    '[]'::jsonb
  )
  into v_texts
  from public.chat_commands t
  where t.user_id = v_profile.id
    and t.enabled = true;

  return jsonb_build_object(
    'channel', jsonb_build_object(
      'slug', v_profile.slug,
      'title', v_profile.title,
      'avatar', v_profile.avatar,
      'subscriber_count', v_profile.subscriber_count
    ),
    'sound_commands', v_sounds,
    'text_commands', v_texts
  );
end;
$$;

revoke all on function public.get_public_commands(text) from public;
grant execute on function public.get_public_commands(text) to anon, authenticated;
