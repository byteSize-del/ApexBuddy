/** One-click starter templates shown only on /dashboard/bot (kept separate from shared bot engine). */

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
