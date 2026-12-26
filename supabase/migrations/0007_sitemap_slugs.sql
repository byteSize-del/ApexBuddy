-- ═══════════════════════════════════════════════════════════════════════════
-- ApexBuddy — Supabase migration 0007_sitemap_slugs.sql
-- Run this in: Supabase Dashboard → SQL Editor → New query → Run
-- Run it AFTER 0006_public_commands.sql. Safe to re-run (idempotent).
--
-- Adds sanitized SECURITY DEFINER RPC public.get_public_channel_slugs()
-- returning only public command-library slugs and last-updated timestamps
-- for /sitemap.xml (never emails, user IDs, overlay keys, or tokens).
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function public.get_public_channel_slugs()
returns jsonb
language sql
security definer
stable
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'slug', rows.public_slug,
        'updated_at', rows.updated_at
      )
      order by rows.updated_at desc
    ),
    '[]'::jsonb
  )
  from (
    select
      p.public_slug,
      greatest(
        p.created_at,
        coalesce((select max(c.created_at) from public.commands c where c.user_id = p.id and c.enabled = true), p.created_at),
        coalesce((select max(t.created_at) from public.chat_commands t where t.user_id = p.id and t.enabled = true), p.created_at)
      ) as updated_at
    from public.profiles p
    where p.public_slug is not null
    order by updated_at desc
    limit 5000
  ) as rows;
$$;

revoke all on function public.get_public_channel_slugs() from public;
grant execute on function public.get_public_channel_slugs() to anon, authenticated;
