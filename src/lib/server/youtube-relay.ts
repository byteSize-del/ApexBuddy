import { CircuitBreaker } from "./circuit-breaker";

export const YT_API_BASE = "https://www.googleapis.com/youtube/v3";
export const UPSTREAM_TIMEOUT_MS = 20_000;
export const RELAY_RATE_LIMIT = { bucket: "youtube_relay", limit: 240, windowSec: 60 } as const;
export const CHAT_SEND_RATE_LIMIT = { bucket: "youtube_chat_send", limit: 20, windowSec: 60 } as const;
const LIVE_CHAT_ID_RE = /^[A-Za-z0-9_=-]{6,256}$/;
const MAX_CHAT_MESSAGE_LENGTH = 200;

/**
 * Exact YouTube Data API read-only routes the relay will forward to.
 * Note: liveChatMessages.list lives at `liveChat/messages` (two path segments).
 */
export const ALLOWED_YOUTUBE_ENDPOINTS = new Set([
  "channels",
  "liveBroadcasts",
  "playlistItems",
  "videos",
  "liveChat/messages",
]);

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSec?: number;
}

export function parseRateLimitDecision(raw: unknown): RateLimitDecision {
  if (!raw || typeof raw !== "object") return { allowed: true };
  const value = raw as { allowed?: unknown; retry_after_sec?: unknown };
  if (value.allowed !== false) return { allowed: true };
  const retry = Math.ceil(Number(value.retry_after_sec));
  return {
    allowed: false,
    retryAfterSec: Number.isFinite(retry) && retry > 0 ? Math.min(retry, 3600) : 60,
  };
}

export interface UpstreamResponse {
  status: number;
  body: string;
  contentType?: string | null;
  retryAfter?: string | null;
}

export interface YouTubeRelayDeps {
  authenticate: () => Promise<{ userId: string } | null>;
  /** Must resolve fail-open (allowed) if the rate-limit store is unavailable. */
  checkRateLimit: (userId: string) => Promise<RateLimitDecision>;
  getAccessToken: () => string | null;
  fetchUpstream: (url: string, accessToken: string, signal: AbortSignal) => Promise<UpstreamResponse>;
  breaker: CircuitBreaker;
  upstreamTimeoutMs?: number;
}

export interface YouTubeRelayResult {
  status: number;
  body: string;
  headers: Record<string, string>;
  /** True when the token cookie must be cleared on the outgoing response. */
  clearYouTubeSession: boolean;
  /** Machine-readable failure reason for logs (never contains user data). */
  errorCode: string | null;
}

function json(body: unknown): string {
  return JSON.stringify(body);
}

function errorBody(message: string, reason: string): string {
  return json({ error: { message, errors: [{ reason }] } });
}

function baseHeaders(extra?: Record<string, string>): Record<string, string> {
  return { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra };
}

/**
 * Core of /api/youtube/[...path]. Kept free of Next.js / Supabase imports so the
 * auth, rate-limit, token-expiry, circuit-breaker and upstream forwarding paths
 * can be unit-tested with fakes.
 */
