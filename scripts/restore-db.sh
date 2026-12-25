#!/usr/bin/env bash
# Decrypts an ApexBuddy backup and restores it into RESTORE_DB_URL.
#
# Usage:
#   BACKUP_FILE=backups/apexbuddy-....sql.enc \
#   RESTORE_DB_URL="postgresql://postgres:...@db.<new-project-ref>.supabase.co:5432/postgres" \
#   BACKUP_ENCRYPTION_KEY="..." RESTORE_CONFIRM=yes bash scripts/restore-db.sh
#
# Intended for an EMPTY public schema in the SAME Supabase project (or one where
# the same auth user ids exist). Never run against production unless you are
# intentionally replacing it. The backup contains the public schema only (tables,
# RPCs, RLS policies, app rows; auth.users, Storage objects and Supabase-managed
# storage/realtime schemas are NOT included) and uses plain CREATE statements, so
# it stops instead of overwriting existing tables. Afterwards run
# supabase/migrations/0001→0004 once (idempotent) so grants and Supabase-owned
# pieces are recreated: the auth.users trigger, the storage "sounds" bucket and
# its policies, and the Realtime Authorization policies. Profiles keep their rows
# only when auth.users already has the same UUIDs.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

die() { echo "restore-db: $*" >&2; exit 2; }

[[ -n "${BACKUP_FILE:-}" ]] || die "BACKUP_FILE is required"
[[ -f "$BACKUP_FILE" ]] || die "backup file not found: $BACKUP_FILE"
[[ -n "${RESTORE_DB_URL:-}" ]] || die "RESTORE_DB_URL is required"
[[ -n "${BACKUP_ENCRYPTION_KEY:-}" ]] || die "BACKUP_ENCRYPTION_KEY is required"
[[ "${RESTORE_CONFIRM:-}" == "yes" ]] || die "set RESTORE_CONFIRM=yes to confirm you are restoring into an EMPTY public schema (existing ApexBuddy tables are not overwritten; restore stops on the first error)"
command -v node >/dev/null 2>&1 || die "node is required (reads scripts/pg-env.mjs)"
command -v openssl >/dev/null 2>&1 || die "openssl is required for decryption"
command -v psql >/dev/null 2>&1 || die "psql is required (PostgreSQL client tools)"

PG_ENV_LINES="$(DB_URI="$RESTORE_DB_URL" node "$SCRIPT_DIR/pg-env.mjs")"
while IFS=$'\t' read -r key value; do
  [[ -n "$key" ]] || continue
  export "${key}=${value}"
done <<< "$PG_ENV_LINES"

if [[ "${PGPORT:-5432}" == "6543" ]]; then
  die "port 6543 is the transaction pooler; use the direct or session pooler (5432) URI"
fi

umask 077
TMP_SQL="$(mktemp "${TMPDIR:-/tmp}/apexbuddy-restore.XXXXXX.sql")"
cleanup() { rm -f "$TMP_SQL"; }
trap cleanup EXIT

openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 \
  -in "$BACKUP_FILE" -out "$TMP_SQL" -pass env:BACKUP_ENCRYPTION_KEY

if ! grep -q "PostgreSQL database dump" "$TMP_SQL"; then
  die "decryption failed or the file is not an ApexBuddy SQL backup (wrong key?)"
fi

psql -v ON_ERROR_STOP=1 --no-psqlrc -q -f "$TMP_SQL"
echo "restore-db: restored $BACKUP_FILE"
echo "restore-db: next → run supabase/migrations/0001_init.sql through 0004_production_hardening.sql, then scripts/verify-sql-permissions.sql"
