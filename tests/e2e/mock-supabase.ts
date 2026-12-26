/**
 * Zero-dependency mock Supabase server for Playwright E2E tests.
 *
 * Playwright starts the Next.js dev server with NEXT_PUBLIC_SUPABASE_URL pointing
 * at this server, so both server-side middleware auth checks and browser-side
 * PostgREST/RPC calls are served from in-memory fixtures. No real Supabase
 * project, network access or credentials are needed.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

export const MOCK_SUPABASE_PORT = 54321;
export const MOCK_SUPABASE_URL = `http://127.0.0.1:${MOCK_SUPABASE_PORT}`;
export const MOCK_SUPABASE_ANON_KEY = "test-anon-key";

export const MOCK_USER_ID = "11111111-1111-4111-8111-111111111111";
// Well-formed HS256 test JWT so supabase.auth.getClaims() validates shape and falls
// back to /auth/v1/user on the mock server (never used outside local E2E tests).
const b64u = (obj: object) => Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
export const MOCK_ACCESS_TOKEN = `${b64u({ alg: "HS256", typ: "JWT" })}.${b64u({
  sub: MOCK_USER_ID,
  role: "authenticated",
  aud: "authenticated",
  exp: 4_102_444_800,
})}.mock-sig`;
export const MOCK_REFRESH_TOKEN = "mock-refresh-token";

export const MOCK_USER = {
  id: MOCK_USER_ID,
  aud: "authenticated",
  role: "authenticated",
  email: "streamer@example.test",
  email_confirmed_at: "2026-01-01T00:00:00.000Z",
  phone: "",
  confirmed_at: "2026-01-01T00:00:00.000Z",
  last_sign_in_at: "2026-12-25T00:00:00.000Z",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: { full_name: "Test Streamer", name: "Test Streamer" },
  identities: [],
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-12-25T00:00:00.000Z",
  is_anonymous: false,
};

export const MOCK_PROFILE = {
  id: MOCK_USER_ID,
  email: "streamer@example.test",
  full_name: "Test Streamer",
  yt_channel_id: "UCteststreamer0000000000",
  yt_channel_title: "ApexBuddy Test Channel",
  yt_channel_avatar: null as string | null,
  yt_subscriber_count: 1234,
  public_slug: "apexbuddy-test-channel",
  overlay_key: "e2e0overlay0key0abcd",
  global_volume: 80,
  global_cooldown_sec: 2,
  viewer_cooldown_sec: 15,
  points_per_message: 10,
  points_chat_cooldown_sec: 30,
  points_starting_balance: 100,
  overlay_leaderboard_enabled: true,
  overlay_leaderboard_size: 5,
  bot_chat_enabled: false,
  bot_prefix: "[ApexBuddy]",
  bot_redeem_template: "{user} redeemed {trigger} for {points} pts ({balance} left)",
  bot_redeem_announce_chat: false,
  bot_redeem_announce_overlay: true,
  created_at: "2026-01-01T00:00:00.000Z",
};

const SILENT_WAV =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

export const MOCK_COMMANDS = [
  {
    id: "cmd-1",
    user_id: MOCK_USER_ID,
    trigger: "!airhorn",
    label: "Air Horn",
    audio_url: SILENT_WAV,
    volume: 80,
    cooldown_sec: 10,
    user_cooldown_sec: 30,
    point_cost: 50,
    enabled: true,
    play_count: 7,
    category: "Hype",
    created_at: "2026-01-02T00:00:00.000Z",
  },
  {
    id: "cmd-2",
    user_id: MOCK_USER_ID,
    trigger: "!bruh",
    label: "Bruh",
    audio_url: SILENT_WAV,
    volume: 70,
    cooldown_sec: 0,
    user_cooldown_sec: 0,
    point_cost: 0,
    enabled: true,
    play_count: 3,
    category: "Reactions",
    created_at: "2026-01-03T00:00:00.000Z",
  },
  {
    id: "cmd-3",
    user_id: MOCK_USER_ID,
    trigger: "!drum",
    label: "Drum Roll",
    audio_url: SILENT_WAV,
    volume: 90,
    cooldown_sec: 5,
    user_cooldown_sec: 15,
    point_cost: 25,
    enabled: false,
    play_count: 0,
    category: "Hype",
    created_at: "2026-01-04T00:00:00.000Z",
  },
];

export const MOCK_VIEWER_COUNT = 60;

export interface MockViewer {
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

function buildViewers(): MockViewer[] {
  const rows: MockViewer[] = [];
  for (let i = 1; i <= MOCK_VIEWER_COUNT; i += 1) {
    const nightOwl = i === 5;
    const nightShift = i === 12;
    const display_name = nightOwl ? "Night Owl" : nightShift ? "Night Shift" : `Viewer ${String(i).padStart(2, "0")}`;
    const viewer_key = nightOwl ? "yt:UCNIGHTOWL" : nightShift ? "name:night shift" : `yt:UC${String(i).padStart(4, "0")}`;
    // Night Owl gets a bonus so they lead the leaderboard; everyone else descends by 50.
    const points = 5000 - i * 50 + (nightOwl ? 1000 : 0);
    const total_spent = i * 20;
    const total_earned = points + total_spent;
    const seenAt = new Date(Date.parse("2026-12-01T00:00:00.000Z") + i * 3_600_000).toISOString();
    rows.push({
      user_id: MOCK_USER_ID,
      viewer_key,
      display_name,
      points,
      total_earned,
      total_spent,
      last_earned_at: seenAt,
      first_seen_at: seenAt,
      last_seen_at: seenAt,
    });
  }
  return rows;
}

export interface MockLog {
  id: string;
  user_id: string;
  command_trigger: string;
  triggered_by: string;
  source: "youtube_chat" | "dashboard";
  status: "played" | "cooldown" | "insufficient_points";
  created_at: string;
}

function buildLogs(): MockLog[] {
  const triggers = ["!airhorn", "!bruh", "!drum", "!airhorn"];
  const viewers = ["Night Owl", "Viewer 01", "Viewer 02", "Viewer 03", "Raid Guest"];
  const statuses: MockLog["status"][] = ["played", "played", "cooldown", "insufficient_points"];
  const sources: MockLog["source"][] = ["youtube_chat", "youtube_chat", "youtube_chat", "dashboard"];
  const rows: MockLog[] = [];
  for (let i = 0; i < 30; i += 1) {
    rows.push({
      id: `log-${String(i + 1).padStart(3, "0")}`,
      user_id: MOCK_USER_ID,
      command_trigger: triggers[i % triggers.length],
      triggered_by: i === 0 ? "Night Owl" : viewers[i % viewers.length],
      source: sources[i % sources.length],
      status: statuses[i % statuses.length],
      created_at: new Date(Date.parse("2026-12-25T12:00:00.000Z") - i * 60_000).toISOString(),
    });
  }
  return rows;
}

export const MOCK_VIEWERS: MockViewer[] = buildViewers();
export const MOCK_LOGS: MockLog[] = buildLogs();

export function mockViewerTotals() {
  return {
    viewer_count: MOCK_VIEWERS.length,
    with_points_count: MOCK_VIEWERS.filter((v) => v.points > 0).length,
    total_points: MOCK_VIEWERS.reduce((sum, v) => sum + v.points, 0),
    total_earned: MOCK_VIEWERS.reduce((sum, v) => sum + v.total_earned, 0),
    total_spent: MOCK_VIEWERS.reduce((sum, v) => sum + v.total_spent, 0),
  };
}

interface MockState {
  profile: Record<string, unknown>;
  commands: Array<Record<string, unknown>>;
  chatCommands: Array<Record<string, unknown>>;
  chatTimers: Array<Record<string, unknown>>;
  viewers: MockViewer[];
  logs: MockLog[];
  logCounter: number;
}

function createState(): MockState {
  return {
    profile: { ...MOCK_PROFILE },
    commands: MOCK_COMMANDS.map((c) => ({ ...c })),
    chatCommands: [],
    chatTimers: [],
    viewers: MOCK_VIEWERS.map((v) => ({ ...v })),
    logs: MOCK_LOGS.map((log) => ({ ...log })),
    logCounter: 100,
  };
}

type Row = Record<string, unknown>;

function applyCors(req: IncomingMessage, res: ServerResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,HEAD,POST,PATCH,PUT,DELETE,OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    (req.headers["access-control-request-headers"] as string | undefined) ?? "*",
  );
  res.setHeader("Access-Control-Expose-Headers", "content-range, content-location");
  res.setHeader("Access-Control-Max-Age", "600");
}

function sendJson(res: ServerResponse, status: number, body: unknown, extraHeaders?: Record<string, string>): void {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (extraHeaders) for (const [key, value] of Object.entries(extraHeaders)) res.setHeader(key, value);
  res.end(payload);
}

function sendEmpty(res: ServerResponse, status: number, extraHeaders?: Record<string, string>): void {
  res.statusCode = status;
  if (extraHeaders) for (const [key, value] of Object.entries(extraHeaders)) res.setHeader(key, value);
  res.end();
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function applyOrder(rows: Row[], orderParam: string | null): Row[] {
  if (!orderParam) return rows;
  const parts = orderParam
    .split(",")
    .map((part) => {
      const [column, direction] = part.split(".");
      return { column, sign: direction === "asc" ? 1 : -1 };
    })
    .filter((part) => part.column);
  if (parts.length === 0) return rows;
  return [...rows].sort((a, b) => {
    for (const { column, sign } of parts) {
      const av = a[column];
      const bv = b[column];
      if (av === bv) continue;
      if (av === null || av === undefined) return 1 * sign;
      if (bv === null || bv === undefined) return -1 * sign;
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * sign;
      return (String(av) < String(bv) ? -1 : 1) * sign;
    }
    return 0;
  });
}

function applyEqFilters(rows: Row[], params: URLSearchParams, columns: string[]): Row[] {
  let result = rows;
  for (const column of columns) {
    const raw = params.get(column);
    if (!raw) continue;
    if (raw.startsWith("eq.")) {
      const value = raw.slice(3);
      result = result.filter((row) => String(row[column]) === value);
    } else if (raw.startsWith("gt.")) {
      const value = Number(raw.slice(3));
      result = result.filter((row) => Number(row[column]) > value);
    } else if (raw.startsWith("gte.")) {
      const value = Number(raw.slice(4));
      result = result.filter((row) => Number(row[column]) >= value);
    }
  }
  return result;
}

/** Parses PostgREST `or=(col.ilike.%term%,other.ilike.%term%)` filters. */
function applyIlikeOr(rows: Row[], params: URLSearchParams): Row[] {
  const raw = params.get("or");
  if (!raw) return rows;
  const inner = raw.replace(/^\(/, "").replace(/\)$/, "");
  const clauses = inner
    .split(",")
    .map((clause) => {
      const match = clause.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\.ilike\.(.*)$/);
      if (!match) return null;
      return { column: match[1], needle: match[2].replace(/%/g, "").toLowerCase() };
    })
    .filter((clause): clause is { column: string; needle: string } => clause !== null);
  if (clauses.length === 0) return rows;
  return rows.filter((row) =>
    clauses.some(({ column, needle }) => String(row[column] ?? "").toLowerCase().includes(needle)),
  );
}

