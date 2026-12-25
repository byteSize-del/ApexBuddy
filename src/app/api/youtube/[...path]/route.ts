import { NextResponse, type NextRequest } from "next/server";
import { YT_COOKIE } from "@/lib/constants";
import { logRequest, logWarn, REQUEST_ID_HEADER, resolveRequestId } from "@/lib/server/logger";
import { clearYouTubeSessionCookies } from "@/lib/server/youtube-session";
import {
  ALLOWED_YOUTUBE_ENDPOINTS,
  handleYouTubeRelay,
  parseRateLimitDecision,
  RELAY_RATE_LIMIT,
  youtubeRelayBreaker,
  type RateLimitDecision,
  type YouTubeRelayResult,
} from "@/lib/server/youtube-relay";
import {
  createRequestSupabaseClient,
  getAuthenticatedUser,
  isSecureRequest,
} from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Sole transport for YouTube Data API reads.
 *
 * 1. Verifies the caller's Supabase session (the browser must be signed in).
 * 2. Applies a per-user rate limit in Postgres via check_rate_limit()
 *    (fail-open if migration 0004 has not been applied yet).
 * 3. Reads the HttpOnly provider-token cookie and forwards the GET to Google.
 * 4. Clears the token cookie on HTTP 401 so the dashboard can prompt reconnect.
 * 5. Wraps upstream calls in an in-process circuit breaker (503 + Retry-After).
 *
 * Every response carries x-request-id and emits one structured request log line
 * (method, normalized route, status, duration, error code — never tokens/query).
 */
export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const startedAt = Date.now();
  const requestId = resolveRequestId(request);
  const { path: segments } = await context.params;
  // Only allowlisted endpoint names reach logs; arbitrary probes collapse to `*`.
  const endpoint = segments.join("/");
  const logPath = ALLOWED_YOUTUBE_ENDPOINTS.has(endpoint) ? `/api/youtube/${endpoint}` : "/api/youtube/*";
  const supabaseContext = createRequestSupabaseClient(request);

  if (!supabaseContext) {
    logRequest({
      requestId,
      method: request.method,
      path: logPath,
      status: 503,
      durationMs: Date.now() - startedAt,
      errorCode: "notConfigured",
    });
    return NextResponse.json(
      { error: { message: "YouTube relay is not configured on this deployment.", errors: [{ reason: "notConfigured" }] } },
      { status: 503, headers: { "Cache-Control": "no-store", [REQUEST_ID_HEADER]: requestId } },
    );
  }

  const result: YouTubeRelayResult = await handleYouTubeRelay(
    { segments, searchParams: request.nextUrl.searchParams },
    {
      authenticate: async () => {
        const { user } = await getAuthenticatedUser(supabaseContext);
        return user ? { userId: user.id } : null;
      },
      checkRateLimit: async (): Promise<RateLimitDecision> => {
        try {
          const { data, error } = await supabaseContext.supabase.rpc("check_rate_limit", {
            p_bucket: RELAY_RATE_LIMIT.bucket,
            p_limit: RELAY_RATE_LIMIT.limit,
            p_window_sec: RELAY_RATE_LIMIT.windowSec,
          });
          if (error) {
            // Missing migration 0004 (PGRST202) or a transient DB hiccup: fail open so
            // chat listening keeps working, but leave a breadcrumb for operators.
            logWarn("youtube.relay.rate_limit_unavailable", {
              requestId,
              reason: "rpc_error",
              errorCode: error.code ?? "unknown",
              failOpen: true,
            });
            return { allowed: true };
          }
          return parseRateLimitDecision(data);
        } catch (err) {
          logWarn("youtube.relay.rate_limit_unavailable", {
            requestId,
            reason: "exception",
            errorCode: err instanceof Error ? err.name : "unknown",
            failOpen: true,
          });
          return { allowed: true };
        }
      },
      getAccessToken: () => request.cookies.get(YT_COOKIE)?.value ?? null,
      fetchUpstream: async (url, accessToken, signal) => {
        const upstreamRes = await fetch(url, {
          headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
          cache: "no-store",
          signal,
        });
        return {
          status: upstreamRes.status,
          body: await upstreamRes.text(),
          contentType: upstreamRes.headers.get("content-type"),
          retryAfter: upstreamRes.headers.get("retry-after"),
        };
      },
      breaker: youtubeRelayBreaker,
    },
  );

  const response = new NextResponse(result.body, {
    status: result.status,
    headers: { ...result.headers, [REQUEST_ID_HEADER]: requestId },
  });

  if (result.clearYouTubeSession) {
    clearYouTubeSessionCookies(response, isSecureRequest(request));
  }
  supabaseContext.applyCookies(response);

  logRequest({
    requestId,
    method: request.method,
    path: logPath,
    status: result.status,
    durationMs: Date.now() - startedAt,
    errorCode: result.errorCode,
  });
  return response;
}
