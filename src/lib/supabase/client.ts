"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseCookieOptions } from "./cookie-options";
import { createTimeoutFetch } from "./fetch-timeout";
import { getSupabaseEnv, SUPABASE_ENV_ERROR } from "./env";

let browserClient: SupabaseClient | null = null;

/**
 * Browser Supabase client (anon key only). @supabase/ssr stores the auth session in
 * cookies so Next.js middleware and the OAuth callback route handler can read it.
 */
export function getSupabaseBrowserClient(): SupabaseClient {
  if (browserClient) return browserClient;
  const env = getSupabaseEnv();
  if (!env) throw new Error(SUPABASE_ENV_ERROR);
  const secure = typeof window !== "undefined" && window.location.protocol === "https:";
  browserClient = createBrowserClient(env.url, env.anonKey, {
    cookieOptions: supabaseCookieOptions(secure),
    // Keep browser-side queries bounded so a hung request cannot stall the UI forever.
    global: { fetch: createTimeoutFetch() },
  });
  return browserClient;
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseEnv() !== null;
}
