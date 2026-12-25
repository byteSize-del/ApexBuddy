import type { ViewerPointsStats } from "./types";

/** Viewer loyalty points: defaults, limits and viewer-key helpers. */

export const POINTS_DEFAULTS = {
  points_per_message: 10,
  points_chat_cooldown_sec: 30,
  points_starting_balance: 100,
  overlay_leaderboard_enabled: false,
  overlay_leaderboard_size: 5,
} as const;

export const POINTS_LIMITS = {
  MAX_COST: 1_000_000,
  MAX_PER_MESSAGE: 1000,
  MAX_COOLDOWN_SEC: 3600,
  MAX_STARTING_BALANCE: 1_000_000,
  MAX_LEADERBOARD_SIZE: 20,
  MAX_ADJUST: 1_000_000,
  MAX_BALANCE: 1_000_000_000,
} as const;

/** Stable balance key for a chat message author (YouTube channel id, else display name). */
export function viewerKeyFor(authorChannelId: string | null | undefined, authorName: string): string {
  const channelId = (authorChannelId ?? "").trim().slice(0, 128);
  if (channelId) return `yt:${channelId}`;
  return viewerKeyForName(authorName);
}

/** Key used when the streamer grants points to a viewer by display name. */
export function viewerKeyForName(displayName: string): string {
  const normalized = displayName.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 80) || "viewer";
  return `name:${normalized}`;
}

const POINTS_FORMATTER = new Intl.NumberFormat("en-US");

export function formatPoints(value: number | null | undefined): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0";
  return POINTS_FORMATTER.format(Math.round(n));
}

/** Error codes PostgREST / Postgres use when an RPC or table from a newer migration is missing. */
const MISSING_FUNCTION_CODES = new Set(["PGRST202", "PGRST205", "42883", "42P01"]);

/** True when an error means the RPC/relation isn't deployed yet (safe to degrade gracefully). */
export function isMissingRpcError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const value = err as { code?: unknown; message?: unknown };
  if (typeof value.code === "string" && MISSING_FUNCTION_CODES.has(value.code)) return true;
  const message = typeof value.message === "string" ? value.message : "";
  return /could not find the function|function .+ does not exist|relation .+ does not exist|schema cache/i.test(
    message,
  );
}

function statCount(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

/** Validates the jsonb payload of viewer_points_stats(); returns null for malformed responses. */
export function parseViewerPointsStats(raw: unknown): ViewerPointsStats | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (!("viewer_count" in value) && !("total_points" in value)) return null;
  return {
    viewer_count: statCount(value.viewer_count),
    with_points_count: statCount(value.with_points_count),
    total_points: statCount(value.total_points),
    total_earned: statCount(value.total_earned),
    total_spent: statCount(value.total_spent),
  };
}

/**
 * Builds the PostgREST `or` filter for the Viewer Points search box. The term
 * must already have been passed through sanitizeSearch() (no `%`, `_`, commas,
 * parentheses, quotes or backslashes).
 */
export function viewerSearchOrFilter(term: string): string | null {
  const trimmed = term.trim();
  if (!trimmed) return null;
  return `display_name.ilike.%${trimmed}%,viewer_key.ilike.%${trimmed}%`;
}
