/**
 * Dependency-free structured JSON logger for server code.
 *
 * Every line is a single JSON object with `ts`, `level`, `msg` and safe extra
 * fields. Secrets are stripped centrally (sensitive keys, e-mail addresses,
 * bearer/JWT tokens, token-bearing query params, Supabase auth cookies) so
 * callers can pass error messages without leaking credentials to Vercel logs.
 */

export const REQUEST_ID_HEADER = "x-request-id";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;
const REDACTED = "[redacted]";
const MAX_STRING_LENGTH = 2000;
const MAX_DEPTH = 6;
const MAX_ARRAY_ITEMS = 50;

const SENSITIVE_KEY_PATTERN =
  /(auth|cookie|token|secret|password|passwd|apikey|api[_-]?key|e[-_]?mail|session|credential|signature)/i;
const SENSITIVE_EXACT_KEY_PATTERN = /^(code|auth[_-]?code|authorization[_-]?code|code[_-]?verifier|otp|pin)$/i;

const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g;
const SUPABASE_COOKIE_PATTERN = /\bsb-[a-z0-9-]+-auth-token(?:\.\d+)?=[^;\s"]+/gi;
const QUERY_SECRET_PATTERN = /([?&](?:code|access_token|refresh_token|provider_token|id_token|token)=)[^&\s#]+/gi;
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

export type LogLevel = "info" | "warn" | "error";
export type LogFields = Record<string, unknown>;
export type LogSink = Record<LogLevel, (line: string) => void>;

export interface RequestLogEntry {
  requestId: string;
  method: string;
  /** Route path. Anything from `?` onwards is stripped before logging. */
  path: string;
  status: number;
  durationMs: number;
  errorCode?: string | null;
}

/** Removes the query string (which may carry OAuth codes/tokens) from a path. */
export function stripQuery(path: string): string {
  const index = path.indexOf("?");
  return index === -1 ? path : path.slice(0, index);
}

export function redactString(value: string): string {
  const redacted = value
    .replace(BEARER_PATTERN, `Bearer ${REDACTED}`)
    .replace(JWT_PATTERN, REDACTED)
    .replace(SUPABASE_COOKIE_PATTERN, `sb-auth-token=${REDACTED}`)
    .replace(QUERY_SECRET_PATTERN, `$1${REDACTED}`)
    .replace(EMAIL_PATTERN, "[redacted-email]");
  return redacted.length > MAX_STRING_LENGTH ? `${redacted.slice(0, MAX_STRING_LENGTH)}…` : redacted;
}

function redactValue(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value);
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value;
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "function" || typeof value === "symbol") return `[${typeof value}]`;

  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) {
    const out: Record<string, unknown> = { name: value.name, message: redactString(value.message) };
    if (value.stack) out.stack = redactString(value.stack);
    const code = (value as { code?: unknown }).code;
    if (typeof code === "string" || typeof code === "number") out.code = code;
    return out;
  }

  if (depth >= MAX_DEPTH) return "[truncated]";
  if (seen.has(value)) return "[circular]";
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const items = value.slice(0, MAX_ARRAY_ITEMS).map((item) => redactValue(item, depth + 1, seen));
      if (value.length > MAX_ARRAY_ITEMS) items.push(`[${value.length - MAX_ARRAY_ITEMS} more]`);
      return items;
    }
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key) || SENSITIVE_EXACT_KEY_PATTERN.test(key)) {
        out[key] = REDACTED;
      } else {
        out[key] = redactValue(item, depth + 1, seen);
      }
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

/** Returns a deep, redacted copy of log fields. */
export function sanitizeFields(fields: LogFields = {}): LogFields {
  const safe = redactValue(fields, 0, new WeakSet<object>());
  return safe && typeof safe === "object" && !Array.isArray(safe) ? (safe as LogFields) : {};
}

/** Formats one log line. Base fields are written last so extras cannot spoof them. */
export function formatLogEntry(level: LogLevel, message: string, fields: LogFields = {}, now: Date = new Date()): string {
  const safe = sanitizeFields(fields);
  return JSON.stringify({ ...safe, ts: now.toISOString(), level, msg: redactString(message) });
}

export function writeLog(level: LogLevel, message: string, fields: LogFields = {}, sink: LogSink = console): void {
  sink[level](formatLogEntry(level, message, fields));
}

export function logInfo(message: string, fields: LogFields = {}, sink: LogSink = console): void {
  writeLog("info", message, fields, sink);
}

export function logWarn(message: string, fields: LogFields = {}, sink: LogSink = console): void {
  writeLog("warn", message, fields, sink);
}

export function logError(message: string, fields: LogFields = {}, sink: LogSink = console): void {
  writeLog("error", message, fields, sink);
}

/** Accepts a caller-supplied safe request id or generates a fresh UUID. */
export function resolveRequestId(
  request?: { headers?: { get(name: string): string | null } } | null,
  generate: () => string = () => crypto.randomUUID(),
): string {
  const incoming = request?.headers?.get(REQUEST_ID_HEADER)?.trim();
  if (incoming && REQUEST_ID_PATTERN.test(incoming)) return incoming;
  return generate();
}

/** Logs exactly one request line: request id, method, normalized path, status, duration, error code. */
export function logRequest(entry: RequestLogEntry, sink: LogSink = console): void {
  const level: LogLevel = entry.status >= 500 ? "error" : entry.status >= 400 ? "warn" : "info";
  const fields: LogFields = {
    requestId: entry.requestId,
    method: entry.method.toUpperCase(),
    path: stripQuery(entry.path),
    status: entry.status,
    durationMs: Math.max(0, Math.round(Number.isFinite(entry.durationMs) ? entry.durationMs : 0)),
  };
  if (entry.errorCode) fields.errorCode = entry.errorCode;
  writeLog(level, "http_request", fields, sink);
}
