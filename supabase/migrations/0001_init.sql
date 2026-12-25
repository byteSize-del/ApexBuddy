-- ═══════════════════════════════════════════════════════════════════════════
-- ApexBuddy — Supabase migration 0001_init.sql
-- Run this once in: Supabase Dashboard → SQL Editor → New query → Run
-- Safe to re-run (idempotent).
--
-- Creates:
--   • public.profiles, public.commands, public.trigger_logs
--   • Indexes, new-user trigger, Row Level Security policies
--   • Private-to-you RPCs: increment_command_play(), get_overlay_config()
--   • Public Storage bucket "sounds" with per-user folder policies
-- ═══════════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ───────────────────────────────────────────────────────────────────────────
-- 1. TABLES
-- ───────────────────────────────────────────────────────────────────────────

create table if not exists public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  email               text,
  full_name           text,
  yt_channel_id       text,
  yt_channel_title    text,
  yt_channel_avatar   text,
  yt_subscriber_count bigint,
  overlay_key         uuid not null unique default gen_random_uuid(),
  global_volume       integer not null default 80  check (global_volume between 0 and 100),
  global_cooldown_sec integer not null default 2   check (global_cooldown_sec between 0 and 300),
  created_at          timestamptz not null default now()
);

create table if not exists public.commands (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  trigger      text not null check (trigger ~ '^![a-z0-9_]{1,23}$'),
  label        text not null default '' check (char_length(label) <= 60),
  audio_url    text not null check (char_length(audio_url) <= 2048),
  volume       integer not null default 80 check (volume between 0 and 100),
  cooldown_sec integer not null default 5  check (cooldown_sec between 0 and 3600),
  enabled      boolean not null default true,
  play_count   integer not null default 0  check (play_count >= 0),
  category     text not null default 'Memes' check (char_length(category) <= 32),
  created_at   timestamptz not null default now(),
  constraint commands_user_trigger_unique unique (user_id, trigger)
);

create table if not exists public.trigger_logs (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  command_trigger text not null,
  triggered_by    text not null default 'Manual' check (char_length(triggered_by) <= 120),
  source          text not null check (source in ('youtube_chat', 'dashboard')),
  status          text not null check (status in ('played', 'cooldown')),
  created_at      timestamptz not null default now()
);

-- ───────────────────────────────────────────────────────────────────────────
-- 2. INDEXES
-- ───────────────────────────────────────────────────────────────────────────

create index if not exists commands_user_created_idx
  on public.commands (user_id, created_at desc);

create index if not exists trigger_logs_user_created_idx
  on public.trigger_logs (user_id, created_at desc);

create index if not exists trigger_logs_user_trigger_idx
  on public.trigger_logs (user_id, command_trigger, created_at desc);

create index if not exists profiles_yt_channel_idx
  on public.profiles (yt_channel_id);

-- ───────────────────────────────────────────────────────────────────────────
-- 3. AUTO-PROVISION PROFILE ON SIGN-UP
-- ───────────────────────────────────────────────────────────────────────────

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(new.raw_user_meta_data ->> 'name', ''),
      split_part(coalesce(new.email, ''), '@', 1)
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for Google accounts that signed up before this migration ran.
insert into public.profiles (id, email, full_name)
select
  u.id,
  u.email,
  coalesce(
    nullif(u.raw_user_meta_data ->> 'full_name', ''),
    nullif(u.raw_user_meta_data ->> 'name', ''),
    split_part(coalesce(u.email, ''), '@', 1)
  )
from auth.users u
on conflict (id) do nothing;

-- ───────────────────────────────────────────────────────────────────────────
-- 4. ROW LEVEL SECURITY
--    Every table is locked down so a user can only touch their own rows.
--    The OBS overlay never reads tables directly — it calls the sanitized
--    get_overlay_config() RPC below and receives sound events over Realtime.
-- ───────────────────────────────────────────────────────────────────────────

alter table public.profiles     enable row level security;
alter table public.commands     enable row level security;
alter table public.trigger_logs enable row level security;

-- profiles ------------------------------------------------------------------
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- commands ------------------------------------------------------------------
drop policy if exists "commands_select_own" on public.commands;
create policy "commands_select_own"
  on public.commands for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "commands_insert_own" on public.commands;
create policy "commands_insert_own"
  on public.commands for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "commands_update_own" on public.commands;
create policy "commands_update_own"
  on public.commands for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "commands_delete_own" on public.commands;
create policy "commands_delete_own"
  on public.commands for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- trigger_logs --------------------------------------------------------------
drop policy if exists "trigger_logs_select_own" on public.trigger_logs;
create policy "trigger_logs_select_own"
  on public.trigger_logs for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "trigger_logs_insert_own" on public.trigger_logs;
create policy "trigger_logs_insert_own"
  on public.trigger_logs for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "trigger_logs_delete_own" on public.trigger_logs;
create policy "trigger_logs_delete_own"
  on public.trigger_logs for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ───────────────────────────────────────────────────────────────────────────
-- 5. RPC: ATOMIC PLAY-COUNT INCREMENT (owner only)
-- ───────────────────────────────────────────────────────────────────────────

create or replace function public.increment_command_play(p_command_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.commands
     set play_count = play_count + 1
   where id = p_command_id
     and user_id = auth.uid()
  returning play_count into v_count;

  return v_count; -- null when the command is not owned by the caller
end;
$$;

revoke all on function public.increment_command_play(uuid) from public, anon;
grant execute on function public.increment_command_play(uuid) to authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- 6. RPC: SANITIZED OVERLAY CONFIG (called by the anonymous OBS overlay)
--    Input: the secret overlay_key UUID from /overlay?key=...
--    Output: only what the overlay needs. No email, user id or tokens.
-- ───────────────────────────────────────────────────────────────────────────

create or replace function public.get_overlay_config(p_key uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'overlay_key', p.overlay_key,
    'global_volume', p.global_volume,
    'commands', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', c.id,
            'trigger', c.trigger,
            'label', c.label,
            'audio_url', c.audio_url,
            'volume', c.volume,
            'enabled', c.enabled,
            'category', c.category
          )
          order by c.created_at asc
        )
        from public.commands c
        where c.user_id = p.id
          and c.enabled = true
      ),
      '[]'::jsonb
    )
  )
  from public.profiles p
  where p.overlay_key = p_key;
$$;

revoke all on function public.get_overlay_config(uuid) from public;
grant execute on function public.get_overlay_config(uuid) to anon, authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- 7. STORAGE BUCKET "sounds"
--    Public-read bucket; writes are confined to "<auth.uid()>/<filename>".
-- ───────────────────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'sounds',
  'sounds',
  true,
  5242880, -- 5 MB per file
  array[
    'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave',
    'audio/ogg', 'audio/webm', 'audio/mp4', 'audio/x-m4a', 'audio/aac',
    'audio/flac', 'audio/x-flac'
  ]
)
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "sounds_public_read" on storage.objects;
create policy "sounds_public_read"
  on storage.objects for select
  to public
  using (bucket_id = 'sounds');

drop policy if exists "sounds_owner_insert" on storage.objects;
create policy "sounds_owner_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'sounds'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "sounds_owner_update" on storage.objects;
create policy "sounds_owner_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'sounds'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'sounds'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "sounds_owner_delete" on storage.objects;
create policy "sounds_owner_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'sounds'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
