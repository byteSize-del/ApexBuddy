import { describe, expect, it, vi } from "vitest";
import {
  formatLogEntry,
  logError,
  logInfo,
  logRequest,
  logWarn,
  redactString,
  REQUEST_ID_HEADER,
  resolveRequestId,
  sanitizeFields,
  stripQuery,
  writeLog,
  type LogSink,
} from "@/lib/server/logger";

function fakeSink() {
  const lines: Record<"info" | "warn" | "error", string[]> = { info: [], warn: [], error: [] };
  const sink: LogSink = {
    info: (line) => lines.info.push(line),
    warn: (line) => lines.warn.push(line),
    error: (line) => lines.error.push(line),
  };
  return { lines, sink };
}

const SAMPLE_JWT =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4ifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";

describe("formatLogEntry", () => {
  it("emits a single-line JSON object with ts, level, msg and extra fields", () => {
    const line = formatLogEntry("info", "hello", { requestId: "req-12345678", durationMs: 12 }, new Date("2026-12-25T10:00:00.000Z"));
    expect(line).not.toContain("\n");
    expect(JSON.parse(line)).toEqual({
      requestId: "req-12345678",
      durationMs: 12,
      ts: "2026-12-25T10:00:00.000Z",
      level: "info",
      msg: "hello",
    });
  });

  it("never lets caller fields spoof ts/level/msg", () => {
    const parsed = JSON.parse(
      formatLogEntry("warn", "real message", { ts: "1999-01-01", level: "info", msg: "fake" }, new Date("2026-01-01T00:00:00.000Z")),
    );
    expect(parsed.ts).toBe("2026-01-01T00:00:00.000Z");
    expect(parsed.level).toBe("warn");
    expect(parsed.msg).toBe("real message");
  });

  it("handles circular objects, errors, bigints and non-finite numbers without throwing", () => {
    const circular: Record<string, unknown> = { name: "loop" };
    circular.self = circular;
    const line = formatLogEntry("error", "boom", {
      circular,
      error: new Error("something failed"),
      big: 10n,
      bad: Number.NaN,
      fn: () => undefined,
    });
    const parsed = JSON.parse(line);
    expect(parsed.circular).toEqual({ name: "loop", self: "[circular]" });
    expect(parsed.error.name).toBe("Error");
    expect(parsed.error.message).toBe("something failed");
    expect(parsed.big).toBe("10");
    expect(parsed.bad).toBeNull();
    expect(parsed.fn).toBe("[function]");
  });

  it("truncates oversized strings", () => {
    const parsed = JSON.parse(formatLogEntry("info", "long", { note: "x".repeat(5000) }));
    expect(parsed.note.length).toBeLessThanOrEqual(2001);
    expect(parsed.note.endsWith("…")).toBe(true);
  });
});

describe("redaction", () => {
  it("redacts sensitive keys at any depth, including arrays", () => {
    const safe = sanitizeFields({
      authorization: "Bearer abc",
      cookie: "sb-x-auth-token=abc",
      provider_token: "tok",
      apikey: "anon",
      email: "streamer@example.test",
      accessToken: "tok",
      password: "pw",
      code: "oauth-code",
      errorCode: "circuitOpen",
      nested: { user: { E_MAIL: "a@b.co", refresh_token: "r", keep: "visible" } },
      list: [{ token: "secret", id: 1 }, "plain"],
    });
    expect(safe.authorization).toBe("[redacted]");
    expect(safe.cookie).toBe("[redacted]");
    expect(safe.provider_token).toBe("[redacted]");
    expect(safe.apikey).toBe("[redacted]");
    expect(safe.email).toBe("[redacted]");
    expect(safe.accessToken).toBe("[redacted]");
    expect(safe.password).toBe("[redacted]");
    expect(safe.code).toBe("[redacted]");
    expect(safe.errorCode).toBe("circuitOpen");
    expect(safe.nested).toEqual({ user: { E_MAIL: "[redacted]", refresh_token: "[redacted]", keep: "visible" } });
    expect(safe.list).toEqual([{ token: "[redacted]", id: 1 }, "plain"]);
  });

  it("scrubs e-mail addresses from free-form strings and error messages", () => {
    expect(redactString("login failed for streamer@example.test")).toBe("login failed for [redacted-email]");
    const parsed = JSON.parse(formatLogEntry("warn", "mail to a.b+tag@sub.example.co", { error: new Error("bad user x@y.io") }));
    expect(parsed.msg).toBe("mail to [redacted-email]");
    expect(parsed.error.message).toBe("bad user [redacted-email]");
  });

  it("scrubs bearer tokens, JWTs, query secrets and Supabase auth cookies", () => {
    const bearer = redactString("Authorization: Bearer ya29.a0AfH6SMB-example_token");
    expect(bearer).toBe("Authorization: Bearer [redacted]");
    expect(bearer).not.toContain("ya29");

    const jwt = redactString(`token=${SAMPLE_JWT} done`);
    expect(jwt).toBe("token=[redacted] done");

    const query = redactString("/callback?code=super-secret-code&state=ok&access_token=abc#frag");
    expect(query).toBe("/callback?code=[redacted]&state=ok&access_token=[redacted]#frag");

    const cookie = redactString("Cookie: sb-abc123-auth-token=base64-xyz; other=1");
    expect(cookie).toBe("Cookie: sb-auth-token=[redacted]; other=1");
  });

  it("does not touch ordinary operational values", () => {
    const safe = sanitizeFields({ method: "GET", path: "/api/youtube/videos", status: 502, errorCode: "networkError" });
    expect(safe).toEqual({ method: "GET", path: "/api/youtube/videos", status: 502, errorCode: "networkError" });
  });
});

