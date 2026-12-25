/**
 * Health + readiness helpers shared by /api/health, /api/ready and unit tests.
 *
 * Liveness must never touch the network or environment so it stays fast and
 * always answers when the process is up. Readiness validates configuration and
 * probes PostgREST (with a short timeout) so deploys and uptime monitors can
 * tell a healthy instance from one that cannot serve data.
 */

export const READY_TIMEOUT_MS = 3000;

export type MissingEnvVar = "NEXT_PUBLIC_SUPABASE_URL" | "NEXT_PUBLIC_SUPABASE_ANON_KEY";

export interface SupabaseEnvStatus {
  ok: boolean;
  missing: MissingEnvVar[];
}

export type DatabaseCheck =
  | { ok: true; status: number }
  | { ok: false; reason: "timeout" | "network_error" | "http_error"; status?: number };

export interface ReadinessBody {
  status: "ready" | "not_ready";
  checks: {
    env: "ok" | "missing" | "invalid";
    database: "ok" | "unreachable" | "skipped";
  };
  timestamp: string;
}

function resolveSupabaseEnv(env: { url?: string; key?: string } = {}): { url: string; key: string } {
  return {
    url: (env.url ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, ""),
    key: (env.key ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim(),
  };
}

/** True when the Supabase URL is an absolute http(s) origin. */
export function isValidSupabaseUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function checkSupabaseEnv(env: { url?: string; key?: string } = {}): SupabaseEnvStatus {
  const { url, key } = resolveSupabaseEnv(env);
  const missing: MissingEnvVar[] = [];
  if (!url) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!key) missing.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  return { ok: missing.length === 0, missing };
}

/** Builds the liveness payload. No dependencies, no secrets, no network. */
export function buildHealthPayload(now: Date = new Date()): {
  status: "ok";
  service: "apexbuddy";
  commit: string | null;
  uptimeSec: number;
  timestamp: string;
} {
  const commit = (process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT_SHA || "").trim() || null;
  return {
    status: "ok",
    service: "apexbuddy",
    commit,
    uptimeSec: Math.round(process.uptime()),
    timestamp: now.toISOString(),
  };
}

/**
 * Minimal PostgREST probe: asks for at most one profile id with the public anon
 * key. RLS may return an empty list — any 2xx proves PostgREST + Postgres are
 * answering. Redirects are rejected so a captive portal cannot fake readiness.
 */
export async function checkDatabaseReachable(options: {
  url: string;
  anonKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<DatabaseCheck> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? READY_TIMEOUT_MS);
  const base = options.url.trim().replace(/\/+$/, "");
  try {
    const response = await (options.fetchImpl ?? fetch)(`${base}/rest/v1/profiles?select=id&limit=1`, {
      method: "GET",
      headers: {
        apikey: options.anonKey,
        Authorization: `Bearer ${options.anonKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
      redirect: "manual",
      signal: controller.signal,
    });
    // Release the socket; the probe only cares about the status line.
    await response.body?.cancel().catch(() => undefined);
    if (response.ok) return { ok: true, status: response.status };
    return { ok: false, reason: "http_error", status: response.status };
  } catch (err) {
    const aborted = controller.signal.aborted || (err instanceof Error && err.name === "AbortError");
    return { ok: false, reason: aborted ? "timeout" : "network_error" };
  } finally {
    clearTimeout(timer);
  }
}

/** Full readiness evaluation used by GET /api/ready. */
export async function getReadiness(options: {
  env?: { url?: string; key?: string };
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: Date;
} = {}): Promise<{ ok: boolean; body: ReadinessBody }> {
  const { url, key } = resolveSupabaseEnv(options.env);
  const timestamp = (options.now ?? new Date()).toISOString();

  if (!url || !key) {
    return {
      ok: false,
      body: {
        status: "not_ready",
        checks: { env: "missing", database: "skipped" },
        timestamp,
      },
    };
  }
  if (!isValidSupabaseUrl(url)) {
    return {
      ok: false,
      body: {
        status: "not_ready",
        checks: { env: "invalid", database: "skipped" },
        timestamp,
      },
    };
  }

  const database = await checkDatabaseReachable({
    url,
    anonKey: key,
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs,
  });
  const ready = database.ok;
  return {
    ok: ready,
    body: {
      status: ready ? "ready" : "not_ready",
      checks: { env: "ok", database: ready ? "ok" : "unreachable" },
      timestamp,
    },
  };
}
