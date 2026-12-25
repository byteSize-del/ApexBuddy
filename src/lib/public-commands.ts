/** Public streamer command-library URL helpers (used by /commands/[channel] and !commands). */

export const DEFAULT_PUBLIC_ORIGIN = "https://apexbuddy.vercel.app";

export interface PublicSoundCommand {
  trigger: string;
  label: string;
  category: string;
  point_cost: number;
  cooldown_sec: number;
  user_cooldown_sec: number;
}

export interface PublicTextCommand {
  trigger: string;
  response: string;
  cooldown_sec: number;
  user_cooldown_sec: number;
}

export interface PublicCommandsPayload {
  channel: {
    slug: string;
    title: string;
    avatar: string | null;
    subscriber_count: number | null;
  };
  sound_commands: PublicSoundCommand[];
  text_commands: PublicTextCommand[];
}

/** Matches public.slugify_channel() in supabase/migrations/0006_public_commands.sql. */
export function slugifyChannelName(raw: string | null | undefined): string {
  return (raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
}

/** Picks the cleanest URL slug for a streamer's profile. */
export function resolveChannelSlug(profile: {
  public_slug?: string | null;
  yt_channel_title?: string | null;
  yt_channel_id?: string | null;
}): string | null {
  const explicit = slugifyChannelName(profile.public_slug);
  if (explicit.length >= 2) return explicit;
  const fromTitle = slugifyChannelName(profile.yt_channel_title);
  if (fromTitle.length >= 2) return fromTitle;
  const fromId = slugifyChannelName(profile.yt_channel_id);
  return fromId.length >= 2 ? fromId : null;
}

/** Builds the public commands library URL for a channel slug. */
export function buildPublicCommandsUrl(slug: string, origin = DEFAULT_PUBLIC_ORIGIN): string {
  const safeSlug = encodeURIComponent(slugifyChannelName(slug) || slug.trim().toLowerCase());
  const base = origin.trim().replace(/\/+$/, "") || DEFAULT_PUBLIC_ORIGIN;
  return `${base}/commands/${safeSlug}`;
}
