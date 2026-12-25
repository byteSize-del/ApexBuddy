import type { CookieOptions } from "@supabase/ssr";
import type { NextRequest, NextResponse } from "next/server";
import { YT_COOKIE, YT_COOKIE_AT, YT_COOKIE_MAX_AGE_SEC } from "@/lib/constants";
import { isHttpsRequestLike } from "@/lib/supabase/cookie-options";

/**
 * Server-only helpers for the read-only YouTube provider token cookie.
 * The token stays HttpOnly so page scripts (and any XSS) can never read it.
 */
export function youtubeCookieOptions(secure: boolean, maxAge: number): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge,
  };
}

export function isSecureRequestLike(request: Pick<NextRequest, "nextUrl" | "headers">): boolean {
  return isHttpsRequestLike({
    protocol: request.nextUrl.protocol,
    forwardedProto: request.headers.get("x-forwarded-proto"),
  });
}

export function setYouTubeSessionCookies(
  response: NextResponse,
  token: string,
  secure: boolean,
  now = Date.now(),
): void {
  const options = youtubeCookieOptions(secure, YT_COOKIE_MAX_AGE_SEC);
  response.cookies.set(YT_COOKIE, token, options);
  response.cookies.set(YT_COOKIE_AT, String(now), options);
}

export function clearYouTubeSessionCookies(response: NextResponse, secure: boolean): void {
  const options = youtubeCookieOptions(secure, 0);
  response.cookies.set(YT_COOKIE, "", options);
  response.cookies.set(YT_COOKIE_AT, "", options);
}

export function readYouTubeSession(request: NextRequest): { token: string; savedAt: number } | null {
  const token = request.cookies.get(YT_COOKIE)?.value;
  if (!token) return null;
  const rawSavedAt = Number(request.cookies.get(YT_COOKIE_AT)?.value);
  return {
    token,
    savedAt: Number.isFinite(rawSavedAt) && rawSavedAt > 0 ? rawSavedAt : Date.now(),
  };
}
