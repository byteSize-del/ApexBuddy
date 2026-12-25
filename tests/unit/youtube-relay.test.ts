import { describe, expect, it, vi } from "vitest";
import { CircuitBreaker } from "@/lib/server/circuit-breaker";
import {
  handleYouTubeChatSend,
  handleYouTubeRelay,
  parseRateLimitDecision,
  type UpstreamResponse,
  type YouTubeChatSendDeps,
  type YouTubeRelayDeps,
} from "@/lib/server/youtube-relay";

function makeDeps(overrides: Partial<YouTubeRelayDeps> = {}): YouTubeRelayDeps {
  return {
    authenticate: vi.fn(async () => ({ userId: "user-1" })),
    checkRateLimit: vi.fn(async () => ({ allowed: true })),
    getAccessToken: vi.fn(() => "secret-token"),
    fetchUpstream: vi.fn(async (): Promise<UpstreamResponse> => ({
      status: 200,
      body: JSON.stringify({ items: [{ id: "live-1" }] }),
      contentType: "application/json; charset=utf-8",
    })),
    breaker: new CircuitBreaker({ failureThreshold: 3, cooldownMs: 10_000 }),
    ...overrides,
  };
}

const call = (deps: YouTubeRelayDeps, path = ["channels"], query = "part=snippet&mine=true") =>
  handleYouTubeRelay({ segments: path, searchParams: new URLSearchParams(query) }, deps);

describe("YouTube relay core", () => {
  it("forwards allowlisted playlistItems GET requests for uploads-playlist fallback", async () => {
    const fetchUpstream = vi.fn(async (): Promise<UpstreamResponse> => ({
      status: 200,
      body: '{"items":[]}',
      contentType: "application/json",
    }));
    const deps = makeDeps({ fetchUpstream });
    const result = await call(deps, ["playlistItems"], "part=contentDetails&playlistId=UUabc123&maxResults=5");
    expect(result.status).toBe(200);
    const [url] = fetchUpstream.mock.calls[0] as unknown as [string, string];
    expect(url).toBe(
      "https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId=UUabc123&maxResults=5",
    );
  });

  it("rejects endpoints outside the read-only allowlist", async () => {
    const deps = makeDeps();
    const result = await call(deps, ["search"]);
    expect(result.status).toBe(404);
    expect(result.errorCode).toBe("invalidEndpoint");
    expect(deps.authenticate).not.toHaveBeenCalled();
  });

  it("requires a signed-in Supabase user", async () => {
    const deps = makeDeps({ authenticate: vi.fn(async () => null) });
    const result = await call(deps);
    expect(result.status).toBe(401);
    expect(result.errorCode).toBe("unauthenticated");
    expect(JSON.parse(result.body).error.errors[0].reason).toBe("authError");
    expect(deps.fetchUpstream).not.toHaveBeenCalled();
  });

  it("returns 429 + Retry-After without touching YouTube when rate limited", async () => {
    const deps = makeDeps({ checkRateLimit: vi.fn(async () => ({ allowed: false, retryAfterSec: 17 })) });
    const result = await call(deps);
    expect(result.status).toBe(429);
    expect(result.headers["Retry-After"]).toBe("17");
    expect(result.errorCode).toBe("rateLimitExceeded");
    expect(deps.fetchUpstream).not.toHaveBeenCalled();
  });

  it("fails open when the rate-limit check throws", async () => {
    const deps = makeDeps({ checkRateLimit: vi.fn(async () => Promise.reject(new Error("db down"))) });
    const result = await call(deps);
    expect(result.status).toBe(200);
    expect(deps.fetchUpstream).toHaveBeenCalledTimes(1);
  });

  it("requires the HttpOnly token cookie", async () => {
    const deps = makeDeps({ getAccessToken: vi.fn(() => null) });
    const result = await call(deps);
    expect(result.status).toBe(401);
    expect(result.clearYouTubeSession).toBe(true);
    expect(result.errorCode).toBe("tokenMissing");
  });

  it("forwards the GET + bearer token to googleapis and relays the response", async () => {
    const fetchUpstream = vi.fn(async (): Promise<UpstreamResponse> => ({
      status: 200,
      body: '{"items":[]}',
      contentType: "application/json",
    }));
    const deps = makeDeps({ fetchUpstream });
    const result = await call(deps, ["liveChat/messages"], "liveChatId=abc&part=snippet");
    expect(result.status).toBe(200);
    expect(result.errorCode).toBeNull();
    expect(result.body).toBe('{"items":[]}');
    expect(result.headers["Cache-Control"]).toBe("no-store");

    const [url, token] = fetchUpstream.mock.calls[0] as unknown as [string, string];
    expect(url).toBe("https://www.googleapis.com/youtube/v3/liveChat/messages?liveChatId=abc&part=snippet");
    expect(token).toBe("secret-token");
  });

  it("clears the token cookie on upstream 401", async () => {
    const deps = makeDeps({
      fetchUpstream: vi.fn(async () => ({ status: 401, body: '{"error":{"status":"UNAUTHENTICATED"}}' })),
    });
    const result = await call(deps);
    expect(result.status).toBe(401);
    expect(result.clearYouTubeSession).toBe(true);
    expect(result.errorCode).toBe("upstreamUnauthorized");
  });

  it("opens the circuit after repeated 5xx/network failures and half-opens after the cooldown", async () => {
    let now = 1_000;
    const breaker = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 5_000, now: () => now });
    const fetchUpstream = vi.fn(async (): Promise<UpstreamResponse> => {
      throw new Error("connection reset");
    });
    const deps = makeDeps({ breaker, fetchUpstream });

    expect((await call(deps)).status).toBe(502);
    expect((await call(deps)).errorCode).toBe("networkError");
    expect(breaker.snapshot().state).toBe("open");

    const blocked = await call(deps);
    expect(blocked.status).toBe(503);
    expect(blocked.errorCode).toBe("circuitOpen");
    expect(blocked.headers["Retry-After"]).toBe("5");
    expect(JSON.parse(blocked.body).error.errors[0].reason).toBe("circuitOpen");
    expect(fetchUpstream).toHaveBeenCalledTimes(2);

    // Cooldown elapsed: one half-open probe is allowed and closes the circuit on success.
    now += 5_000;
    fetchUpstream.mockResolvedValueOnce({ status: 200, body: "{}" });
    const probe = await call(deps);
    expect(probe.status).toBe(200);
    expect(breaker.snapshot().state).toBe("closed");
  });

  it("re-opens a half-open circuit when the probe fails", async () => {
    let now = 0;
    const breaker = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 4_000, now: () => now });
    const deps = makeDeps({
      breaker,
      fetchUpstream: vi.fn(async () => ({ status: 503, body: "upstream down" })),
    });
    expect((await call(deps)).status).toBe(503);
    now = 4_000;
    expect((await call(deps)).status).toBe(503);
    expect(breaker.snapshot().state).toBe("open");
    expect(breaker.snapshot().retryAfterSec).toBe(4);
  });

  it("maps aborted upstream calls to 504 timeout", async () => {
    const deps = makeDeps({
      upstreamTimeoutMs: 5,
      fetchUpstream: (_url, _token, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    });
    const result = await call(deps);
    expect(result.status).toBe(504);
    expect(result.errorCode).toBe("timeout");
    expect(JSON.parse(result.body).error.errors[0].reason).toBe("timeout");
  });
});