function parseOrderParam(params: URLSearchParams): string | null {
  const values = params.getAll("order");
  return values.length > 0 ? values.join(",") : null;
}

interface QueryOptions {
  rows: Row[];
  params: URLSearchParams;
  count: boolean;
  idColumn?: string;
}

interface QueryResult {
  rows: Row[];
  total: number;
  offset: number;
}

function runTableQuery({ rows, params, idColumn }: QueryOptions): QueryResult {
  let filtered = applyEqFilters(rows, params, [
    ...(idColumn ? [idColumn] : []),
    "user_id",
    "status",
    "source",
    "points",
  ]);
  filtered = applyIlikeOr(filtered, params);
  const total = filtered.length;
  const sorted = applyOrder(filtered, parseOrderParam(params));
  const offset = Math.max(0, Number.parseInt(params.get("offset") ?? "0", 10) || 0);
  const limitParam = params.get("limit");
  const limit = limitParam !== null ? Math.max(0, Number.parseInt(limitParam, 10) || 0) : sorted.length;
  return { rows: sorted.slice(offset, offset + limit), total, offset };
}

function sendTableRows(
  req: IncomingMessage,
  res: ServerResponse,
  result: QueryResult,
  status = 200,
): void {
  const prefer = String(req.headers.prefer ?? "");
  const wantsCount = /count=(exact|planned|estimated)/.test(prefer);
  const rangeStart = result.rows.length > 0 ? result.offset : "*";
  const rangeEnd = result.rows.length > 0 ? result.offset + result.rows.length - 1 : "";
  const range =
    result.rows.length > 0
      ? `${rangeStart}-${rangeEnd}/${wantsCount ? result.total : "*"}`
      : `*/${wantsCount ? result.total : "*"}`;

  if (req.method === "HEAD") {
    sendEmpty(res, status, { "Content-Range": range });
    return;
  }

  const accept = String(req.headers.accept ?? "");
  if (accept.includes("application/vnd.pgrst.object+json")) {
    if (result.rows.length === 1) {
      sendJson(res, status, result.rows[0], { "Content-Range": range });
    } else {
      sendJson(
        res,
        406,
        {
          code: "PGRST116",
          details: `The result contains ${result.rows.length} rows`,
          hint: null,
          message: "JSON object requested, multiple (or no) rows returned",
        },
        { "Content-Range": range },
      );
    }
    return;
  }
  sendJson(res, status, result.rows, { "Content-Range": range });
}

