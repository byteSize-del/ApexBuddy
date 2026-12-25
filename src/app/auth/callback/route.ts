import { NextResponse, type NextRequest } from "next/server";
import { logError, REQUEST_ID_HEADER, resolveRequestId } from "@/lib/server/logger";
import {
  clearYouTubeSessionCookies,
  isSecureRequestLike,
  setYouTubeSessionCookies,
} from "@/lib/server/youtube-session";
import { createRequestSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Google OAuth redirect target.
 * 1. Exchanges the PKCE code for a Supabase session (sets auth cookies).
 * 2. Stores the Google `provider_token` in an HttpOnly, Secure (on HTTPS),
 *    SameSite=Lax cookie. Browser JavaScript never sees the token; all YouTube
 *    Data API reads go through /api/youtube/*, which reads this cookie.
 * 3. Redirects to /dashboard.
 *
 * OAuth codes, provider tokens and e-mail addresses are never logged.
 */
export async function GET(request: NextRequest) {
  const requestId = resolveRequestId(request);
  const { origin, searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const oauthError = searchParams.get("error");

  const failure = NextResponse.redirect(new URL("/?auth=failed", origin));
  failure.headers.set(REQUEST_ID_HEADER, requestId);

  if (oauthError || !code) {
    return failure;
  }

  const context = createRequestSupabaseClient(request);
  if (!context) return failure;

  let providerToken: string | undefined;
  try {
    const { data, error } = await context.supabase.auth.exchangeCodeForSession(code);
    if (error || !data.session) {
      logError("auth.callback.exchange_failed", {
        requestId,
        reason: "provider_error",
        errorCode: error?.code ?? error?.status ?? "no_session",
      });
      return failure;
    }
    providerToken = data.session.provider_token ?? undefined;
  } catch (err) {
    logError("auth.callback.exchange_failed", {
      requestId,
      reason: "exception",
      errorCode: err instanceof Error ? err.name : "unknown",
    });
    return failure;
  }

  const response = NextResponse.redirect(new URL("/dashboard", origin));
  response.headers.set("Cache-Control", "no-store");
  response.headers.set(REQUEST_ID_HEADER, requestId);
  context.applyCookies(response);

  const secure = isSecureRequestLike(request);
  if (providerToken) {
    setYouTubeSessionCookies(response, providerToken, secure);
  } else {
    // Google did not return a fresh provider token this round — don't keep a stale one.
    clearYouTubeSessionCookies(response, secure);
  }

  return response;
}
