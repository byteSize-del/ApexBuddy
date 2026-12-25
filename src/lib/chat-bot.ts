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

export const REDEEM_TEMPLATE_PRESETS = [
  {
    name: "Standard (with balance)",
    template: "{user} redeemed {trigger} for {points} pts ({balance} left)",
  },
  {
    name: "Compact",
    template: "{user} → {trigger} (-{points} pts)",
  },
  {
    name: "Hype sound",
    template: "🔊 {user} dropped {trigger} ({label})!",
  },
  {
    name: "Free trigger",
    template: "{user} triggered {trigger}!",
  },
] as const;

export const TEXT_COMMAND_PRESETS = [
  {
    trigger: "!discord",
    response: "Join our Discord: https://discord.gg/your-invite",
    cooldown_sec: 15,
    user_cooldown_sec: 30,
  },
  {
    trigger: "!socials",
    response: "Follow everywhere: @yourhandle (YouTube · Instagram · X)",
    cooldown_sec: 15,
    user_cooldown_sec: 30,
  },
  {
    trigger: "!specs",
    response: "PC Specs: edit your CPU, GPU, RAM & mic here.",
    cooldown_sec: 20,
    user_cooldown_sec: 60,
  },
  {
    trigger: "!schedule",
    response: "Live schedule: Tue / Thu / Sat at 8 PM — turn on notifications!",
    cooldown_sec: 20,
    user_cooldown_sec: 60,
  },
  {
    trigger: "!points",
    response: "{user} has {points} pts! Spend them on soundboard pads.",
    cooldown_sec: 3,
    user_cooldown_sec: 15,
  },
  {
    trigger: "!rules",
    response: "Be respectful, no spam, no spoilers — enjoy the stream!",
    cooldown_sec: 20,
    user_cooldown_sec: 60,
  },
  {
    trigger: "!lurk",
    response: "Thanks for lurking, {user}! Enjoy the stream.",
    cooldown_sec: 5,
    user_cooldown_sec: 60,
  },
  {
    trigger: "!commands",
    response: "Try !discord, !socials, !points, or soundboard triggers!",
    cooldown_sec: 10,
    user_cooldown_sec: 30,
  },
] as const;

export const TIMER_PRESETS = [
  {
    name: "Discord reminder",
    message: "Hanging out? Join our Discord: https://discord.gg/your-invite",
    interval_minutes: 10,
    min_chat_messages: 5,
    trigger_mode: "and" as const,
  },
  {
    name: "Like & Subscribe",
    message: "Enjoying the stream? Hit Like & Subscribe — it helps a ton!",
    interval_minutes: 15,
    min_chat_messages: 8,
    trigger_mode: "and" as const,
  },
  {
    name: "Points & sounds promo",
    message: "Chat to earn loyalty points and trigger sounds with !commands!",
    interval_minutes: 10,
    min_chat_messages: 6,
    trigger_mode: "and" as const,
  },
  {
    name: "Socials drop",
    message: "Follow for updates & clips: @yourhandle",
    interval_minutes: 20,
    min_chat_messages: 10,
    trigger_mode: "and" as const,
  },
] as const;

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