function viewerStats(viewers: MockViewer[]) {
  return {
    viewer_count: viewers.length,
    with_points_count: viewers.filter((v) => v.points > 0).length,
    total_points: viewers.reduce((sum, v) => sum + v.points, 0),
    total_earned: viewers.reduce((sum, v) => sum + v.total_earned, 0),
    total_spent: viewers.reduce((sum, v) => sum + v.total_spent, 0),
  };
}

function handleRpc(
  req: IncomingMessage,
  res: ServerResponse,
  fn: string,
  body: Record<string, unknown>,
  state: MockState,
): void {
  switch (fn) {
    case "get_public_channel_slugs": {
      const slug = String(state.profile.public_slug ?? "").trim();
      sendJson(res, 200, slug ? [{ slug, updated_at: "2026-12-25T12:00:00.000Z" }] : []);
      return;
    }
    case "get_public_commands": {
      const raw = String(body.p_channel ?? "")
        .trim()
        .toLowerCase()
        .replace(/^@+/, "");
      const slug = raw
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 42);
      const profileSlug = String(state.profile.public_slug ?? "").toLowerCase();
      const channelId = String(state.profile.yt_channel_id ?? "").toLowerCase();
      if (!slug || (slug !== profileSlug && raw !== channelId)) {
        sendJson(res, 200, null);
        return;
      }
      sendJson(res, 200, {
        channel: {
          slug: profileSlug,
          title: state.profile.yt_channel_title,
          avatar: state.profile.yt_channel_avatar,
          subscriber_count: state.profile.yt_subscriber_count,
        },
        sound_commands: state.commands
          .filter((cmd) => Boolean(cmd.enabled))
          .map((cmd) => ({
            trigger: cmd.trigger,
            label: cmd.label,
            category: cmd.category,
            point_cost: cmd.point_cost,
            cooldown_sec: cmd.cooldown_sec,
            user_cooldown_sec: cmd.user_cooldown_sec,
          })),
        text_commands: state.chatCommands
          .filter((cmd) => Boolean(cmd.enabled))
          .map((cmd) => ({
            trigger: cmd.trigger,
            response: cmd.response,
            cooldown_sec: cmd.cooldown_sec,
            user_cooldown_sec: cmd.user_cooldown_sec,
          })),
      });
      return;
    }
    case "viewer_points_stats": {
      sendJson(res, 200, viewerStats(state.viewers));
      return;
    }
    case "check_rate_limit": {
      sendJson(res, 200, { allowed: true, count: 1, limit: 240, retry_after_sec: 0 });
      return;
    }
    case "adjust_viewer_points": {
      const viewerKey = String(body.p_viewer_key ?? "");
      const displayName = String(body.p_display_name ?? "Viewer");
      const delta = Math.round(Number(body.p_delta) || 0);
      const existing = state.viewers.find((v) => v.viewer_key === viewerKey);
      if (!existing) {
        const now = new Date().toISOString();
        const created: MockViewer = {
          user_id: MOCK_USER_ID,
          viewer_key: viewerKey,
          display_name: displayName,
          points: Math.max(0, delta),
          total_earned: Math.max(0, delta),
          total_spent: Math.max(0, -delta),
          last_earned_at: delta > 0 ? now : null,
          first_seen_at: now,
          last_seen_at: now,
        };
        state.viewers.push(created);
        sendJson(res, 200, {
          viewer_key: viewerKey,
          display_name: displayName,
          points: created.points,
          applied: delta,
          delta,
        });
        return;
      }
      const next = Math.max(0, existing.points + delta);
      const applied = next - existing.points;
      existing.points = next;
      if (delta > 0) existing.total_earned += delta;
      else existing.total_spent += Math.abs(delta);
      sendJson(res, 200, {
        viewer_key: viewerKey,
        display_name: existing.display_name,
        points: next,
        applied,
        delta,
      });
      return;
    }
    case "increment_command_play": {
      const commandId = String(body.p_command_id ?? "");
      const command = state.commands.find((c) => c.id === commandId);
      if (!command) {
        sendJson(res, 200, 1);
        return;
      }
      command.play_count = Number(command.play_count) + 1;
      sendJson(res, 200, command.play_count);
      return;
    }
    case "increment_chat_command_use": {
      const commandId = String(body.p_command_id ?? "");
      const command = state.chatCommands.find((c) => c.id === commandId);
      if (!command) {
        sendJson(res, 200, 1);
        return;
      }
      command.use_count = Number(command.use_count) + 1;
      sendJson(res, 200, command.use_count);
      return;
    }
    case "increment_chat_timer_send": {
      const timerId = String(body.p_timer_id ?? "");
      const timer = state.chatTimers.find((t) => t.id === timerId);
      if (!timer) {
        sendJson(res, 200, 1);
        return;
      }
      timer.send_count = Number(timer.send_count) + 1;
      sendJson(res, 200, timer.send_count);
      return;
    }
    case "spend_viewer_points": {
      const viewerKey = String(body.p_viewer_key ?? "");
      const cost = Math.max(0, Math.round(Number(body.p_cost) || 0));
      const viewer = state.viewers.find((v) => v.viewer_key === viewerKey);
      if (!viewer) {
        sendJson(res, 200, { ok: false, reason: "not_found", points: 0, cost });
        return;
      }
      if (viewer.points < cost) {
        sendJson(res, 200, {
          ok: false,
          reason: "insufficient",
          points: viewer.points,
          cost,
          missing: cost - viewer.points,
        });
        return;
      }
      viewer.points -= cost;
      viewer.total_spent += cost;
      sendJson(res, 200, { ok: true, points: viewer.points, cost, spent: cost });
      return;
    }
    case "award_chat_points": {
      const viewerKey = String(body.p_viewer_key ?? "");
      const displayName = String(body.p_display_name ?? "Viewer");
      let viewer = state.viewers.find((v) => v.viewer_key === viewerKey);
      const created = !viewer;
      if (!viewer) {
        const now = new Date().toISOString();
        viewer = {
          user_id: MOCK_USER_ID,
          viewer_key: viewerKey,
          display_name: displayName,
          points: 0,
          total_earned: 0,
          total_spent: 0,
          last_earned_at: null,
          first_seen_at: now,
          last_seen_at: now,
        };
        state.viewers.push(viewer);
      }
      const award = 10;
      viewer.points += award;
      viewer.total_earned += award;
      viewer.last_earned_at = new Date().toISOString();
      sendJson(res, 200, {
        viewer_key: viewerKey,
        display_name: viewer.display_name,
        points: viewer.points,
        awarded: award,
        chat_points: award,
        starting_bonus: 0,
        created,
      });
      return;
    }
    default: {
      sendJson(res, 404, {
        code: "PGRST202",
        details: `Searched for the function public.${fn}`,
        hint: null,
        message: `Could not find the function public.${fn} in the schema cache`,
      });
    }
  }
}

