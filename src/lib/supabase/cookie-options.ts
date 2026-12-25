import type { CookieOptions } from "@supabase/ssr";

/**
 * Shared cookie flags for @supabase/ssr clients. `secure` is derived per
 * request / browser location so local HTTP development still works while
 * HTTPS deployments always get Secure cookies.
 */
export function supabaseCookieOptions(secure: boolean): CookieOptions {
  return {
    path: "/",
    sameSite: "lax",
    secure,
  };
}

/** True when a Next.js route request arrived over HTTPS (directly or via a proxy). */
export function isHttpsRequestLike(input: { protocol?: string; forwardedProto?: string | null }): boolean {
  const forwarded = input.forwardedProto?.split(",")[0]?.trim().toLowerCase();
  if (forwarded) return forwarded === "https";
  const protocol = input.protocol?.replace(/:$/, "").toLowerCase();
  return protocol === "https";
}
