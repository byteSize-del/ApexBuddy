-- ═══════════════════════════════════════════════════════════════════════════
-- ApexBuddy — Supabase migration 0003_cooldowns.sql
-- Run this in: Supabase Dashboard → SQL Editor → New query → Run
-- Run it AFTER 0002_points.sql. Safe to re-run (idempotent).
--
-- Adds viewer-level cooldowns on top of the existing per-sound and global
-- chat cooldowns:
--   • commands.user_cooldown_sec   (0–3600, default 0)
--       the same viewer must wait this many seconds before redeeming the
--       same sound again
--   • profiles.viewer_cooldown_sec (0–300, default 0)
--       the same viewer must wait this many seconds between redeeming any
--       two sounds on the board
--
-- Both limits are enforced live by the dashboard trigger engine alongside
-- commands.cooldown_sec (everyone, this sound) and
-- profiles.global_cooldown_sec (everyone, any sound). Point costs are still
-- charged atomically through spend_viewer_points() from 0002_points.sql, so
-- no RPCs need to change.
-- ═══════════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────────
-- 1. PER-SOUND VIEWER COOLDOWN (commands.user_cooldown_sec)
-- ───────────────────────────────────────────────────────────────────────────

alter table public.commands
  add column if not exists user_cooldown_sec integer not null default 0;

alter table public.commands drop constraint if exists commands_user_cooldown_sec_check;
alter table public.commands
  add constraint commands_user_cooldown_sec_check
  check (user_cooldown_sec between 0 and 3600);

comment on column public.commands.user_cooldown_sec is
  'Seconds the same chat viewer must wait before redeeming this sound again (0 = no per-viewer wait).';

-- ───────────────────────────────────────────────────────────────────────────
-- 2. BOARD-WIDE VIEWER COOLDOWN (profiles.viewer_cooldown_sec)
-- ───────────────────────────────────────────────────────────────────────────

alter table public.profiles
  add column if not exists viewer_cooldown_sec integer not null default 0;

alter table public.profiles drop constraint if exists profiles_viewer_cooldown_sec_check;
alter table public.profiles
  add constraint profiles_viewer_cooldown_sec_check
  check (viewer_cooldown_sec between 0 and 300);

comment on column public.profiles.viewer_cooldown_sec is
  'Seconds each chat viewer must wait between redeeming any two sounds across the board (0 = off).';
