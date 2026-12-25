/** Realtime Broadcast helpers. Private channels are keyed by the secret overlay_key UUID. */

export const OVERLAY_EVENTS = {
  PLAY_SOUND: "play_sound",
  STOP_ALL: "stop_all",
  TEST_SOUND: "test_sound",
  CONFIG_CHANGED: "config_changed",
  POINTS_DENIED: "points_denied",
  POINTS_UPDATED: "points_updated",
  BOT_MESSAGE: "bot_message",
} as const;

export function overlayChannelName(overlayKey: string): string {
  return `apexbuddy:${overlayKey.trim().toLowerCase()}`;
}

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidOverlayKey(value: string | null | undefined): value is string {
  return Boolean(value && UUID_PATTERN.test(value.trim()));
}