async function handleRequest(req: IncomingMessage, res: ServerResponse, state: MockState): Promise<void> {
  applyCors(req, res);
  if (req.method === "OPTIONS") {
    sendEmpty(res, 204);
    return;
  }

  const url = new URL(req.url ?? "/", MOCK_SUPABASE_URL);
  const path = url.pathname;
  const params = url.searchParams;

  /* ── Auth ─────────────────────────────────────────────────────────────── */
  if (path === "/auth/v1/user" && req.method === "GET") {
    const auth = String(req.headers.authorization ?? "");
    if (auth !== `Bearer ${MOCK_ACCESS_TOKEN}`) {
      sendJson(res, 401, {
        code: 401,
        error_code: "bad_jwt",
        msg: "invalid JWT: unable to parse or verify signature, token is malformed",
      });
      return;
    }
    sendJson(res, 200, MOCK_USER);
    return;
  }
  if (path === "/auth/v1/token" && req.method === "POST") {
    sendJson(res, 200, {
      access_token: MOCK_ACCESS_TOKEN,
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      refresh_token: MOCK_REFRESH_TOKEN,
      user: MOCK_USER,
    });
    return;
  }
  if (path === "/auth/v1/logout" && req.method === "POST") {
    sendEmpty(res, 204);
    return;
  }
  if (path === "/auth/v1/settings" && req.method === "GET") {
    sendJson(res, 200, { external: {}, disable_signup: false, mailer_autoconfirm: false });
    return;
  }

  /* ── RPC ──────────────────────────────────────────────────────────────── */
  if (path.startsWith("/rest/v1/rpc/") && req.method === "POST") {
    const fn = decodeURIComponent(path.slice("/rest/v1/rpc/".length));
    const body = (await readJsonBody(req)) as Record<string, unknown> | null;
    handleRpc(req, res, fn, body ?? {}, state);
    return;
  }

  /* ── PostgREST tables ─────────────────────────────────────────────────── */
  if (path.startsWith("/rest/v1/")) {
    const table = decodeURIComponent(path.slice("/rest/v1/".length));
    const wantsObject = String(req.headers.accept ?? "").includes("application/vnd.pgrst.object+json");

    if (req.method === "GET" || req.method === "HEAD") {
      let rows: Row[] = [];
      let idColumn: string | undefined;
      switch (table) {
        case "profiles":
          rows = [state.profile as Row];
          idColumn = "id";
          break;
        case "commands":
          rows = state.commands as Row[];
          break;
        case "chat_commands":
          rows = state.chatCommands as Row[];
          break;
        case "chat_timers":
          rows = state.chatTimers as Row[];
          break;
        case "viewer_points":
          rows = state.viewers as unknown as Row[];
          break;
        case "trigger_logs":
          rows = state.logs as unknown as Row[];
          break;
        default:
          sendJson(res, 404, {
            code: "PGRST205",
            details: null,
            hint: null,
            message: `Could not find the table 'public.${table}' in the schema cache`,
          });
          return;
      }
      const count = /count=(exact|planned|estimated)/.test(String(req.headers.prefer ?? ""));
      const result = runTableQuery({ rows, params, count, idColumn });
      sendTableRows(req, res, result);
      return;
    }

    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const items = (Array.isArray(body) ? body : [body]).filter(
        (item): item is Record<string, unknown> => Boolean(item) && typeof item === "object",
      );
      const prefer = String(req.headers.prefer ?? "");
      const wantsRepresentation = prefer.includes("return=representation") || wantsObject;

      if (table === "trigger_logs") {
        const created: MockLog[] = items.map((item) => {
          state.logCounter += 1;
          return {
            id: `log-new-${state.logCounter}`,
            user_id: String(item.user_id ?? MOCK_USER_ID),
            command_trigger: String(item.command_trigger ?? ""),
            triggered_by: String(item.triggered_by ?? ""),
            source: (item.source as MockLog["source"]) ?? "dashboard",
            status: (item.status as MockLog["status"]) ?? "played",
            created_at: new Date().toISOString(),
          };
        });
        state.logs.unshift(...created);
        if (wantsRepresentation) {
          if (wantsObject) sendJson(res, 201, created[0] ?? null);
          else sendJson(res, 201, created);
        } else {
          sendEmpty(res, 201);
        }
        return;
      }

      if (table === "profiles") {
        state.profile = { ...state.profile, ...(items[0] ?? {}) };
        if (wantsObject) sendJson(res, 201, state.profile);
        else sendJson(res, 201, [state.profile]);
        return;
      }

      if (table === "commands") {
        const base = state.commands[0] ?? {};
        const created = items.map((item, index) => ({
          ...base,
          id: `cmd-new-${state.commands.length + index + 1}`,
          enabled: true,
          play_count: 0,
          created_at: new Date().toISOString(),
          ...item,
        }));
        state.commands.push(...(created as Array<Record<string, unknown>>));
        if (wantsRepresentation) {
          if (wantsObject) sendJson(res, 201, created[0] ?? null);
          else sendJson(res, 201, created);
        } else {
          sendEmpty(res, 201);
        }
        return;
      }

      if (table === "chat_commands") {
        const created = items.map((item, index) => ({
          id: `cc-new-${state.chatCommands.length + index + 1}`,
          user_id: MOCK_USER_ID,
          cooldown_sec: 5,
          user_cooldown_sec: 0,
          post_to_chat: false,
          post_to_overlay: true,
          enabled: true,
          use_count: 0,
          created_at: new Date().toISOString(),
          ...item,
        }));
        state.chatCommands.push(...(created as Array<Record<string, unknown>>));
        if (wantsRepresentation) sendJson(res, 201, wantsObject ? created[0] ?? null : created);
        else sendEmpty(res, 201);
        return;
      }

      if (table === "chat_timers") {
        const created = items.map((item, index) => ({
          id: `ct-new-${state.chatTimers.length + index + 1}`,
          user_id: MOCK_USER_ID,
          name: "",
          interval_minutes: 10,
          min_chat_messages: 5,
          trigger_mode: "and",
          post_to_chat: false,
          post_to_overlay: true,
          enabled: true,
          send_count: 0,
          created_at: new Date().toISOString(),
          ...item,
        }));
        state.chatTimers.push(...(created as Array<Record<string, unknown>>));
        if (wantsRepresentation) sendJson(res, 201, wantsObject ? created[0] ?? null : created);
        else sendEmpty(res, 201);
        return;
      }

      if (table === "viewer_points") {
        const created = items.map((item, index) => ({
          user_id: MOCK_USER_ID,
          viewer_key: `manual:${index}`,
          display_name: "Viewer",
          points: 0,
          total_earned: 0,
          total_spent: 0,
          last_earned_at: null,
          first_seen_at: new Date().toISOString(),
          last_seen_at: new Date().toISOString(),
          ...item,
        }));
        state.viewers.push(...(created as unknown as MockViewer[]));
        if (wantsRepresentation) sendJson(res, 201, wantsObject ? created[0] : created);
        else sendEmpty(res, 201);
        return;
      }

      sendJson(res, 404, {
        code: "PGRST205",
        details: null,
        hint: null,
        message: `Could not find the table 'public.${table}' in the schema cache`,
      });
      return;
    }

    if (req.method === "PATCH") {
      const body = (await readJsonBody(req)) ?? {};
      const patch = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
      let updated: Row | null = null;
      if (table === "profiles") {
        state.profile = { ...state.profile, ...patch };
        updated = state.profile as Row;
      } else if (table === "commands") {
        const idFilter = params.get("id");
        const id = idFilter?.startsWith("eq.") ? idFilter.slice(3) : null;
        const command = state.commands.find((c) => c.id === id);
        if (command) {
          Object.assign(command, patch);
          updated = command;
        }
      } else if (table === "chat_commands") {
        const idFilter = params.get("id");
        const id = idFilter?.startsWith("eq.") ? idFilter.slice(3) : null;
        const cmd = state.chatCommands.find((c) => c.id === id);
        if (cmd) {
          Object.assign(cmd, patch);
          updated = cmd;
        }
      } else if (table === "chat_timers") {
        const idFilter = params.get("id");
        const id = idFilter?.startsWith("eq.") ? idFilter.slice(3) : null;
        const timer = state.chatTimers.find((t) => t.id === id);
        if (timer) {
          Object.assign(timer, patch);
          updated = timer;
        }
      } else if (table === "viewer_points") {
        const keyFilter = params.get("viewer_key");
        const key = keyFilter?.startsWith("eq.") ? keyFilter.slice(3) : null;
        const viewer = state.viewers.find((v) => v.viewer_key === key);
        if (viewer) {
          Object.assign(viewer, patch);
          updated = viewer as unknown as Row;
        }
      }
      if (!updated) {
        if (wantsObject) {
          sendJson(res, 406, {
            code: "PGRST116",
            details: "The result contains 0 rows",
            hint: null,
            message: "JSON object requested, multiple (or no) rows returned",
          });
        } else {
          sendJson(res, 200, []);
        }
        return;
      }
      if (wantsObject) sendJson(res, 200, updated);
      else sendJson(res, 200, [updated]);
      return;
    }

    if (req.method === "DELETE") {
      let removed = 0;
      if (table === "trigger_logs") {
        const before = state.logs.length;
        const userFilter = params.get("user_id");
        const userId = userFilter?.startsWith("eq.") ? userFilter.slice(3) : null;
        state.logs = userId ? state.logs.filter((log) => log.user_id !== userId) : [];
        removed = before - state.logs.length;
      } else if (table === "commands") {
        const idFilter = params.get("id");
        const id = idFilter?.startsWith("eq.") ? idFilter.slice(3) : null;
        const before = state.commands.length;
        state.commands = id ? state.commands.filter((c) => c.id !== id) : [];
        removed = before - state.commands.length;
      } else if (table === "chat_commands") {
        const idFilter = params.get("id");
        const id = idFilter?.startsWith("eq.") ? idFilter.slice(3) : null;
        const before = state.chatCommands.length;
        state.chatCommands = id ? state.chatCommands.filter((c) => c.id !== id) : [];
        removed = before - state.chatCommands.length;
      } else if (table === "chat_timers") {
        const idFilter = params.get("id");
        const id = idFilter?.startsWith("eq.") ? idFilter.slice(3) : null;
        const before = state.chatTimers.length;
        state.chatTimers = id ? state.chatTimers.filter((t) => t.id !== id) : [];
        removed = before - state.chatTimers.length;
      }
      if (String(req.headers.prefer ?? "").includes("return=representation")) sendJson(res, 200, []);
      else sendEmpty(res, 204);
      void removed;
      return;
    }
  }

  sendJson(res, 404, { message: `Mock Supabase: no handler for ${req.method} ${path}` });
}

let activeServer: Server | null = null;

export async function startMockSupabase(port = MOCK_SUPABASE_PORT): Promise<Server> {
  const state = createState();
  const server = createServer((req, res) => {
    void handleRequest(req, res, state).catch((err) => {
      console.error("[mock-supabase] handler error:", err);
      if (!res.headersSent) res.statusCode = 500;
      res.end(JSON.stringify({ message: "Mock Supabase internal error" }));
    });
  });
  // Realtime is not mocked: closing the socket makes the app fall back gracefully.
  server.on("upgrade", (_req, socket) => {
    socket.destroy();
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve());
  });
  activeServer = server;
  console.log(`[mock-supabase] listening on ${MOCK_SUPABASE_URL}`);
  return server;
}

export async function stopMockSupabase(): Promise<void> {
  const server = activeServer;
  activeServer = null;
  if (!server) return;
  await new Promise<void>((resolve) => server.close(() => resolve()));
}
