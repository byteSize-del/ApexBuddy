import { describe, expect, it } from "vitest";
import {
  BOT_DEFAULTS,
  BOT_LIMITS,
  composeBotMessage,
  isTimerDue,
  renderBotTemplate,
} from "@/lib/chat-bot";
import {
  REDEEM_TEMPLATE_PRESETS,
  TEXT_COMMAND_PRESETS,
  TIMER_PRESETS,
} from "@/lib/chat-bot-presets";

describe("renderBotTemplate", () => {
  it("replaces known placeholders case-insensitively and leaves unknown ones intact", () => {
    expect(
      renderBotTemplate("{USER} redeemed {trigger} for {points} pts ({unknown})", {
        user: "NightOwl",
        trigger: "!airhorn",
        points: 50,
      }),
    ).toBe("NightOwl redeemed !airhorn for 50 pts ({unknown})");
  });

  it("strips control characters and collapses whitespace", () => {
    expect(
      renderBotTemplate("Hi {user}\n\t!  {points}", {
        user: "A\u0007B",
        points: 0,
      }),
    ).toBe("Hi A B ! 0");
  });

  it("blanks null/undefined supplied keys cleanly", () => {
    expect(renderBotTemplate("{user} ({balance})", { user: "Sam", balance: null })).toBe("Sam ()");
  });
});

describe("composeBotMessage", () => {
  it("prepends prefix when present and respects 200-char limit", () => {
    expect(composeBotMessage("[ApexBuddy]", "Hello chat")).toBe("[ApexBuddy] Hello chat");
    expect(composeBotMessage("", "Hello chat")).toBe("Hello chat");
    expect(composeBotMessage("[ApexBuddy]", "   ")).toBe("");

    const long = composeBotMessage("P".repeat(40), "x".repeat(250));
    expect(long.length).toBeLessThanOrEqual(BOT_LIMITS.MAX_MESSAGE);
    expect(long.startsWith(`${"P".repeat(BOT_LIMITS.MAX_PREFIX)} `)).toBe(true);
  });
});

describe("isTimerDue", () => {
  const baseState = { lastSentAt: 0, chatCountAtSend: 0 };

  it("never fires when disabled", () => {
    expect(
      isTimerDue(
        { enabled: false, interval_minutes: 1, min_chat_messages: 0, trigger_mode: "or" },
        baseState,
        120_000,
        100,
      ),
    ).toBe(false);
  });

  it("requires both elapsed time and chat count in AND mode", () => {
    const timer = { enabled: true, interval_minutes: 5, min_chat_messages: 10, trigger_mode: "and" as const };
    expect(isTimerDue(timer, baseState, 5 * 60_000, 9)).toBe(false);
    expect(isTimerDue(timer, baseState, 4 * 60_000, 20)).toBe(false);
    expect(isTimerDue(timer, baseState, 5 * 60_000, 10)).toBe(true);
  });

  it("fires on either elapsed time or chat count in OR mode", () => {
    const timer = { enabled: true, interval_minutes: 10, min_chat_messages: 10, trigger_mode: "or" as const };
    expect(isTimerDue(timer, baseState, 1_000, 10)).toBe(true);
    expect(isTimerDue(timer, baseState, 10 * 60_000, 0)).toBe(true);
    expect(isTimerDue(timer, baseState, 5 * 60_000, 9)).toBe(false);
  });

  it("treats min_chat_messages = 0 as time-only in both modes", () => {
    const orTimer = { enabled: true, interval_minutes: 5, min_chat_messages: 0, trigger_mode: "or" as const };
    const andTimer = { enabled: true, interval_minutes: 5, min_chat_messages: 0, trigger_mode: "and" as const };
    expect(isTimerDue(orTimer, baseState, 1_000, 50)).toBe(false);
    expect(isTimerDue(orTimer, baseState, 5 * 60_000, 0)).toBe(true);
    expect(isTimerDue(andTimer, baseState, 5 * 60_000, 0)).toBe(true);
  });
});

describe("bot defaults and starter presets", () => {
  it("keeps YouTube chat posting opt-in by default (overlay free)", () => {
    expect(BOT_DEFAULTS.bot_chat_enabled).toBe(false);
    expect(BOT_DEFAULTS.bot_redeem_announce_chat).toBe(false);
    expect(BOT_DEFAULTS.bot_redeem_announce_overlay).toBe(true);
  });

  it("ships valid starter templates within YouTube limits", () => {
    for (const preset of REDEEM_TEMPLATE_PRESETS) {
      expect(preset.template.length).toBeGreaterThan(0);
      expect(preset.template.length).toBeLessThanOrEqual(BOT_LIMITS.MAX_TEMPLATE);
    }
    for (const preset of TEXT_COMMAND_PRESETS) {
      expect(preset.trigger).toMatch(/^![a-z0-9_]{1,23}$/);
      expect(preset.response.length).toBeGreaterThan(0);
      expect(preset.response.length).toBeLessThanOrEqual(BOT_LIMITS.MAX_MESSAGE);
    }
    for (const preset of TIMER_PRESETS) {
      expect(preset.name.length).toBeLessThanOrEqual(BOT_LIMITS.MAX_TIMER_NAME);
      expect(preset.message.length).toBeLessThanOrEqual(BOT_LIMITS.MAX_MESSAGE);
      expect(preset.interval_minutes).toBeGreaterThanOrEqual(BOT_LIMITS.MIN_INTERVAL_MINUTES);
      expect(preset.interval_minutes).toBeLessThanOrEqual(BOT_LIMITS.MAX_INTERVAL_MINUTES);
    }
  });
});
