export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Turns anything a streamer might type ("scream", "!Scream", " !scream ") into a
 * canonical trigger: lowercase, single leading "!", only [a-z0-9_], max 24 chars.
 */
export function normalizeTrigger(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/^!+/, "")
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 23);
  return cleaned ? `!${cleaned}` : "";
}

export const TRIGGER_PATTERN = /^![a-z0-9_]{1,23}$/;

export function isValidTrigger(trigger: string): boolean {
  return TRIGGER_PATTERN.test(trigger);
}

/** Reads the command trigger out of a chat message ("!Scream now" → "!scream"). */
export function parseChatTrigger(message: string): string | null {
  const first = message.trim().normalize("NFKC").split(/\s+/)[0]?.toLowerCase() ?? "";
  return /^![a-z0-9_]{1,23}$/.test(first) ? first : null;
}

export function normalizeCategory(raw: string): string {
  const trimmed = raw.trim().slice(0, 32);
  if (!trimmed) return "Custom";
  const known = ["Hype", "Fails", "Memes", "Alerts", "Custom"].find(
    (c) => c.toLowerCase() === trimmed.toLowerCase(),
  );
  return known ?? trimmed;
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function isAudioLikeUrl(value: string): boolean {
  if (!isHttpUrl(value)) return false;
  try {
    const url = new URL(value);
    return /\.(mp3|wav|ogg|m4a|aac|flac|opus|webm)(\?.*)?$/i.test(url.pathname);
  } catch {
    return false;
  }
}

let compactNumberFormatter: Intl.NumberFormat | null = null;

function getCompactNumberFormatter(): Intl.NumberFormat {
  if (!compactNumberFormatter) {
    compactNumberFormatter = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
  }
  return compactNumberFormatter;
}

export function formatCompactNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  try {
    return getCompactNumberFormatter().format(value);
  } catch {
    return String(value);
  }
}

export function formatTimeAgo(ts: number, now: number = Date.now()): string {
  const diff = Math.max(0, now - ts);
  const sec = Math.floor(diff / 1000);
  if (sec < 5) return "now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  return `${days}d ago`;
}

const CLOCK_FORMAT_OPTIONS: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
};
let clockFormatter: Intl.DateTimeFormat | null = null;

export function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  try {
    if (!clockFormatter) clockFormatter = new Intl.DateTimeFormat(undefined, CLOCK_FORMAT_OPTIONS);
    return clockFormatter.format(d);
  } catch {
    return d.toLocaleString(undefined, CLOCK_FORMAT_OPTIONS);
  }
}

export function formatCountdown(ms: number): string {
  const sec = Math.max(0, ms) / 1000;
  return sec >= 10 ? `${Math.ceil(sec)}s` : `${sec.toFixed(1)}s`;
}

export function uid(prefix = ""): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return prefix ? `${prefix}_${random}` : random;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Copies text to the clipboard with a fallback for non-secure contexts. */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* fall through to legacy path */
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}
