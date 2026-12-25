import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  fileURLToPath(new URL("../../supabase/migrations/0004_production_hardening.sql", import.meta.url)),
  "utf8",
);

describe("0004_production_hardening.sql safety invariants", () => {
  it("locks down the rate-limit table and exposes only the security-definer RPC", () => {
    expect(sql).toMatch(/create table if not exists public\.api_rate_limits/i);
    expect(sql).toMatch(/alter table public\.api_rate_limits enable row level security/i);
    expect(sql).toMatch(/revoke all on table public\.api_rate_limits from public, anon, authenticated/i);
    expect(sql).toMatch(/create or replace function public\.check_rate_limit/i);
    expect(sql).toMatch(/grant execute on function public\.check_rate_limit\(text, integer, integer\) to authenticated/i);
    expect(sql).toMatch(/revoke all on function public\.check_rate_limit\(text, integer, integer\) from public, anon/i);
  });

  it("adds the stats RPC, log indexes and Realtime policies without altering realtime.messages", () => {
    expect(sql).toMatch(/create or replace function public\.viewer_points_stats\(\)/i);
    expect(sql).toMatch(/trigger_logs_user_status_created_idx/i);
    expect(sql).toMatch(/trigger_logs_user_source_created_idx/i);
    expect(sql).toContain('"apexbuddy_owner_read_broadcast"');
    expect(sql).toContain('"apexbuddy_owner_send_broadcast"');
    expect(sql).toContain('"apexbuddy_overlay_read_broadcast"');
    // Supabase forbids ALTER TABLE on realtime.messages (RLS is already enabled).
    expect(sql).not.toMatch(/alter\s+table\s+realtime\.messages\s+enable\s+row\s+level\s+security/i);
    expect(sql).not.toMatch(/insert\s+into\s+realtime\.messages/i);
  });

  it("is idempotent", () => {
    expect(sql).toMatch(/drop policy if exists "apexbuddy_owner_read_broadcast" on realtime\.messages/i);
    expect(sql).toMatch(/drop policy if exists "apexbuddy_overlay_read_broadcast" on realtime\.messages/i);
    expect(sql).toMatch(/create index if not exists/i);
    expect(sql).toMatch(/create or replace function/i);
  });
});
