import { normalizeAvatarUrl } from "./avatar";
import type { ActiveBroadcast, LinkedChannel, LiveChatPage, LiveChatMessage } from "./types";
import { sleep } from "./utils";

/** Same-origin relay route. The browser never calls googleapis.com or holds the token. */
export const YT_RELAY_BASE = "/api/youtube";
/** Abort a relay request that hangs so the listener can back off and retry. */
const YT_REQUEST_TIMEOUT_MS = 20_000;

/** Internal: the request never got an HTTP response (blocked, offline, DNS, timeout…). */
class YouTubeTransportError extends Error {
  timedOut: boolean;
  /** Raw browser error text when it was more specific than "Failed to fetch". */
  detail: string | null;

  constructor(timedOut: boolean, detail: string | null) {
    super(timedOut ? "timeout" : "network");
    this.name = "YouTubeTransportError";
    this.timedOut = timedOut;
    this.detail = detail;
  }
}

async function rawYtFetch(url: string): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), YT_REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    });
  } catch (err) {
    if (controller.signal.aborted) throw new YouTubeTransportError(true, null);
    const raw = err instanceof Error ? err.message.trim() : "";
    const generic = !raw || /failed to fetch|networkerror|load failed/i.test(raw);
    throw new YouTubeTransportError(false, generic ? null : raw.slice(0, 120));
  } finally {
    clearTimeout(timeout);
  }
}

function transportFailureMessage(error: YouTubeTransportError): string {
  if (error.timedOut) {
    return "YouTube didn’t respond within 20 seconds. Retrying automatically…";
  }
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  const detail = error.detail ? ` (${error.detail})` : "";
  return offline
    ? "You appear to be offline. Waiting for your connection to come back, then retrying automatically…"
    : `Couldn’t reach ApexBuddy’s YouTube relay${detail}. Check your connection or ad-blocker — retrying automatically…`;
}

/** Thrown on HTTP 401 — the Google provider token is missing, expired or revoked. */
export class YouTubeAuthError extends Error {
  constructor(message = "YouTube authorization expired. Reconnect YouTube to continue.") {
    super(message);
    this.name = "YouTubeAuthError";
  }
}

export class YouTubeApiError extends Error {
  status: number;
  reason: string | null;

  constructor(message: string, status = 0, reason: string | null = null) {
    super(message);
    this.name = "YouTubeApiError";
    this.status = status;
    this.reason = reason;
  }

  /** True when the live chat ended / disappeared (livestream stopped). */
  get chatEnded(): boolean {
    const endedReasons = [
      "liveChatEnded",
      "liveChatNotFound",
      "liveChatDisabled",
      "liveStreamingNotEnabled",
      "videoNotFound",
    ];
    return (
      endedReasons.includes(this.reason ?? "") ||
      (this.status === 404 && this.reason !== "videoNotFound") ||
      (this.status === 403 && this.reason === "liveChatEnded")
    );
  }

  get quotaExceeded(): boolean {
    return ["quotaExceeded", "rateLimitExceeded", "dailyLimitExceeded", "userRateLimitExceeded"].includes(
      this.reason ?? "",
    );
  }

  get videoMissing(): boolean {
    return this.reason === "videoNotFound";
  }
}

async function ytFetch<T>(
  path: string,
  params: Record<string, string | undefined>,
): Promise<T> {
  const url = new URL(`${YT_RELAY_BASE}/${path}`, typeof window !== "undefined" ? window.location.origin : "http://localhost");
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, value);
  }

  // Every YouTube Data API read goes through our same-origin relay
  // (/api/youtube/<endpoint>). The relay verifies the Supabase session, applies
  // a per-user rate limit, attaches the HttpOnly provider token and forwards
  // the upstream GET to Google.
  let res: Response;
  try {
    res = await rawYtFetch(`${url.pathname}${url.search}`);
  } catch (err) {
    if (!(err instanceof YouTubeTransportError)) throw err;
    throw new YouTubeApiError(
      transportFailureMessage(err),
      0,
      err.timedOut ? "timeout" : "networkError",
    );
  }

  if (res.status === 401) {
    cachedUploadsPlaylistId = null;
    throw new YouTubeAuthError();
  }

  if (!res.ok) {
    let reason: string | null = null;
    let message = `YouTube API error (${res.status})`;
    try {
      const body = (await res.json()) as {
        error?: { message?: string; errors?: Array<{ reason?: string }>; status?: string };
      };
      reason = body.error?.errors?.[0]?.reason ?? body.error?.status ?? null;
      if (body.error?.message) message = body.error.message;
    } catch {
      /* non-JSON error body */
    }
    throw new YouTubeApiError(message, res.status, reason);
  }

  return (await res.json()) as T;
}

