import type { YouTubeSession } from "./types";
import { YT_SESSION_TTL_MS } from "./constants";

/**
 * Client-side helpers for the read-only YouTube session. The provider token
 * itself lives in an HttpOnly cookie on the server; the dashboard only asks
 * the session endpoint whether one is connected and how old it is.
 */
export function isYouTubeSessionFresh(session: YouTubeSession | null): boolean {
  if (!session || !Number.isFinite(session.savedAt) || session.savedAt <= 0) return false;
  return Date.now() - session.savedAt < YT_SESSION_TTL_MS;
}

export async function fetchYouTubeSession(signal?: AbortSignal): Promise<YouTubeSession | null> {
  if (typeof fetch !== "function") return null;
  try {
    const res = await fetch("/api/youtube/session", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as { connected?: boolean; savedAt?: number } | null;
    if (!body?.connected || typeof body.savedAt !== "number" || !Number.isFinite(body.savedAt)) return null;
    return { savedAt: body.savedAt };
  } catch {
    return null;
  }
}

export async function clearYouTubeSession(): Promise<void> {
  if (typeof fetch !== "function") return;
  try {
    await fetch("/api/youtube/session", {
      method: "DELETE",
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    /* best effort — the callback / sign-out route clears it too */
  }
}