describe("parseRateLimitDecision", () => {
  it("fails open on malformed responses", () => {
    expect(parseRateLimitDecision(null)).toEqual({ allowed: true });
    expect(parseRateLimitDecision({ allowed: true })).toEqual({ allowed: true });
  });

  it("parses denial with a bounded retry delay", () => {
    expect(parseRateLimitDecision({ allowed: false, retry_after_sec: 12 })).toEqual({
      allowed: false,
      retryAfterSec: 12,
    });
    expect(parseRateLimitDecision({ allowed: false, retry_after_sec: 999999 })).toEqual({
      allowed: false,
      retryAfterSec: 3600,
    });
    expect(parseRateLimitDecision({ allowed: false, retry_after_sec: "nope" })).toEqual({
      allowed: false,
      retryAfterSec: 60,
    });
  });
});

function makeSendDeps(overrides: Partial<YouTubeChatSendDeps> = {}): YouTubeChatSendDeps {
  return {
    authenticate: vi.fn(async () => ({ userId: "user-1" })),
    checkRateLimit: vi.fn(async () => ({ allowed: true })),
    getAccessToken: vi.fn(() => "secret-token"),
    postUpstream: vi.fn(async (): Promise<UpstreamResponse> => ({
      status: 200,
      body: JSON.stringify({ id: "msg-1" }),
      contentType: "application/json; charset=utf-8",
    })),
    breaker: new CircuitBreaker({ failureThreshold: 3, cooldownMs: 10_000 }),
    ...overrides,
  };
}

