"use client";

import { getSupabaseBrowserClient } from "./supabase/client";
import { YOUTUBE_SCOPE } from "./constants";

/**
 * Starts Google OAuth through Supabase with the YouTube scope (youtube.force-ssl).
 * A full-page redirect follows; /auth/callback exchanges the code and stores
 * the provider token in an HttpOnly cookie for the server-side relay.
 */
export async function signInWithGoogle(): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const redirectTo = `${window.location.origin}/auth/callback`;

  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      scopes: YOUTUBE_SCOPE,
      queryParams: {
        access_type: "offline",
        prompt: "consent",
        include_granted_scopes: "true",
      },
    },
  });

  if (error) throw error;
}

/**
 * Ends the server-side session and clears auth + YouTube cookies. Falls back to
 * the browser client sign-out if the sign-out route can't be reached.
 */
export async function signOut(): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  let serverSignedOut = false;
  try {
    const res = await fetch("/auth/signout", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
    });
    serverSignedOut = res.ok;
  } catch {
    serverSignedOut = false;
  }

  try {
    if (serverSignedOut) {
      // Cookies are already cleared by the route; clear the client's in-memory session too.
      await supabase.auth.signOut({ scope: "local" });
    } else {
      await supabase.auth.signOut();
    }
  } catch {
    /* best effort — final navigation clears the page state */
  }
}
