import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { REQUEST_ID_HEADER } from "@/lib/server/logger";
import {
  buildHealthPayload,
  checkDatabaseReachable,
  checkSupabaseEnv,
  getReadiness,
  isValidSupabaseUrl,
  READY_TIMEOUT_MS,
} from "@/lib/server/health";
import { GET as healthGET } from "@/app/api/health/route";
import { GET as readyGET } from "@/app/api/ready/route";

const URL_OK = "https://project.supabase.co";
const KEY_OK = "anon-key";

function jsonResponse(status: number, body: unknown = []): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("health liveness helpers", () => {
  it("builds a dependency-free payload with status, commit and timestamp", () => {
    const before = Math.round(process.uptime());
    const payload = buildHealthPayload(new Date("2026-12-25T10:00:00.000Z"));
    expect(payload.status).toBe("ok");
    expect(payload.service).toBe("apexbuddy");
    expect(payload.timestamp).toBe("2026-12-25T10:00:00.000Z");
    expect(payload.uptimeSec).toBeGreaterThanOrEqual(before);
    expect(payload.commit === null || /^[0-9a-f]{6,40}$/i.test(payload.commit)).toBe(true);
  });

  it("GET /api/health answers 200 with no-store + request id and no dependency calls", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const logSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      const response = healthGET(new NextRequest("http://localhost/api/health"));
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get(REQUEST_ID_HEADER)).toMatch(/^[0-9a-f-]{36}$/i);
      const body = (await response.json()) as { status: string; service: string };
      expect(body.status).toBe("ok");
      expect(body.service).toBe("apexbuddy");
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalledTimes(1);
      const line = JSON.parse(logSpy.mock.calls[0][0] as string);
      expect(line).toMatchObject({ msg: "http_request", method: "GET", path: "/api/health", status: 200 });
    } finally {
      logSpy.mockRestore();
      fetchSpy.mockRestore();
    }
  });
});

describe("checkSupabaseEnv / isValidSupabaseUrl", () => {
  it("reports both missing vars", () => {
    const status = checkSupabaseEnv({ url: "", key: "" });
    expect(status.ok).toBe(false);
    expect(status.missing).toEqual(["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]);
  });

  it("reports a single missing var and tolerates whitespace + trailing slash", () => {
    expect(checkSupabaseEnv({ url: " https://x.supabase.co/ ", key: "" }).missing).toEqual([
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    ]);
    expect(checkSupabaseEnv({ url: "https://x.supabase.co", key: " key " })).toEqual({ ok: true, missing: [] });
  });

  it("validates absolute http(s) URLs only", () => {
    expect(isValidSupabaseUrl("https://project.supabase.co")).toBe(true);
    expect(isValidSupabaseUrl("http://127.0.0.1:54321")).toBe(true);
    expect(isValidSupabaseUrl("not a url")).toBe(false);
    expect(isValidSupabaseUrl("ftp://project.supabase.co")).toBe(false);
    expect(isValidSupabaseUrl("javascript:alert(1)")).toBe(false);
  });
});

describe("checkDatabaseReachable", () => {
  it("probes PostgREST with the anon key and accepts any 2xx (even RLS-empty)", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, []));
    const result = await checkDatabaseReachable({ url: `${URL_OK}/`, anonKey: KEY_OK, fetchImpl });
    expect(result).toEqual({ ok: true, status: 200 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(calledUrl).toBe(`${URL_OK}/rest/v1/profiles?select=id&limit=1`);
    expect(init.method).toBe("GET");
    expect(init.cache).toBe("no-store");
    expect(init.redirect).toBe("manual");
    const headers = init.headers as Record<string, string>;
    expect(headers.apikey).toBe(KEY_OK);
    expect(headers.Authorization).toBe(`Bearer ${KEY_OK}`);
    expect((init.signal as AbortSignal).aborted).toBe(false);
  });

  it("fails on non-2xx responses without throwing", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(503, { message: "unavailable" }));
    await expect(checkDatabaseReachable({ url: URL_OK, anonKey: KEY_OK, fetchImpl })).resolves.toEqual({
      ok: false,
      reason: "http_error",
      status: 503,
    });
  });

  it("fails on network errors", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(checkDatabaseReachable({ url: URL_OK, anonKey: KEY_OK, fetchImpl })).resolves.toEqual({
      ok: false,
      reason: "network_error",
    });
  });

  it("aborts and reports a timeout when Supabase hangs", async () => {
    const fetchImpl = vi.fn(
      (_url: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("aborted");
            err.name = "AbortError";
            reject(err);
          });
        }),
    );
    const startedAt = Date.now();
    const result = await checkDatabaseReachable({
      url: URL_OK,
      anonKey: KEY_OK,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      timeoutMs: 25,
    });
    expect(result).toEqual({ ok: false, reason: "timeout" });
    expect(Date.now() - startedAt).toBeLessThan(1000);
    expect(READY_TIMEOUT_MS).toBe(3000);
  });
});