/* ── Channel linking ──────────────────────────────────────────────────────── */

interface ChannelListResponse {
  items?: Array<{
    id: string;
    snippet?: {
      title?: string;
      thumbnails?: {
        default?: { url?: string };
        medium?: { url?: string };
        high?: { url?: string };
      };
    };
    statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean };
  }>;
}

/** channels.list?part=snippet,statistics&mine=true */
export async function fetchMyChannel(): Promise<LinkedChannel | null> {
  const data = await ytFetch<ChannelListResponse>("channels", {
    part: "snippet,statistics",
    mine: "true",
  });
  const channel = data.items?.[0];
  if (!channel) return null;
  const thumbs = channel.snippet?.thumbnails;
  const rawSubs = channel.statistics?.subscriberCount;
  const subs =
    channel.statistics?.hiddenSubscriberCount || rawSubs === undefined ? null : Number.isFinite(Number(rawSubs)) ? Number(rawSubs) : null;
  return {
    id: channel.id,
    title: channel.snippet?.title?.trim() || "YouTube Channel",
    // Fall through empty strings, then normalize (protocol-relative / http → https).
    avatar:
      normalizeAvatarUrl(thumbs?.medium?.url || thumbs?.high?.url || thumbs?.default?.url) ?? "",
    subscriberCount: subs,
  };
}

/* ── Live broadcast detection ─────────────────────────────────────────────── */

interface LiveBroadcastItem {
  id: string;
  snippet?: { title?: string; liveChatId?: string };
  status?: { lifeCycleStatus?: string };
}

interface LiveBroadcastListResponse {
  items?: LiveBroadcastItem[];
}

interface ChannelUploadsResponse {
  items?: Array<{
    contentDetails?: { relatedPlaylists?: { uploads?: string } };
  }>;
}

interface PlaylistItemsResponse {
  items?: Array<{
    contentDetails?: { videoId?: string };
  }>;
}

const LIFE_CYCLE_PRIORITY: Record<string, number> = {
  live: 0,
  liveStarting: 1,
  testing: 2,
};

let cachedUploadsPlaylistId: string | null = null;

/** Clears cached YouTube channel metadata (e.g. on sign-out or token change). */
export function resetYouTubeDiscoveryCache(): void {
  cachedUploadsPlaylistId = null;
}

function pickBroadcast(
  items: LiveBroadcastItem[] | undefined,
  options?: { requireActiveLifeCycle?: boolean },
): ActiveBroadcast | null {
  const candidates = (items ?? []).filter((item) => {
    if (!item.snippet?.liveChatId) return false;
    const state = item.status?.lifeCycleStatus ?? "";
    if (options?.requireActiveLifeCycle) return state in LIFE_CYCLE_PRIORITY;
    return state !== "complete" && state !== "revoked";
  });
  if (candidates.length === 0) return null;
  candidates.sort(
    (a, b) =>
      (LIFE_CYCLE_PRIORITY[a.status?.lifeCycleStatus ?? ""] ?? 9) -
      (LIFE_CYCLE_PRIORITY[b.status?.lifeCycleStatus ?? ""] ?? 9),
  );
  const hit = candidates[0];
  return {
    videoId: hit.id,
    title: hit.snippet?.title?.trim() || "Live broadcast",
    liveChatId: hit.snippet!.liveChatId!,
  };
}

