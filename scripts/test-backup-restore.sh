#!/usr/bin/env bash
# Restore test for an encrypted backup against a throwaway Postgres database.
#
# Usage (used by .github/workflows/backup.yml, also runnable locally with Docker):
#   BACKUP_FILE=backups/apexbuddy-....sql.enc \
#   BACKUP_ENCRYPTION_KEY="..." \
#   RESTORE_TEST_DB_URL="postgresql://postgres:restore_test_only@127.0.0.1:5433/restore_test" \
#   bash scripts/test-backup-restore.sh
#
# Steps: decrypt the backup → seed stub Supabase roles/schema that the public dump
# references (anon, authenticated, service_role, auth.users, auth.uid()) → restore
# with psql → assert the expected tables and RPCs exist.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

die() { echo "restore-test: $*" >&2; exit 2; }

[[ -n "${BACKUP_FILE:-}" ]] || die "BACKUP_FILE is required"
[[ -f "$BACKUP_FILE" ]] || die "backup file not found: $BACKUP_FILE"
[[ -n "${BACKUP_ENCRYPTION_KEY:-}" ]] || die "BACKUP_ENCRYPTION_KEY is required"
[[ -n "${RESTORE_TEST_DB_URL:-}" ]] || die "RESTORE_TEST_DB_URL is required (throwaway Postgres, never production)"
command -v node >/dev/null 2>&1 || die "node is required"
command -v openssl >/dev/null 2>&1 || die "openssl is required"
command -v psql >/dev/null 2>&1 || die "psql is required"

PG_ENV_LINES="$(DB_URI="$RESTORE_TEST_DB_URL" node "$SCRIPT_DIR/pg-env.mjs")"
while IFS=$'\t' read -r key value; do
  [[ -n "$key" ]] || continue
  export "${key}=${value}"
done <<< "$PG_ENV_LINES"

umask 077
TMP_SQL="$(mktemp "${TMPDIR:-/tmp}/apexbuddy-restore-test.XXXXXX.sql")"
TMP_AUTH_SEED="$(mktemp "${TMPDIR:-/tmp}/apexbuddy-auth-seed.XXXXXX.sql")"
cleanup() { rm -f "$TMP_SQL" "$TMP_AUTH_SEED"; }
trap cleanup EXIT

openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 \
  -in "$BACKUP_FILE" -out "$TMP_SQL" -pass env:BACKUP_ENCRYPTION_KEY

if ! grep -q "PostgreSQL database dump" "$TMP_SQL"; then
  die "decryption failed or the file is not a SQL backup (wrong BACKUP_ENCRYPTION_KEY?)"
fi

# Stub the Supabase-managed objects the public schema depends on.
psql -v ON_ERROR_STOP=1 --no-psqlrc -q <<'SQL'
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit;
  end if;
end
$$;

create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key,
  email text
);
create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
SQL

# The dump's public.profiles rows reference auth.users(id). Auth users are not
# part of the backup, so seed stub auth.users rows with the profile ids present
# in the dump before restoring. This keeps the foreign key intact in the test.
node -e '
const fs = require("node:fs");
const sql = fs.readFileSync(process.argv[1], "utf8");
const lines = sql.split(/\r?\n/);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ids = new Set();
let idIndex = -1;
let inProfiles = false;
for (const line of lines) {
  if (!inProfiles) {
    const match = /^COPY public\.profiles\s*\(([^)]*)\)\s+FROM stdin;\s*$/.exec(line);
    if (match) {
      const columns = match[1].split(",").map((column) => column.trim());
      idIndex = columns.indexOf("id");
      if (idIndex < 0) throw new Error("public.profiles COPY has no id column");
      inProfiles = true;
    }
    continue;
  }
  if (line === "\\.") break;
  const value = line.split("\t")[idIndex];
  if (value && uuid.test(value)) ids.add(value);
}
if (ids.size === 0) {
  process.stdout.write("select 1;\n");
} else {
  const rows = [...ids].map((id) => `(\x27${id}\x27)`).join(",\n  ");
  process.stdout.write(`insert into auth.users (id) values\n  ${rows}\non conflict (id) do nothing;\n`);
}
' "$TMP_SQL" > "$TMP_AUTH_SEED"

psql -v ON_ERROR_STOP=1 --no-psqlrc -q -f "$TMP_AUTH_SEED"
psql -v ON_ERROR_STOP=1 --no-psqlrc -q -f "$TMP_SQL"

summary="$(psql -v ON_ERROR_STOP=1 --no-psqlrc -tA -F'|' -c "
  select
    (select count(*)
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p')
        and c.relname in ('profiles', 'commands', 'trigger_logs', 'viewer_points', 'api_rate_limits')),
    (select count(*)
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname in ('handle_new_user', 'increment_command_play', 'get_overlay_config',
                          'award_chat_points', 'spend_viewer_points', 'adjust_viewer_points',
                          'get_overlay_leaderboard', 'check_rate_limit', 'viewer_points_stats',
                          'realtime_overlay_topic_exists', 'realtime_owner_owns_topic'));
")"

tables="${summary%%|*}"
functions="${summary##*|}"
if [[ "$tables" != "5" || "$functions" != "11" ]]; then
  die "unexpected restore result: tables=$tables (expected 5), functions=$functions (expected 11)"
fi

echo "restore-test: PASS — decrypted and restored $tables tables + $functions functions into the throwaway database"