describe("writeLog / level helpers", () => {
  it("routes each level to the matching sink method as JSON", () => {
    const { lines, sink } = fakeSink();
    logInfo("i", { a: 1 }, sink);
    logWarn("w", { b: 2 }, sink);
    logError("e", { c: 3 }, sink);
    expect(lines.info).toHaveLength(1);
    expect(lines.warn).toHaveLength(1);
    expect(lines.error).toHaveLength(1);
    expect(JSON.parse(lines.warn[0])).toMatchObject({ level: "warn", msg: "w", b: 2 });
  });

  it("uses console by default for writeLog", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      writeLog("warn", "default sink", { errorCode: "x" });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(JSON.parse(spy.mock.calls[0][0] as string)).toMatchObject({ level: "warn", msg: "default sink", errorCode: "x" });
    } finally {
      spy.mockRestore();
    }
  });
});

describe("resolveRequestId / stripQuery", () => {
  it("keeps a caller-supplied safe request id", () => {
    const request = { headers: new Headers({ [REQUEST_ID_HEADER]: "edge-req_12345678" }) };
    expect(resolveRequestId(request)).toBe("edge-req_12345678");
  });

  it("rejects short, whitespace or injection-prone ids and generates a UUID instead", () => {
    for (const bad of ["short", "has space 12345678", "line\nbreak-12345678", "semi;colon-12345678", "x".repeat(65), ""]) {
      const request = { headers: { get: () => bad } };
      const generated = resolveRequestId(request, () => "generated-id-123");
      expect(generated).toBe("generated-id-123");
    }
    const fresh = resolveRequestId({ headers: new Headers() });
    expect(fresh).toMatch(/^[0-9a-f-]{36}$/i);
    expect(resolveRequestId(null)).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it("strips query strings so tokens never reach request logs", () => {
    expect(stripQuery("/api/youtube/videos?part=snippet&key=secret")).toBe("/api/youtube/videos");
    expect(stripQuery("/api/health")).toBe("/api/health");
  });
});

describe("logRequest", () => {
  it("derives level from status, rounds duration, strips the query and keeps only safe fields", () => {
    const { lines, sink } = fakeSink();
    logRequest({ requestId: "req-12345678", method: "get", path: "/api/youtube/videos?key=abc", status: 200, durationMs: 41.6 }, sink);
    logRequest({ requestId: "req-12345678", method: "GET", path: "/api/youtube/videos", status: 429, durationMs: 2, errorCode: "rateLimitExceeded" }, sink);
    logRequest({ requestId: "req-12345678", method: "GET", path: "/api/ready", status: 503, durationMs: 3000, errorCode: "notReady" }, sink);

    expect(lines.info).toHaveLength(1);
    expect(lines.warn).toHaveLength(1);
    expect(lines.error).toHaveLength(1);

    const ok = JSON.parse(lines.info[0]);
    expect(ok).toMatchObject({
      msg: "http_request",
      requestId: "req-12345678",
      method: "GET",
      path: "/api/youtube/videos",
      status: 200,
      durationMs: 42,
    });
    expect(lines.info[0]).not.toContain("abc");

    expect(JSON.parse(lines.warn[0])).toMatchObject({ level: "warn", status: 429, errorCode: "rateLimitExceeded" });
    expect(JSON.parse(lines.error[0])).toMatchObject({ level: "error", status: 503, errorCode: "notReady" });
  });

  it("omits errorCode when empty and redacts tokens accidentally placed in paths", () => {
    const { lines, sink } = fakeSink();
    logRequest({ requestId: "req-12345678", method: "GET", path: "/cb?code=secret", status: 200, durationMs: 1, errorCode: null }, sink);
    const parsed = JSON.parse(lines.info[0]);
    expect(parsed).not.toHaveProperty("errorCode");
    expect(parsed.path).toBe("/cb");
  });
});
