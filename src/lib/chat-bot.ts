import type { ChatTimer } from "./types";

/** Plain-text chat bot defaults, limits, starter templates, and pure helpers. */

export const BOT_DEFAULTS = {
  bot_chat_enabled: false,
  bot_prefix: "[ApexBuddy]",
  bot_redeem_template: "{user} redeemed {trigger} for {points} pts ({balance} left)",
  bot_redeem_announce_chat: false,
  bot_redeem_announce_overlay: true,
} as const;

export const BOT_LIMITS = {
  MAX_PREFIX: 24,
  MAX_TEMPLATE: 180,
  MAX_MESSAGE: 200,
  MAX_TIMER_NAME: 60,
  MIN_INTERVAL_MINUTES: 1,
  MAX_INTERVAL_MINUTES: 120,
  MAX_MIN_CHATS: 500,
  MAX_COOLDOWN_SEC: 3600,
} as const;

export const BOT_SEND_ENDPOINT = "/api/youtube/chat/send";

export type BotTemplateVars = Record<string, string | number | null | undefined>;

/**
 * Replaces `{key}` placeholders in a plain-text template and strips control chars.
 * Unknown placeholders stay blanked cleanly only if explicitly supplied; otherwise kept.
 */
export function renderBotTemplate(template: string, vars: BotTemplateVars): string {
  const replaced = template.replace(/\{([a-z_]+)\}/gi, (match, rawKey: string) => {
    const key = rawKey.toLowerCase();
    if (!(key in vars)) return match;
    const value = vars[key];
    return value === null || value === undefined ? "" : String(value);
  });
  return replaced.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
}

/** Prefixes and caps a bot message to YouTube Live Chat's 200-character limit. */
export function composeBotMessage(prefix: string | null | undefined, body: string): string {
  const cleanBody = body.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  if (!cleanBody) return "";
  const cleanPrefix = (prefix ?? "").replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, BOT_LIMITS.MAX_PREFIX);
  const full = cleanPrefix ? `${cleanPrefix} ${cleanBody}` : cleanBody;
  return full.slice(0, BOT_LIMITS.MAX_MESSAGE).trim();
}

/** Evaluates whether a chat timer should fire right now given elapsed time and chat count. */
export function isTimerDue(
  timer: Pick<ChatTimer, "enabled" | "interval_minutes" | "min_chat_messages" | "trigger_mode">,
  state: { lastSentAt: number; chatCountAtSend: number },
  now: number,
  chatCount: number,
): boolean {
  if (!timer.enabled) return false;
  const intervalMs = Math.max(1, timer.interval_minutes) * 60_000;
  const elapsedOk = now - state.lastSentAt >= intervalMs;
  const chatsSince = Math.max(0, chatCount - state.chatCountAtSend);
  const hasChatRule = timer.min_chat_messages > 0;
  const chatsOk = !hasChatRule || chatsSince >= timer.min_chat_messages;

  if (timer.trigger_mode === "or") {
    return elapsedOk || (hasChatRule && chatsOk);
  }
  return elapsedOk && chatsOk;
}

/**
 * Clean sender abstraction used by the dashboard bot engine.
 * Points to `/api/youtube/chat/send` (streamer's main account) today; swap this
 * single endpoint later when moving to a dedicated @ApexBuddyBot account.
 */
export async function sendBotChatMessage(
  liveChatId: string,
  message: string,
): Promise<{ ok: boolean; status: number; error?: string }> {
  const text = message.trim().slice(0, BOT_LIMITS.MAX_MESSAGE);
  if (!liveChatId || !text) return { ok: false, status: 400, error: "Empty chat ID or message." };
  try {
    const res = await fetch(BOT_SEND_ENDPOINT, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ liveChatId, message: text }),
    });
    if (res.ok) return { ok: true, status: res.status };
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return { ok: false, status: res.status, error: body?.error?.message ?? `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : "Network error" };
  }
}
