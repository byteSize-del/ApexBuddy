#!/usr/bin/env node
/**
 * Converts a postgres:// or postgresql:// connection URI into tab-separated
 * libpq environment variables (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE,
 * PGSSLMODE, PGCONNECT_TIMEOUT) for the shell backup/restore scripts.
 *
 * Reads the URI from DB_URI (never argv) and prints only KEY<TAB>VALUE lines to
 * stdout — nothing is logged. URL-encoded usernames/passwords are decoded and
 * CR/LF are stripped so a value can never inject extra environment lines.
 */
const raw = process.env.DB_URI?.trim();
if (!raw) {
  console.error("pg-env: DB_URI is required");
  process.exit(2);
}

let url;
try {
  url = new URL(raw);
} catch {
  console.error("pg-env: DB_URI is not a valid URI");
  process.exit(2);
}
if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
  console.error("pg-env: DB_URI must start with postgres:// or postgresql://");
  process.exit(2);
}

const clean = (value) => String(value ?? "").replace(/[\r\n\t]/g, "");
const params = url.searchParams;
const host = params.get("host") ?? url.hostname;
const port = params.get("port") ?? url.port ?? "5432";
const user = decodeURIComponent(url.username);
const password = decodeURIComponent(url.password);
const database = decodeURIComponent(url.pathname.replace(/^\//, "")) || params.get("dbname") || "postgres";
const sslmode = params.get("sslmode") ?? "require";

const entries = [
  ["PGHOST", host],
  ["PGPORT", port],
  ["PGUSER", user],
  ["PGPASSWORD", password],
  ["PGDATABASE", database],
  ["PGSSLMODE", sslmode],
  ["PGCONNECT_TIMEOUT", params.get("connect_timeout") ?? "20"],
].filter(([, value]) => clean(value) !== "");

if (!host) {
  console.error("pg-env: DB_URI has no host");
  process.exit(2);
}

process.stdout.write(entries.map(([key, value]) => `${key}\t${clean(value)}`).join("\n") + "\n");
