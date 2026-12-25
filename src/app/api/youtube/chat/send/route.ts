import { NextResponse, type NextRequest } from "next/server";
import { YT_COOKIE } from "@/lib/constants";
import { logRequest, logWarn, REQUEST_ID_HEADER, resolveRequestId } from "@/lib/server/logger";
import { clearYouTubeSessionCookies } from "@/lib/server/youtube-session";
import {
  CHAT_SEND_RATE_LIMIT,
  handleYouTubeChatSend,
  parseRateLimitDecision,
  youtubeRelayBreaker,
  type RateLimitDecision,
} from "@/lib/server/youtube-relay";
import {
  createRequestSupabaseClient,
  getAuthenticatedUser,
  isSecureRequest,
} from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Posts a plain-text message to YouTube Live Chat via `liveChatMessages.insert`
 * using the signed-in streamer's HttpOnly OAuth token (youtube.force-ssl).
 * Rate-limited to protect the shared YouTube Data API quota.
 */
export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const requestId = resolveRequestId(request);
  const supabaseContext = createRequestSupabaseClient(request);

  if (!supabaseContext) {
    logRequest({
      requestId,
      method: request.method,
      path: "/api/youtube/chat/send",
      status: 503,
      durationMs: Date.now() - startedAt,
      errorCode: "notConfigured",
    });
    return NextResponse.json(
      { error: { message: "YouTube chat relay is not configured on this deployment." } },
      { status: 503, headers: { "Cache-Control": "no-store", [REQUEST_ID_HEADER]: requestId } },
    );
  }

  // Authenticate before reading/parsing the request body so unauthenticated spam never buffers JSON.
  const { user: authedUser } = await getAuthenticatedUser(supabaseContext);
  if (!authedUser) {
    const response = NextResponse.json(
      { error: { message: "Sign in to send chat messages.", errors: [{ reason: "authError" }] } },
      { status: 401, headers: { "Cache-Control": "no-store", [REQUEST_ID_HEADER]: requestId } },
    );
    supabaseContext.applyCookies(response);
    logRequest({
      requestId,
      method: request.method,
      path: "/api/youtube/chat/send",
      status: 401,
      durationMs: Date.now() - startedAt,
      errorCode: "unauthenticated",
    });
    return response;
  }

  let parsedBody: { liveChatId?: unknown; message?: unknown } = {};
  try {
    const raw = (await request.json()) as unknown;
    if (raw && typeof raw === "object") {
      parsedBody = raw as { liveChatId?: unknown; message?: unknown };
    }
  } catch {
    /* handled as invalid request body below */
  }

  const result = await handleYouTubeChatSend(
    { liveChatId: parsedBody.liveChatId, message: parsedBody.message },
    {
      authenticate: async () => ({ userId: authedUser.id }),
      checkRateLimit: async (): Promise<RateLimitDecision> => {
        try {
          const { data, error } = await supabaseContext.supabase.rpc("check_rate_limit", {
            p_bucket: CHAT_SEND_RATE_LIMIT.bucket,
            p_limit: CHAT_SEND_RATE_LIMIT.limit,
            p_window_sec: CHAT_SEND_RATE_LIMIT.windowSec,
          });
          if (error) {
            logWarn("youtube.chat_send.rate_limit_unavailable", {
              requestId,
              reason: "rpc_error",
              errorCode: error.code ?? "unknown",
              failOpen: true,
            });
            return { allowed: true };
          }
          return parseRateLimitDecision(data);
        } catch (err) {
          logWarn("youtube.chat_send.rate_limit_unavailable", {
            requestId,
            reason: "exception",
            errorCode: err instanceof Error ? err.name : "unknown",
            failOpen: true,
          });
          return { allowed: true };
        }
      },
      getAccessToken: () => request.cookies.get(YT_COOKIE)?.value ?? null,
      postUpstream: async (url, accessToken, body, signal) => {
        const upstreamRes = await fetch(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body,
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
    path: "/api/youtube/chat/send",
    status: result.status,
    durationMs: Date.now() - startedAt,
    errorCode: result.errorCode,
  });
  return response;
}
