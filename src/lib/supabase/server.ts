import { createServerClient, type CookieOptions } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { NextRequest, NextResponse } from "next/server";
import { isHttpsRequestLike, supabaseCookieOptions } from "./cookie-options";
import { createTimeoutFetch } from "./fetch-timeout";
import { getSupabaseEnv } from "./env";

export interface PendingCookie {
  name: string;
  value: string;
  options: CookieOptions;
}

export interface RequestSupabaseContext {
  supabase: SupabaseClient;
  env: { url: string; anonKey: string };
  pendingCookies: PendingCookie[];
  pendingHeaders: Record<string, string>;
  /** Forwards any refreshed Supabase auth cookies/headers captured by setAll. */
  applyCookies: (response: NextResponse) => NextResponse;
}

export function isSecureRequest(request: NextRequest): boolean {
  return isHttpsRequestLike({
    protocol: request.nextUrl.protocol,
    forwardedProto: request.headers.get("x-forwarded-proto"),
  });
}

/**
 * Creates a request-scoped Supabase server client for Route Handlers and
 * Middleware. Auth cookie writes are buffered so they can be attached to
 * whichever response (JSON, relay, redirect) the handler ends up returning.
 */
export function createRequestSupabaseClient(request: NextRequest): RequestSupabaseContext | null {
  const env = getSupabaseEnv();
  if (!env) return null;

  const pendingCookies: PendingCookie[] = [];
  const pendingHeaders: Record<string, string> = {};

  const supabase = createServerClient(env.url, env.anonKey, {
    cookieOptions: supabaseCookieOptions(isSecureRequest(request)),
    // Bound every server-side auth/PostgREST call so a hung upstream cannot pin a function.
    global: { fetch: createTimeoutFetch() },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        cookiesToSet.forEach(({ name, value, options }) => pendingCookies.push({ name, value, options }));
        Object.assign(pendingHeaders, headers);
      },
    },
  });

  return {
    supabase,
    env,
    pendingCookies,
    pendingHeaders,
    applyCookies(response: NextResponse) {
      for (const [key, value] of Object.entries(pendingHeaders)) response.headers.set(key, value);
      for (const { name, value, options } of pendingCookies) response.cookies.set(name, value, options);
      return response;
    },
  };
}

export async function getAuthenticatedUser(
  context: RequestSupabaseContext,
): Promise<{ user: User | null; error: unknown }> {
  try {
    const {
      data: { user },
      error,
    } = await context.supabase.auth.getUser();
    return { user: user ?? null, error: error ?? null };
  } catch (error) {
    return { user: null, error };
  }
}

/**
 * Fast session verification for middleware via Supabase getClaims().
 * Validates asymmetric JWTs locally (cached JWKS) without a blocking Auth server
 * round trip, and automatically falls back to getUser() on legacy HS256 tokens.
 */
export async function hasVerifiedSession(context: RequestSupabaseContext): Promise<boolean> {
  try {
    const { data, error } = await context.supabase.auth.getClaims();
    return Boolean(!error && data?.claims);
  } catch {
    return false;
  }
}

const SUPABASE_AUTH_COOKIE_PATTERN = /^sb-.+-auth-token(?:\.\d+|-code-verifier)?$/;

/** Clears every Supabase auth cookie present on the request (sign-out safety net). */
export function clearSupabaseAuthCookies(
  request: NextRequest,
  response: NextResponse,
  secure: boolean,
): void {
  for (const { name } of request.cookies.getAll()) {
    if (!SUPABASE_AUTH_COOKIE_PATTERN.test(name)) continue;
    response.cookies.set(name, "", {
      path: "/",
      sameSite: "lax",
      secure,
      maxAge: 0,
    });
  }
}
