/**
 * Helpers for YouTube channel avatars.
 *
 * The Data API can return thumbnail URLs as protocol-relative (`//yt3…`) or
 * plain `http://` URLs, and older channels still resolve to `yt3.ggpht.com`.
 * Normalizing them here keeps the stored/displayed URL valid for our HTTPS
 * pages and the CSP image allowlist.
 */
export function normalizeAvatarUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const candidate = trimmed.startsWith("//") ? `https:${trimmed}` : trimmed;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.protocol === "http:") url.protocol = "https:";
    return url.toString();
  } catch {
    return null;
  }
}

/** Reads the Google account avatar URL from Supabase user metadata as a display fallback. */
export function googleAvatarFromMetadata(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  const record = metadata as Record<string, unknown>;
  const candidate = record.avatar_url ?? record.picture;
  return typeof candidate === "string" ? normalizeAvatarUrl(candidate) : null;
}

/**
 * Picks the channel avatar when present; otherwise falls back to the signed-in
 * Google account's avatar from Supabase user metadata (often the same image).
 */
export function resolveAvatarSrc(
  channelAvatar: string | null | undefined,
  userMetadata?: unknown,
): string | null {
  return normalizeAvatarUrl(channelAvatar) ?? googleAvatarFromMetadata(userMetadata);
}

/** Up to two uppercase initials for fallback avatars, with an "AB" fallback. */
export function initialsOf(value: string | null | undefined): string {
  const words = (value ?? "")
    .replace(/[^a-zA-Z0-9 ]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "AB";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}
