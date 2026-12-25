-- ═══════════════════════════════════════════════════════════════════════════
-- ApexBuddy — verify SQL permissions & hardening
-- Run in: Supabase Dashboard → SQL Editor → New query → Run
-- Run AFTER 0001_init.sql, 0002_points.sql, 0003_cooldowns.sql and
-- 0004_production_hardening.sql have been applied.
--
-- Every row should read PASS. A FAIL means a migration is missing or grants
-- drifted; re-run the relevant migration from supabase/migrations/ and run this
-- script again. This script is read-only — it changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════

with fn_expectations (ord, signature, anon_exec, auth_exec) as (
  values
    (10, 'public.handle_new_user()',                        false, false),
    (11, 'public.increment_command_play(uuid)',             false, true),
    (12, 'public.award_chat_points(text, text)',            false, true),
    (13, 'public.spend_viewer_points(text, integer)',       false, true),
    (14, 'public.adjust_viewer_points(text, text, integer)', false, true),
    (15, 'public.check_rate_limit(text, integer, integer)', false, true),
    (16, 'public.viewer_points_stats()',                    false, true),
    (17, 'public.get_overlay_config(uuid)',                 true,  true),
    (18, 'public.get_overlay_leaderboard(uuid)',            true,  true),
    (19, 'public.realtime_overlay_topic_exists(text)',      true,  false),
    (20, 'public.realtime_owner_owns_topic(text)',          false, true)
),
fn_state as (
  select
    e.ord,
    e.signature,
    e.anon_exec,
    e.auth_exec,
    p.oid as fn_oid,
    coalesce(p.prosecdef, false) as prosecdef,
    exists (
      select 1 from unnest(coalesce(p.proconfig, array[]::text[])) as cfg
      where cfg like 'search_path=%'
    ) as has_pinned_search_path
  from fn_expectations e
  left join pg_proc p on p.oid = to_regprocedure(e.signature)::oid
),
fn_checks as (
  select
    s.ord,
    'Function ' || s.signature || ' — exists, SECURITY DEFINER, pinned search_path, expected grants only' as check_name,
    coalesce(
      s.fn_oid is not null
      and s.prosecdef
      and s.has_pinned_search_path
      and (case when s.fn_oid is null then false else has_function_privilege('anon', s.fn_oid, 'EXECUTE') end) = s.anon_exec
      and (case when s.fn_oid is null then false else has_function_privilege('authenticated', s.fn_oid, 'EXECUTE') end) = s.auth_exec,
      false
    ) as passed
  from fn_state s
),
static_checks (ord, check_name, passed) as (
  values
    -- Tables + RLS ---------------------------------------------------------
    (1, 'Tables exist: profiles, commands, trigger_logs, viewer_points, api_rate_limits',
      (select count(*) = 5
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relkind in ('r', 'p')
          and c.relname in ('profiles', 'commands', 'trigger_logs', 'viewer_points', 'api_rate_limits'))),
    (2, 'Row Level Security is enabled on profiles, commands, trigger_logs, viewer_points, api_rate_limits',
      (select count(*) = 5
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relname in ('profiles', 'commands', 'trigger_logs', 'viewer_points', 'api_rate_limits')
          and c.relrowsecurity)),
    (3, 'api_rate_limits has no RLS policies (only check_rate_limit() may touch it)',
      (select count(*) = 0
         from pg_policies
        where schemaname = 'public' and tablename = 'api_rate_limits')),

    -- Table privileges -----------------------------------------------------
    (4, 'api_rate_limits: anon + authenticated have no table privileges',
      (select count(*) = 2
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
         cross join (values ('anon'), ('authenticated')) as r (rolname)
        where n.nspname = 'public'
          and c.relname = 'api_rate_limits'
          and not has_table_privilege(r.rolname, c.oid, 'SELECT')
          and not has_table_privilege(r.rolname, c.oid, 'INSERT')
          and not has_table_privilege(r.rolname, c.oid, 'UPDATE')
          and not has_table_privilege(r.rolname, c.oid, 'DELETE'))),
    (5, 'viewer_points: authenticated SELECT only (RLS-scoped); anon has no access',
      (select count(*) = 2
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
         cross join (values ('anon'), ('authenticated')) as r (rolname)
        where n.nspname = 'public'
          and c.relname = 'viewer_points'
          and (
            (r.rolname = 'anon'
              and not has_table_privilege(r.rolname, c.oid, 'SELECT')
              and not has_table_privilege(r.rolname, c.oid, 'INSERT')
              and not has_table_privilege(r.rolname, c.oid, 'UPDATE')
              and not has_table_privilege(r.rolname, c.oid, 'DELETE'))
            or
            (r.rolname = 'authenticated'
              and has_table_privilege(r.rolname, c.oid, 'SELECT')
              and not has_table_privilege(r.rolname, c.oid, 'INSERT')
              and not has_table_privilege(r.rolname, c.oid, 'UPDATE')
              and not has_table_privilege(r.rolname, c.oid, 'DELETE'))
          ))),

    -- Triggers + indexes ---------------------------------------------------
    (6, 'New-user trigger on_auth_user_created exists on auth.users',
      (select count(*) = 1
         from pg_trigger t
         join pg_class c on c.oid = t.tgrelid
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'auth'
          and c.relname = 'users'
          and t.tgname = 'on_auth_user_created'
          and not t.tgisinternal)),
    (7, 'Activity Log filtered indexes exist (trigger_logs_user_status_created_idx, trigger_logs_user_source_created_idx)',
      (select count(distinct indexname) = 2
         from pg_indexes
        where schemaname = 'public'
          and indexname in ('trigger_logs_user_status_created_idx', 'trigger_logs_user_source_created_idx'))),

    -- Storage --------------------------------------------------------------
    (8, 'Storage bucket "sounds" is public with 5 MB limit and audio MIME allow-list',
      (select count(*) = 1
         from storage.buckets
        where id = 'sounds'
          and name = 'sounds'
          and public is true
          and file_size_limit = 5242880
          and allowed_mime_types is not null
          and 'audio/mpeg' = any (allowed_mime_types)
          and 'audio/wav' = any (allowed_mime_types)
          and 'audio/ogg' = any (allowed_mime_types))),
    (9, 'Storage policies for the "sounds" bucket exist (read + owner insert/update/delete)',
      (select count(distinct policyname) = 4
         from pg_policies
        where schemaname = 'storage'
          and tablename = 'objects'
          and policyname in ('sounds_public_read', 'sounds_owner_insert', 'sounds_owner_update', 'sounds_owner_delete'))),

    -- (10–20 are function checks generated above) --------------------------

    -- Realtime Authorization -----------------------------------------------
    (21, 'realtime.messages has Row Level Security enabled',
      (select coalesce(bool_and(c.relrowsecurity), false)
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'realtime'
          and c.relname = 'messages')),
    (22, 'Realtime Authorization policies exist for private apexbuddy:* broadcast channels',
      (select count(*) = 3
         from pg_policies
        where schemaname = 'realtime'
          and tablename = 'messages'
          and (
            (policyname = 'apexbuddy_owner_read_broadcast'   and cmd = 'SELECT' and roles = array['authenticated']::name[])
            or (policyname = 'apexbuddy_owner_send_broadcast' and cmd = 'INSERT' and roles = array['authenticated']::name[])
            or (policyname = 'apexbuddy_overlay_read_broadcast' and cmd = 'SELECT' and roles = array['anon']::name[])
          )))
),
checks as (
  select ord, check_name, passed from static_checks
  union all
  select ord, check_name, passed from fn_checks
)
select
  ord as "#",
  check_name as "check",
  case when passed then 'PASS' else 'FAIL' end as "status"
from checks
order by ord;