describe("handleYouTubeChatSend", () => {
  it("requires an authenticated user", async () => {
    const deps = makeSendDeps({ authenticate: vi.fn(async () => null) });
    const res = await handleYouTubeChatSend({ liveChatId: "Cg0KCtest123", message: "hello" }, deps);
    expect(res.status).toBe(401);
    expect(res.errorCode).toBe("unauthenticated");
    expect(deps.postUpstream).not.toHaveBeenCalled();
  });

  it("rejects invalid liveChatId or message length before hitting rate limits", async () => {
    const deps = makeSendDeps();
    const badId = await handleYouTubeChatSend({ liveChatId: "bad!", message: "hello" }, deps);
    expect(badId.status).toBe(400);
    expect(badId.errorCode).toBe("invalidLiveChatId");

    const emptyMsg = await handleYouTubeChatSend({ liveChatId: "Cg0KCtest123", message: "   \n  " }, deps);
    expect(emptyMsg.status).toBe(400);
    expect(emptyMsg.errorCode).toBe("invalidMessage");

    const longMsg = await handleYouTubeChatSend({ liveChatId: "Cg0KCtest123", message: "a".repeat(201) }, deps);
    expect(longMsg.status).toBe(400);
    expect(longMsg.errorCode).toBe("invalidMessage");
    expect(deps.checkRateLimit).not.toHaveBeenCalled();
  });

  it("enforces rate limit and clears cookie when token is missing", async () => {
    const limited = await handleYouTubeChatSend(
      { liveChatId: "Cg0KCtest123", message: "hello" },
      makeSendDeps({ checkRateLimit: vi.fn(async () => ({ allowed: false, retryAfterSec: 9 })) }),
    );
    expect(limited.status).toBe(429);
    expect(limited.headers["Retry-After"]).toBe("9");
    expect(limited.errorCode).toBe("rateLimitExceeded");

    const missing = await handleYouTubeChatSend(
      { liveChatId: "Cg0KCtest123", message: "hello" },
      makeSendDeps({ getAccessToken: vi.fn(() => null) }),
    );
    expect(missing.status).toBe(401);
    expect(missing.clearYouTubeSession).toBe(true);
    expect(missing.errorCode).toBe("tokenMissing");
  });

  it("posts the exact liveChatMessages.insert payload and strips control characters", async () => {
    const postUpstream = vi.fn(async (): Promise<UpstreamResponse> => ({
      status: 200,
      body: '{"id":"msg-1"}',
      contentType: "application/json",
    }));
    const res = await handleYouTubeChatSend(
      { liveChatId: "Cg0KCtest123", message: "Hi\nchat\t!" },
      makeSendDeps({ postUpstream }),
    );
    expect(res.status).toBe(200);
    expect(res.errorCode).toBeNull();
    const [url, token, body] = postUpstream.mock.calls[0] as unknown as [string, string, string];
    expect(url).toBe("https://www.googleapis.com/youtube/v3/liveChat/messages?part=snippet");
    expect(token).toBe("secret-token");
    expect(JSON.parse(body)).toEqual({
      snippet: {
        liveChatId: "Cg0KCtest123",
        type: "textMessageEvent",
        textMessageDetails: { messageText: "Hi chat !" },
      },
    });
  });

  it("handles upstream 401/403, open circuit breaker, and timeouts", async () => {
    const unauth = await handleYouTubeChatSend(
      { liveChatId: "Cg0KCtest123", message: "hello" },
      makeSendDeps({ postUpstream: vi.fn(async () => ({ status: 401, body: "{}" })) }),
    );
    expect(unauth.clearYouTubeSession).toBe(true);
    expect(unauth.errorCode).toBe("upstreamUnauthorized");

    const forbidden = await handleYouTubeChatSend(
      { liveChatId: "Cg0KCtest123", message: "hello" },
      makeSendDeps({ postUpstream: vi.fn(async () => ({ status: 403, body: "{}" })) }),
    );
    expect(forbidden.status).toBe(403);
    expect(forbidden.errorCode).toBe("upstreamForbidden");

    const breaker = new CircuitBreaker({ failureThreshold: 1, cooldownMs: 5_000 });
    breaker.recordFailure();
    const blocked = await handleYouTubeChatSend(
      { liveChatId: "Cg0KCtest123", message: "hello" },
      makeSendDeps({ breaker }),
    );
    expect(blocked.status).toBe(503);
    expect(blocked.errorCode).toBe("circuitOpen");

    const timedOut = await handleYouTubeChatSend(
      { liveChatId: "Cg0KCtest123", message: "hello" },
      makeSendDeps({
        upstreamTimeoutMs: 5,
        postUpstream: (_u, _t, _b, signal) =>
          new Promise((_res, rej) => {
            signal.addEventListener("abort", () => rej(new Error("aborted")));
          }),
      }),
    );
    expect(timedOut.status).toBe(504);
    expect(timedOut.errorCode).toBe("timeout");
  });
});
