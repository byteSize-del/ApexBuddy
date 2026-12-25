-- ═══════════════════════════════════════════════════════════════════════════
-- ApexBuddy — Supabase migration 0005_chat_bot.sql
-- Run this in: Supabase Dashboard → SQL Editor → New query → Run
-- Run it AFTER 0004_production_hardening.sql. Safe to re-run (idempotent).
--
-- Adds:
--   1. Bot & redemption template settings on public.profiles
--   2. Optional per-pad reply_template override on public.commands
--   3. public.chat_commands — custom text commands (!discord, !socials, etc.)
--   4. public.chat_timers — timed & chat-count auto-messages
--   5. SECURITY INVOKER RPCs for atomic use_count / send_count increments
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Profile settings for redemption & bot messages --------------------------
alter table public.profiles
  add column if not exists bot_chat_enabled boolean not null default false,
  add column if not exists bot_prefix text not null default '[ApexBuddy]'
    check (char_length(bot_prefix) <= 24),
  add column if not exists bot_redeem_template text not null default '{user} redeemed {trigger} for {points} pts ({balance} left)'
    check (char_length(bot_redeem_template) <= 180),
  add column if not exists bot_redeem_announce_chat boolean not null default false,
  add column if not exists bot_redeem_announce_overlay boolean not null default true;

-- 2. Optional per-pad redemption message override ---------------------------
alter table public.commands
  add column if not exists reply_template text
    check (reply_template is null or char_length(reply_template) <= 180);

-- 3. Custom text commands ---------------------------------------------------
create table if not exists public.chat_commands (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles (id) on delete cascade,
  trigger           text not null check (trigger ~ '^![a-z0-9_]{1,23}$'),
  response          text not null check (char_length(response) between 1 and 200),
  cooldown_sec      integer not null default 5 check (cooldown_sec between 0 and 3600),
  user_cooldown_sec integer not null default 0 check (user_cooldown_sec between 0 and 3600),
  post_to_chat      boolean not null default false,
  post_to_overlay   boolean not null default true,
  enabled           boolean not null default true,
  use_count         integer not null default 0 check (use_count >= 0),
  created_at        timestamptz not null default now(),
  constraint chat_commands_user_trigger_unique unique (user_id, trigger)
);

create index if not exists chat_commands_user_created_idx
  on public.chat_commands (user_id, created_at asc);

alter table public.chat_commands enable row level security;
revoke all on table public.chat_commands from public, anon;
grant select, insert, update, delete on table public.chat_commands to authenticated;

drop policy if exists "chat_commands_select_own" on public.chat_commands;
create policy "chat_commands_select_own"
  on public.chat_commands for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "chat_commands_insert_own" on public.chat_commands;
create policy "chat_commands_insert_own"
  on public.chat_commands for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "chat_commands_update_own" on public.chat_commands;
create policy "chat_commands_update_own"
  on public.chat_commands for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "chat_commands_delete_own" on public.chat_commands;
create policy "chat_commands_delete_own"
  on public.chat_commands for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 4. Timed & chat-count auto-messages ---------------------------------------
create table if not exists public.chat_timers (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles (id) on delete cascade,
  name              text not null default '' check (char_length(name) <= 60),
  message           text not null check (char_length(message) between 1 and 200),
  interval_minutes  integer not null default 10 check (interval_minutes between 1 and 120),
  min_chat_messages integer not null default 5 check (min_chat_messages between 0 and 500),
  trigger_mode      text not null default 'and' check (trigger_mode in ('or', 'and')),
  post_to_chat      boolean not null default false,
  post_to_overlay   boolean not null default true,
  enabled           boolean not null default true,
  send_count        integer not null default 0 check (send_count >= 0),
  created_at        timestamptz not null default now()
);

create index if not exists chat_timers_user_created_idx
  on public.chat_timers (user_id, created_at asc);

alter table public.chat_timers enable row level security;
revoke all on table public.chat_timers from public, anon;
grant select, insert, update, delete on table public.chat_timers to authenticated;

drop policy if exists "chat_timers_select_own" on public.chat_timers;
create policy "chat_timers_select_own"
  on public.chat_timers for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "chat_timers_insert_own" on public.chat_timers;
create policy "chat_timers_insert_own"
  on public.chat_timers for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "chat_timers_update_own" on public.chat_timers;
create policy "chat_timers_update_own"
  on public.chat_timers for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "chat_timers_delete_own" on public.chat_timers;
create policy "chat_timers_delete_own"
  on public.chat_timers for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 5. SECURITY INVOKER atomic counter RPCs (protected by table RLS) ----------
create or replace function public.increment_chat_command_use(p_command_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.chat_commands
     set use_count = use_count + 1
   where id = p_command_id
     and user_id = (select auth.uid())
  returning use_count into v_count;

  return v_count;
end;
$$;

revoke all on function public.increment_chat_command_use(uuid) from public, anon;
grant execute on function public.increment_chat_command_use(uuid) to authenticated;

create or replace function public.increment_chat_timer_send(p_timer_id uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.chat_timers
     set send_count = send_count + 1
   where id = p_timer_id
     and user_id = (select auth.uid())
  returning send_count into v_count;

  return v_count;
end;
$$;

revoke all on function public.increment_chat_timer_send(uuid) from public, anon;
grant execute on function public.increment_chat_timer_send(uuid) to authenticated;