/** Fallback: inspect the authenticated channel's newest uploads via videos.list (2–3 units). */
async function findLiveViaUploadsPlaylist(): Promise<ActiveBroadcast | null> {
  if (!cachedUploadsPlaylistId) {
    const channelData = await ytFetch<ChannelUploadsResponse>("channels", {
      part: "contentDetails",
      mine: "true",
    });
    const uploads = channelData.items?.[0]?.contentDetails?.relatedPlaylists?.uploads?.trim();
    if (!uploads) return null;
    cachedUploadsPlaylistId = uploads;
  }

  const playlistData = await ytFetch<PlaylistItemsResponse>("playlistItems", {
    part: "contentDetails",
    playlistId: cachedUploadsPlaylistId,
    maxResults: "5",
  });
  const ids = (playlistData.items ?? [])
    .map((item) => item.contentDetails?.videoId?.trim() ?? "")
    .filter((id) => VIDEO_ID_RE.test(id));
  if (ids.length === 0) return null;

  const videosData = await ytFetch<VideoListResponse>("videos", {
    part: "snippet,liveStreamingDetails",
    id: ids.join(","),
  });
  const candidates = (videosData.items ?? []).filter(
    (video) => video.liveStreamingDetails?.activeLiveChatId && !video.liveStreamingDetails?.actualEndTime,
  );
  if (candidates.length === 0) return null;

  const liveNow = candidates.find((video) => video.snippet?.liveBroadcastContent === "live") ?? candidates[0];
  return {
    videoId: liveNow.id,
    title: liveNow.snippet?.title?.trim() || "Live broadcast",
    liveChatId: liveNow.liveStreamingDetails!.activeLiveChatId!,
  };
}

/**
 * Finds the authenticated streamer's active livestream without violating YouTube's
 * rule that `broadcastStatus` and `mine` are mutually exclusive filters on
 * `liveBroadcasts.list`:
 *   1. `broadcastStatus=active` (prefers live → liveStarting → testing)
 *   2. `broadcastStatus=upcoming` (only items already in live / liveStarting / testing)
 *   3. Channel uploads playlist → `videos.list` (catches instant/mobile streams)
 */
export async function fetchActiveBroadcast(options?: {
  includeUploadsFallback?: boolean;
}): Promise<ActiveBroadcast | null> {
  const includeUploadsFallback = options?.includeUploadsFallback ?? true;
  let primaryError: unknown = null;

  try {
    const active = await ytFetch<LiveBroadcastListResponse>("liveBroadcasts", {
      part: "snippet,status",
      broadcastStatus: "active",
      maxResults: "10",
    });
    const hit = pickBroadcast(active.items);
    if (hit) return hit;

    const upcoming = await ytFetch<LiveBroadcastListResponse>("liveBroadcasts", {
      part: "snippet,status",
      broadcastStatus: "upcoming",
      maxResults: "10",
    });
    const transitioning = pickBroadcast(upcoming.items, { requireActiveLifeCycle: true });
    if (transitioning) return transitioning;
  } catch (err) {
    if (err instanceof YouTubeAuthError) throw err;
    primaryError = err;
  }

  if (includeUploadsFallback || primaryError) {
    try {
      const viaUploads = await findLiveViaUploadsPlaylist();
      if (viaUploads) return viaUploads;
    } catch (err) {
      if (err instanceof YouTubeAuthError) throw err;
      if (!primaryError) primaryError = err;
    }
  }

  if (primaryError) throw primaryError;
  return null;
}

interface VideoListResponse {
  items?: Array<{
    id: string;
    snippet?: { title?: string; liveBroadcastContent?: string };
    liveStreamingDetails?: { activeLiveChatId?: string; actualEndTime?: string };
  }>;
}

