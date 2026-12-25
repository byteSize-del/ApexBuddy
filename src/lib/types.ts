export type TriggerSource = "youtube_chat" | "dashboard";
export type TriggerStatus = "played" | "cooldown" | "insufficient_points";

/** Result of attempting to fire a command from chat. */
export type TriggerOutcome = TriggerStatus | "disabled" | "not_found" | "points_error";

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  yt_channel_id: string | null;
  yt_channel_title: string | null;
  yt_channel_avatar: string | null;
  yt_subscriber_count: number | null;
  overlay_key: string;
  global_volume: number; // 0–100
  global_cooldown_sec: number;
  /** Seconds each viewer must wait between redeeming any two chat sounds (migration 0003_cooldowns.sql). */
  viewer_cooldown_sec: number;
  /* Viewer loyalty points (migration 0002_points.sql) */
  points_per_message: number;
  points_chat_cooldown_sec: number;
  points_starting_balance: number;
  overlay_leaderboard_enabled: boolean;
  overlay_leaderboard_size: number;
  created_at: string;
}

export interface Command {
  id: string;
  user_id: string;
  trigger: string;
  label: string;
  audio_url: string;
  volume: number; // 0–100
  /** Seconds everyone must wait before this sound can be redeemed from chat again. */
  cooldown_sec: number;
  /** Seconds one viewer must wait before redeeming this same sound again (migration 0003_cooldowns.sql). */
  user_cooldown_sec: number;
  /** Loyalty points a chat viewer pays per play (0 = free). Manual pad clicks are always free. */
  point_cost: number;
  enabled: boolean;
  play_count: number;
  category: string;
  created_at: string;
}

export type CommandDraft = Pick<
  Command,
  | "trigger"
  | "label"
  | "audio_url"
  | "volume"
  | "cooldown_sec"
  | "user_cooldown_sec"
  | "point_cost"
  | "enabled"
  | "category"
>;

export interface ViewerPoints {
  user_id: string;
  viewer_key: string;
  display_name: string;
  points: number;
  total_earned: number;
  total_spent: number;
  last_earned_at: string | null;
  first_seen_at: string;
  last_seen_at: string;
}

export interface LeaderboardEntry {
  rank: number;
  display_name: string;
  points: number;
}

/** Whole-table totals returned by the viewer_points_stats() RPC (migration 0004). */
export interface ViewerPointsStats {
  viewer_count: number;
  with_points_count: number;
  total_points: number;
  total_earned: number;
  total_spent: number;
}

export interface OverlayLeaderboard {
  enabled: boolean;
  size: number;
  entries: LeaderboardEntry[];
}

/* ── Points RPC responses ────────────────────────────────────────────────── */

export interface ChatAwardResult {
  viewer_key: string;
  display_name: string;
  points: number;
  awarded: number;
  chat_points: number;
  starting_bonus: number;
  created: boolean;
}

export interface SpendPointsResult {
  ok: boolean;
  reason?: "insufficient" | "not_found";
  points: number;
  cost: number;
  spent?: number;
  missing?: number;
}

export interface AdjustPointsResult {
  viewer_key: string;
  display_name: string;
  points: number;
  applied: number;
  delta: number;
}

export interface PointsSettingsPatch {
  points_per_message?: number;
  points_chat_cooldown_sec?: number;
  points_starting_balance?: number;
  overlay_leaderboard_enabled?: boolean;
  overlay_leaderboard_size?: number;
}

export interface AdjustPointsInput {
  viewerKey: string;
  displayName: string;
  delta: number;
}

export interface TriggerLog {
  id: string;
  user_id: string;
  command_trigger: string;
  triggered_by: string;
  source: TriggerSource;
  status: TriggerStatus;
  created_at: string;
}

export interface FeedItem {
  id: string;
  trigger: string;
  label: string;
  viewer: string;
  source: TriggerSource;
  status: TriggerStatus;
  /** Optional extra context shown in the live feed (for example "viewer cooldown 8s"). */
  detail?: string;
  createdAt: number;
}

export interface OverlayCommand {
  id: string;
  trigger: string;
  label: string;
  audio_url: string;
  volume: number;
  enabled: boolean;
  category: string;
}

export interface OverlayConfig {
  overlay_key: string;
  global_volume: number;
  commands: OverlayCommand[];
}

/* ── Realtime Broadcast payloads (channel: apexbuddy:<overlay_key>) ───────── */

export interface PlaySoundPayload {
  eventId: string;
  commandId: string;
  trigger: string;
  label: string;
  audioUrl: string;
  /** Command volume 0–100 */
  volume: number;
  /** Effective master volume 0–100 (0 when the dashboard is muted) */
  globalVolume: number;
  viewer: string;
  source: TriggerSource;
  ts: number;
}

export interface StopAllPayload {
  ts: number;
}

export interface TestSoundPayload {
  ts: number;
  /** Chime level 0–100 (0 when the dashboard is muted). */
  volume: number;
}

/** Sent to the overlay when a chat viewer can't afford a paid command. */
export interface PointsDeniedPayload {
  eventId: string;
  trigger: string;
  label: string;
  viewer: string;
  /** Points the command costs. */
  cost: number;
  /** The viewer's current balance. */
  balance: number;
  ts: number;
}

/** Tells the overlay to refetch the sanitized leaderboard (debounced by the dashboard). */
export interface PointsUpdatedPayload {
  ts: number;
}

/* ── YouTube ──────────────────────────────────────────────────────────────── */

/** Client-visible YouTube session metadata. The provider token stays in an HttpOnly cookie. */
export interface YouTubeSession {
  savedAt: number;
}

export interface LinkedChannel {
  id: string;
  title: string;
  avatar: string;
  subscriberCount: number | null;
}

export interface ActiveBroadcast {
  videoId: string;
  title: string;
  liveChatId: string;
}

export interface LiveChatMessage {
  id: string;
  authorName: string;
  authorChannelId: string | null;
  message: string;
}

export interface LiveChatPage {
  messages: LiveChatMessage[];
  nextPageToken?: string;
  pollingIntervalMillis: number;
  offlineAt?: string;
}

export type BroadcastStatus = "connecting" | "live" | "offline";

export type ListenerStatus = "idle" | "searching" | "connecting" | "live" | "error" | "auth";