describe("getReadiness", () => {
  it("is not ready (and skips the network) when env vars are missing", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200));
    const result = await getReadiness({ env: { url: "", key: "" }, fetchImpl, now: new Date("2026-12-25T10:00:00.000Z") });
    expect(result.ok).toBe(false);
    expect(result.body).toEqual({
      status: "not_ready",
      checks: { env: "missing", database: "skipped" },
      timestamp: "2026-12-25T10:00:00.000Z",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("flags malformed Supabase URLs as invalid env", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200));
    const result = await getReadiness({ env: { url: "supabase.co", key: KEY_OK }, fetchImpl });
    expect(result.ok).toBe(false);
    expect(result.body.checks).toEqual({ env: "invalid", database: "skipped" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("is ready only when env exists and the database probe succeeds", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, []));
    const result = await getReadiness({ env: { url: URL_OK, key: KEY_OK }, fetchImpl });
    expect(result.ok).toBe(true);
    expect(result.body.status).toBe("ready");
    expect(result.body.checks).toEqual({ env: "ok", database: "ok" });
  });

  it("is not ready when the database probe fails", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(500));
    const result = await getReadiness({ env: { url: URL_OK, key: KEY_OK }, fetchImpl });
    expect(result.ok).toBe(false);
    expect(result.body.status).toBe("not_ready");
    expect(result.body.checks).toEqual({ env: "ok", database: "unreachable" });
  });

  it("GET /api/ready returns 503 JSON with no-store when Supabase is unreachable", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", URL_OK);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", KEY_OK);
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));
    const logSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const response = await readyGET(new NextRequest("http://localhost/api/ready"));
      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get(REQUEST_ID_HEADER)).toBeTruthy();
      const body = (await response.json()) as { status: string; checks: { env: string; database: string } };
      expect(body.status).toBe("not_ready");
      expect(body.checks.env).toBe("ok");
      expect(body.checks.database).toBe("unreachable");
      const line = JSON.parse(logSpy.mock.calls[0][0] as string);
      expect(line).toMatchObject({ msg: "http_request", path: "/api/ready", status: 503, errorCode: "notReady" });
    } finally {
      logSpy.mockRestore();
      fetchSpy.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it("GET /api/ready returns 200 JSON when env exists and PostgREST answers", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", URL_OK);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", KEY_OK);
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse(200, []));
    const logSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      const response = await readyGET(new NextRequest("http://localhost/api/ready"));
      expect(response.status).toBe(200);
      const body = (await response.json()) as { status: string; checks: { env: string; database: string } };
      expect(body.status).toBe("ready");
      expect(body.checks).toEqual({ env: "ok", database: "ok" });
    } finally {
      logSpy.mockRestore();
      fetchSpy.mockRestore();
      vi.unstubAllEnvs();
    }
  });
});