/** Resolves any public livestream (by video ID) to its active live chat ID. */
export async function resolveLiveChatForVideo(videoId: string): Promise<ActiveBroadcast> {
  const data = await ytFetch<VideoListResponse>("videos", {
    part: "snippet,liveStreamingDetails",
    id: videoId,
  });
  const video = data.items?.[0];
  if (!video) {
    throw new YouTubeApiError("Video not found. Double-check the URL or video ID.", 404, "videoNotFound");
  }
  const liveChatId = video.liveStreamingDetails?.activeLiveChatId;
  if (!liveChatId) {
    throw new YouTubeApiError(
      video.liveStreamingDetails?.actualEndTime
        ? "That livestream has already ended."
        : "No active live chat found for that video. Make sure it is live and chat is enabled.",
      400,
      "noLiveChat",
    );
  }
  return {
    videoId: video.id,
    title: video.snippet?.title?.trim() || "Live broadcast",
    liveChatId,
  };
}

/* ── Live chat polling ────────────────────────────────────────────────────── */

interface LiveChatListResponse {
  nextPageToken?: string;
  pollingIntervalMillis?: number;
  offlineAt?: string;
  items?: Array<{
    id: string;
    snippet?: { type?: string; displayMessage?: string; publishedAt?: string };
    authorDetails?: { displayName?: string; channelId?: string };
  }>;
}

/**
 * liveChatMessages.list — REST path is `liveChat/messages` (with a slash);
 * `/liveChatMessages` is not a valid YouTube Data API route and returns 404.
 * https://developers.google.com/youtube/v3/live/docs/liveChatMessages/list
 */
export async function fetchLiveChatMessages(
  liveChatId: string,
  pageToken?: string,
): Promise<LiveChatPage> {
  const data = await ytFetch<LiveChatListResponse>("liveChat/messages", {
    part: "snippet,authorDetails",
    liveChatId,
    maxResults: "200",
    pageToken,
    hl: "en",
  });

  const messages: LiveChatMessage[] = [];
  for (const item of data.items ?? []) {
    if (item.snippet?.type !== "textMessageEvent") continue;
    const text = (item.snippet.displayMessage ?? "").trim();
    if (!text) continue;
    messages.push({
      id: item.id,
      authorName: item.authorDetails?.displayName?.trim() || "Viewer",
      authorChannelId: item.authorDetails?.channelId ?? null,
      message: text,
    });
  }

  // Respect YouTube's guidance, but keep sane bounds for a browser tab.
  const interval = Math.min(Math.max(data.pollingIntervalMillis ?? 2000, 1500), 15000);

  return {
    messages,
    nextPageToken: data.nextPageToken,
    pollingIntervalMillis: interval,
    offlineAt: data.offlineAt,
  };
}

/* ── Helpers ──────────────────────────────────────────────────────────────── */

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

/** Accepts a raw video ID or any common YouTube URL (?v=, youtu.be, /live/, /shorts/, /embed/). */
export function extractVideoId(raw: string): string | null {
  const input = raw.trim();
  if (!input) return null;
  if (VIDEO_ID_RE.test(input)) return input;

  const candidate = /^https?:\/\//i.test(input) ? input : `https://${input}`;
  try {
    const url = new URL(candidate);
    const host = url.hostname.replace(/^www\./i, "").toLowerCase();
    if (host === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0] ?? "";
      return VIDEO_ID_RE.test(id) ? id : null;
    }
    if (host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtube-nocookie.com") {
      const v = url.searchParams.get("v");
      if (v && VIDEO_ID_RE.test(v)) return v;
      const match = url.pathname.match(/^\/(?:live|embed|shorts|v)\/([a-zA-Z0-9_-]{11})/);
      if (match) return match[1];
    }
    return null;
  } catch {
    return null;
  }
}

/** Cancellable sleep used by listener loops: resolves immediately when aborted or stopped. */
export async function cancellableSleep(
  ms: number,
  isActive: () => boolean,
  signal?: AbortSignal,
): Promise<void> {
  if (signal) {
    if (!isActive() || signal.aborted || ms <= 0) return;
    await new Promise<void>((resolve) => {
      const onAbort = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      signal.addEventListener("abort", onAbort, { once: true });
    });
    return;
  }
  const step = 250;
  let remaining = ms;
  while (remaining > 0 && isActive()) {
    await sleep(Math.min(step, remaining));
    remaining -= step;
  }
}
