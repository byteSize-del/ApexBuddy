#!/usr/bin/env bash
# Encrypted public-schema backup of the ApexBuddy Supabase database.
#
# Usage (GitHub Actions, Git Bash, WSL or any Unix shell):
#   SUPABASE_DB_URL="postgresql://..." BACKUP_ENCRYPTION_KEY="..." bash scripts/backup-db.sh
#
# Required env:
#   SUPABASE_DB_URL         Direct connection or Session pooler URI (port 5432). NOT the
#                           transaction pooler (port 6543) — pg_dump cannot run there.
#   BACKUP_ENCRYPTION_KEY   Long random passphrase; required again to restore.
# Optional env:
#   BACKUP_DIR              Output directory (default: backups)
#   BACKUP_OUTPUT           Exact output file path (default: backups/apexbuddy-<UTC>.sql.enc)
#   PG_DUMP_MODE            auto (default) | docker | local
#   BACKUP_PG_IMAGE         Docker image when PG_DUMP_MODE=docker (default: postgres:17-alpine)
#
# The dump contains the public schema (tables, RPCs, RLS policies, indexes) and
# app rows, excluding only the short-lived api_rate_limits counters. It is a
# plain SQL dump encrypted with AES-256-CBC + PBKDF2 (OpenSSL). Restore with
# scripts/restore-db.sh, then re-run migrations 0001→0004 so object grants and
# Supabase-managed (auth trigger, storage, realtime) pieces are recreated.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

die() { echo "backup-db: $*" >&2; exit 2; }

[[ -n "${SUPABASE_DB_URL:-}" ]] || die "SUPABASE_DB_URL is required (direct or session-pooler URI, port 5432)"
[[ -n "${BACKUP_ENCRYPTION_KEY:-}" ]] || die "BACKUP_ENCRYPTION_KEY is required"
command -v node >/dev/null 2>&1 || die "node is required (reads scripts/pg-env.mjs)"
command -v openssl >/dev/null 2>&1 || die "openssl is required for encryption"

# Turn the URI into discrete PG* env vars so the password never appears in argv.
PG_ENV_LINES="$(DB_URI="$SUPABASE_DB_URL" node "$SCRIPT_DIR/pg-env.mjs")"
while IFS=$'\t' read -r key value; do
  [[ -n "$key" ]] || continue
  export "${key}=${value}"
done <<< "$PG_ENV_LINES"

if [[ "${PGPORT:-5432}" == "6543" ]]; then
  die "port 6543 is the Supabase transaction pooler and cannot run pg_dump; use the direct or session pooler (5432) URI"
fi

umask 077
BACKUP_DIR="${BACKUP_DIR:-backups}"
mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_OUTPUT="${BACKUP_OUTPUT:-$BACKUP_DIR/apexbuddy-$STAMP.sql.enc}"
TMP_SQL="$(mktemp "${TMPDIR:-/tmp}/apexbuddy-backup.XXXXXX.sql")"
cleanup() { rm -f "$TMP_SQL"; }
trap cleanup EXIT

DUMP_ARGS=(
  --format=plain
  --no-owner
  --no-privileges
  --schema=public
  --exclude-table-data=public.api_rate_limits
)

mode="${PG_DUMP_MODE:-auto}"
if [[ "$mode" == "auto" ]]; then
  if command -v docker >/dev/null 2>&1; then
    mode=docker
  elif command -v pg_dump >/dev/null 2>&1; then
    mode=local
  else
    die "neither docker nor pg_dump is available (install Docker Desktop or PostgreSQL 17 client tools)"
  fi
fi

case "$mode" in
  docker)
    command -v docker >/dev/null 2>&1 || die "PG_DUMP_MODE=docker but docker is not installed"
    docker info >/dev/null 2>&1 || die "the Docker daemon is not reachable"
    # `-e VAR` with no value forwards the value from this process's environment,
    # so the database password stays out of docker's argv and out of logs.
    docker run --rm \
      -e PGHOST -e PGPORT -e PGUSER -e PGPASSWORD -e PGDATABASE -e PGSSLMODE -e PGCONNECT_TIMEOUT \
      "${BACKUP_PG_IMAGE:-postgres:17-alpine}" \
      pg_dump "${DUMP_ARGS[@]}" > "$TMP_SQL"
    ;;
  local)
    command -v pg_dump >/dev/null 2>&1 || die "PG_DUMP_MODE=local but pg_dump is not installed"
    echo "backup-db: using local pg_dump $(pg_dump --version | awk '{print $3}') (must be >= the Supabase Postgres major version)" >&2
    pg_dump "${DUMP_ARGS[@]}" > "$TMP_SQL"
    ;;
  *)
    die "PG_DUMP_MODE must be auto, docker or local"
    ;;
esac

if [[ ! -s "$TMP_SQL" ]] || ! grep -q "PostgreSQL database dump" "$TMP_SQL"; then
  die "pg_dump did not produce a usable SQL dump"
fi

openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -salt \
  -in "$TMP_SQL" -out "$BACKUP_OUTPUT" -pass env:BACKUP_ENCRYPTION_KEY

if [[ ! -s "$BACKUP_OUTPUT" ]]; then
  die "encrypted backup was not written"
fi

bytes="$(wc -c < "$BACKUP_OUTPUT" | tr -d ' ')"
echo "backup-db: wrote $BACKUP_OUTPUT ($bytes bytes, AES-256-CBC encrypted)"
