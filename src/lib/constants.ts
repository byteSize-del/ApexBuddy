export const APP_NAME = "ApexBuddy";

/**
 * YouTube scope covering channel info, livestream detection, live chat polling,
 * and posting automated replies/timers via the streamer's own account.
 * (Can be downgraded back to youtube.readonly if switched to a dedicated bot account.)
 */
export const YOUTUBE_SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";

export const SOUNDS_BUCKET = "sounds";
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB — matches the bucket policy in SQL
export const ACCEPTED_AUDIO_TYPES =
  ".mp3,.wav,.ogg,.m4a,.aac,.flac,audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/aac,audio/flac";

/**
 * YouTube provider token cookies set by /auth/callback.
 * Both are HttpOnly + Secure (on HTTPS) + SameSite=Lax and are only read by
 * server route handlers — page JavaScript never sees the token.
 */
export const YT_COOKIE = "ab_yt_token";
export const YT_COOKIE_AT = "ab_yt_at";

/** Treat the provider token as stale after 55 minutes (Google tokens live ~60 min). */
export const YT_SESSION_TTL_MS = 55 * 60 * 1000;
/** Cookie lifetime in seconds, matching YT_SESSION_TTL_MS. */
export const YT_COOKIE_MAX_AGE_SEC = YT_SESSION_TTL_MS / 1000;

export const MUTE_STORAGE_KEY = "apexbuddy:muted";
export const AUTO_LISTEN_STORAGE_KEY = "apexbuddy:auto-listen";

/** Remembers whether the desktop dashboard sidebar is hidden ("1") or visible ("0"). */
export const SIDEBAR_HIDDEN_COOKIE = "ab_sidebar_hidden";

export const DEFAULT_CATEGORIES = ["Hype", "Fails", "Memes", "Alerts", "Custom"] as const;

export const CATEGORY_META: Record<
  string,
  { dot: string; text: string; chipBg: string; chipBorder: string; glow: string }
> = {
  Hype: {
    dot: "bg-volt",
    text: "text-volt",
    chipBg: "bg-volt/10",
    chipBorder: "border-volt/30",
    glow: "shadow-[0_0_24px_-8px_rgba(255,176,0,0.55)]",
  },
  Fails: {
    dot: "bg-crimson",
    text: "text-crimson",
    chipBg: "bg-crimson/10",
    chipBorder: "border-crimson/30",
    glow: "shadow-[0_0_24px_-8px_rgba(255,77,94,0.55)]",
  },
  Memes: {
    dot: "bg-mint",
    text: "text-mint",
    chipBg: "bg-mint/10",
    chipBorder: "border-mint/30",
    glow: "shadow-[0_0_24px_-8px_rgba(0,229,160,0.55)]",
  },
  Alerts: {
    dot: "bg-ink",
    text: "text-ink",
    chipBg: "bg-ink/10",
    chipBorder: "border-ink/25",
    glow: "shadow-[0_0_24px_-8px_rgba(244,245,247,0.45)]",
  },
  Custom: {
    dot: "bg-muted",
    text: "text-muted",
    chipBg: "bg-muted/10",
    chipBorder: "border-muted/30",
    glow: "shadow-[0_0_24px_-8px_rgba(138,146,160,0.45)]",
  },
};

export function categoryMeta(category: string) {
  return CATEGORY_META[category] ?? CATEGORY_META.Custom;
}

/** Storage path inside the `sounds` bucket. RLS requires the first folder to equal auth.uid(). */
export function soundStoragePath(userId: string, fileName: string): string {
  const clean = fileName
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(-64);
  const unique = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `${userId}/${unique}-${clean || "sound.mp3"}`;
}