export async function handleYouTubeRelay(
  input: { segments: string[]; searchParams: URLSearchParams },
  deps: YouTubeRelayDeps,
): Promise<YouTubeRelayResult> {
  const endpoint = input.segments.join("/");
  if (input.segments.length === 0 || !ALLOWED_YOUTUBE_ENDPOINTS.has(endpoint)) {
    return {
      status: 404,
      body: errorBody("Unknown YouTube API endpoint.", "notFound"),
      headers: baseHeaders(),
      clearYouTubeSession: false,
      errorCode: "invalidEndpoint",
    };
  }

  let user: { userId: string } | null = null;
  try {
    user = await deps.authenticate();
  } catch {
    user = null;
  }
  if (!user) {
    return {
      status: 401,
      body: errorBody("Sign in to use the YouTube relay.", "authError"),
      headers: baseHeaders(),
      clearYouTubeSession: false,
      errorCode: "unauthenticated",
    };
  }

  let rateLimit: RateLimitDecision = { allowed: true };
  try {
    rateLimit = await deps.checkRateLimit(user.userId);
  } catch {
    rateLimit = { allowed: true };
  }
  if (!rateLimit.allowed) {
    const retryAfter = String(Math.max(1, Math.min(rateLimit.retryAfterSec ?? 60, 3600)));
    return {
      status: 429,
      body: errorBody(`Too many YouTube requests. Try again in ${retryAfter}s.`, "rateLimitExceeded"),
      headers: baseHeaders({ "Retry-After": retryAfter }),
      clearYouTubeSession: false,
      errorCode: "rateLimitExceeded",
    };
  }

  const accessToken = deps.getAccessToken();
  if (!accessToken) {
    return {
      status: 401,
      body: errorBody("YouTube is not connected. Reconnect YouTube to continue.", "authError"),
      headers: baseHeaders(),
      clearYouTubeSession: true,
      errorCode: "tokenMissing",
    };
  }

  const permit = deps.breaker.canRequest();
  if (!permit.allowed) {
    const retryAfter = String(Math.max(1, permit.retryAfterSec));
    return {
      status: 503,
      body: errorBody(
        "YouTube relay is temporarily paused after repeated upstream failures. Retrying shortly…",
        "circuitOpen",
      ),
      headers: baseHeaders({ "Retry-After": retryAfter }),
      clearYouTubeSession: false,
      errorCode: "circuitOpen",
    };
  }

  const upstream = new URL(`${YT_API_BASE}/${endpoint}`);
  input.searchParams.forEach((value, key) => upstream.searchParams.append(key, value));

  const controller = new AbortController();
  const timeoutMs = deps.upstreamTimeoutMs ?? UPSTREAM_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await deps.fetchUpstream(upstream.toString(), accessToken, controller.signal);

    // Auth failures are not upstream outages; only 5xx responses trip the breaker.
    if (response.status >= 500) deps.breaker.recordFailure();
    else deps.breaker.recordSuccess();

    const headers: Record<string, string> = {
      "Content-Type": response.contentType || "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    };
    if (response.status === 429 && response.retryAfter) headers["Retry-After"] = response.retryAfter;

    return {
      status: response.status,
      body: response.body,
      headers,
      clearYouTubeSession: response.status === 401,
      errorCode:
        response.status >= 500
          ? "upstreamServerError"
          : response.status === 401
            ? "upstreamUnauthorized"
            : response.status >= 400
              ? "upstreamClientError"
              : null,
    };
  } catch {
    deps.breaker.recordFailure();
    const timedOut = controller.signal.aborted;
    return {
      status: timedOut ? 504 : 502,
      body: errorBody(
        timedOut
          ? "YouTube didn’t respond to the app server within 20 seconds. Retrying automatically…"
          : "The app server couldn’t reach YouTube (googleapis.com). Retrying automatically…",
        timedOut ? "timeout" : "networkError",
      ),
      headers: baseHeaders(),
      clearYouTubeSession: false,
      errorCode: timedOut ? "timeout" : "networkError",
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Shared relay breaker (globalThis survives Next.js dev hot reloads). */
const globalBreaker = globalThis as unknown as { __apexYouTubeBreaker?: CircuitBreaker };
export const youtubeRelayBreaker: CircuitBreaker =
  globalBreaker.__apexYouTubeBreaker ??
  (globalBreaker.__apexYouTubeBreaker = new CircuitBreaker({ failureThreshold: 5, cooldownMs: 30_000 }));

export interface YouTubeChatSendDeps {
  authenticate: () => Promise<{ userId: string } | null>;
  checkRateLimit: (userId: string) => Promise<RateLimitDecision>;
  getAccessToken: () => string | null;
  postUpstream: (url: string, accessToken: string, body: string, signal: AbortSignal) => Promise<UpstreamResponse>;
  breaker: CircuitBreaker;
  upstreamTimeoutMs?: number;
}

/**
 * Pure core for POST /api/youtube/chat/send (`liveChatMessages.insert`).
 * Posts a plain-text message (1–200 chars) to YouTube Live Chat using the
 * caller's HttpOnly OAuth token (never logs message contents or tokens).
 */
export async function handleYouTubeChatSend(
  input: { liveChatId: unknown; message: unknown },
  deps: YouTubeChatSendDeps,
): Promise<YouTubeRelayResult> {
  let user: { userId: string } | null = null;
  try {
    user = await deps.authenticate();
  } catch {
    user = null;
  }
  if (!user) {
    return {
      status: 401,
      body: errorBody("Sign in to send chat messages.", "authError"),
      headers: baseHeaders(),
      clearYouTubeSession: false,
      errorCode: "unauthenticated",
    };
  }

  const liveChatId = typeof input.liveChatId === "string" ? input.liveChatId.trim() : "";
  const message =
    typeof input.message === "string"
      ? input.message.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim()
      : "";
  if (!LIVE_CHAT_ID_RE.test(liveChatId)) {
    return {
      status: 400,
      body: errorBody("Invalid liveChatId.", "invalidParameter"),
      headers: baseHeaders(),
      clearYouTubeSession: false,
      errorCode: "invalidLiveChatId",
    };
  }
  if (!message || message.length > MAX_CHAT_MESSAGE_LENGTH) {
    return {
      status: 400,
      body: errorBody(`Message must be 1–${MAX_CHAT_MESSAGE_LENGTH} characters.`, "invalidParameter"),
      headers: baseHeaders(),
      clearYouTubeSession: false,
      errorCode: "invalidMessage",
    };
  }

  let rateLimit: RateLimitDecision = { allowed: true };
  try {
    rateLimit = await deps.checkRateLimit(user.userId);
  } catch {
    rateLimit = { allowed: true };
  }
  if (!rateLimit.allowed) {
    const retryAfter = String(Math.max(1, Math.min(rateLimit.retryAfterSec ?? 60, 3600)));
    return {
      status: 429,
      body: errorBody(`Chat send rate limit reached. Try again in ${retryAfter}s.`, "rateLimitExceeded"),
      headers: baseHeaders({ "Retry-After": retryAfter }),
      clearYouTubeSession: false,
      errorCode: "rateLimitExceeded",
    };
  }

  const accessToken = deps.getAccessToken();
  if (!accessToken) {
    return {
      status: 401,
      body: errorBody("YouTube is not connected. Reconnect YouTube to send chat messages.", "authError"),
      headers: baseHeaders(),
      clearYouTubeSession: true,
      errorCode: "tokenMissing",
    };
  }

  const permit = deps.breaker.canRequest();
  if (!permit.allowed) {
    const retryAfter = String(Math.max(1, permit.retryAfterSec));
    return {
      status: 503,
      body: errorBody("YouTube chat sending is temporarily paused after upstream errors.", "circuitOpen"),
      headers: baseHeaders({ "Retry-After": retryAfter }),
      clearYouTubeSession: false,
      errorCode: "circuitOpen",
    };
  }

  const upstreamUrl = `${YT_API_BASE}/liveChat/messages?part=snippet`;
  const payload = JSON.stringify({
    snippet: {
      liveChatId,
      type: "textMessageEvent",
      textMessageDetails: { messageText: message },
    },
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.upstreamTimeoutMs ?? UPSTREAM_TIMEOUT_MS);

  try {
    const response = await deps.postUpstream(upstreamUrl, accessToken, payload, controller.signal);
    if (response.status >= 500) deps.breaker.recordFailure();
    else deps.breaker.recordSuccess();

    const headers: Record<string, string> = {
      "Content-Type": response.contentType || "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    };
    if (response.status === 429 && response.retryAfter) headers["Retry-After"] = response.retryAfter;

    return {
      status: response.status,
      body: response.body,
      headers,
      clearYouTubeSession: response.status === 401,
      errorCode:
        response.status >= 500
          ? "upstreamServerError"
          : response.status === 401
            ? "upstreamUnauthorized"
            : response.status === 403
              ? "upstreamForbidden"
              : response.status >= 400
                ? "upstreamClientError"
                : null,
    };
  } catch {
    deps.breaker.recordFailure();
    const timedOut = controller.signal.aborted;
    return {
      status: timedOut ? 504 : 502,
      body: errorBody(
        timedOut
          ? "YouTube didn’t respond while sending the chat message."
          : "Couldn’t reach YouTube to send the chat message.",
        timedOut ? "timeout" : "networkError",
      ),
      headers: baseHeaders(),
      clearYouTubeSession: false,
      errorCode: timedOut ? "timeout" : "networkError",
    };
  } finally {
    clearTimeout(timer);
  }
}
