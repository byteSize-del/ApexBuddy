"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  cancellableSleep,
  extractVideoId,
  fetchActiveBroadcast,
  fetchLiveChatMessages,
  resolveLiveChatForVideo,
  YouTubeApiError,
  YouTubeAuthError,
} from "@/lib/youtube";
import { isYouTubeSessionFresh } from "@/lib/youtube-session";
import type { ActiveBroadcast, ListenerStatus, YouTubeSession } from "@/lib/types";

export interface ChatMessageEvent {
  authorName: string;
  message: string;
  authorChannelId: string | null;
}

interface UseYouTubeListenerOptions {
  session: YouTubeSession | null;
  /** Whether the session token is still fresh (used for UI hints only — the loop re-checks). */
  fresh: boolean;
  onTokenExpired: () => void;
  onChatMessage: (event: ChatMessageEvent) => void;
}

export interface YouTubeListenerApi {
  running: boolean;
  status: ListenerStatus;
  mode: "auto" | "manual";
  broadcast: ActiveBroadcast | null;
  error: string | null;
  startAuto: () => void;
  startManual: (rawInput: string) => Promise<boolean>;
  stop: () => void;
}

const SEARCH_INTERVAL_MS = 15_000;

type RetryWake = "online" | "elapsed" | "inactive";

/**
 * Waits out the retry backoff, but wakes early if the browser reports it is
 * back online (so recovery is instant instead of waiting up to 30s) or if the
 * listener was stopped.
 */
function waitForRetry(ms: number, signal: AbortSignal): Promise<RetryWake> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve("inactive");
      return;
    }
    let settled = false;
    const finish = (reason: RetryWake) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      window.removeEventListener("online", onOnline);
      resolve(reason);
    };
    function onOnline() {
      finish("online");
    }
    function onAbort() {
      finish("inactive");
    }
    const timer = window.setTimeout(() => finish("elapsed"), ms);
    signal.addEventListener("abort", onAbort, { once: true });
    window.addEventListener("online", onOnline);
  });
}

/**
 * Browser-side YouTube Live chat listener.
 *
 * Auto mode: liveBroadcasts.list(broadcastStatus=active, mine=true) → liveChatId,
 *            re-checked every 15s until a livestream is found.
 * Manual mode: videos.list(id=videoId) → activeLiveChatId.
 * Chat:      liveChatMessages.list respecting pollingIntervalMillis; the first page
 *            (recent history) is skipped so old commands never fire on start.
 */
export function useYouTubeListener({
  session,
  fresh,
  onTokenExpired,
  onChatMessage,
}: UseYouTubeListenerOptions): YouTubeListenerApi {
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<ListenerStatus>("idle");
  const [mode, setMode] = useState<"auto" | "manual">("auto");
  const [broadcast, setBroadcast] = useState<ActiveBroadcast | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const sessionRef = useRef(session);
  const freshRef = useRef(fresh);
  const onTokenExpiredRef = useRef(onTokenExpired);
  const onChatMessageRef = useRef(onChatMessage);
  const processedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    sessionRef.current = session;
    freshRef.current = fresh;
  }, [session, fresh]);
  useEffect(() => {
    onTokenExpiredRef.current = onTokenExpired;
  }, [onTokenExpired]);
  useEffect(() => {
    onChatMessageRef.current = onChatMessage;
  }, [onChatMessage]);

  // Invalidate any in-flight loop when the provider unmounts.
  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      abortControllerRef.current?.abort();
    };
  }, []);

  const runListener = useCallback(
    async (
      runId: number,
      targetMode: "auto" | "manual",
      manualVideoId: string | null,
      signal: AbortSignal,
    ) => {
      const active = () => runIdRef.current === runId && !signal.aborted;

      const stopWithError = (message: string) => {
        runIdRef.current += 1;
        abortControllerRef.current?.abort();
        setError(message);
        setStatus("error");
        setBroadcast(null);
        setRunning(false);
      };

      const failAuth = () => {
        runIdRef.current += 1;
        abortControllerRef.current?.abort();
        onTokenExpiredRef.current();
        setError("YouTube access expired. Reconnect YouTube to keep listening.");
        setStatus("auth");
        setBroadcast(null);
        setRunning(false);
      };

      let backoff = 3000;
      let searchAnnounced = false;
      let searchAttempt = 0;

      while (active()) {
        const current = sessionRef.current;
        if (!current || !isYouTubeSessionFresh(current)) {
          failAuth();
          return;
        }

        try {
          /* ── Phase 1: resolve the active live chat ─────────────────────── */
          let target: ActiveBroadcast | null = null;

          if (targetMode === "manual" && manualVideoId) {
            setStatus("connecting");
            target = await resolveLiveChatForVideo(manualVideoId);
          } else {
            if (!searchAnnounced) {
              setStatus("searching");
              setError(null);
              searchAnnounced = true;
            }
            while (active() && !target) {
              // Throttle the uploads-playlist fallback to every 3rd offline poll (immediately on first check)
              // to cut idle YouTube API requests and relay rate-limit RPCs by ~45%.
              const found = await fetchActiveBroadcast({
                includeUploadsFallback: searchAttempt === 0 || searchAttempt % 3 === 0,
              });
              searchAttempt += 1;
              if (found) {
                target = found;
                break;
              }
              if (!active()) return;
              setStatus("searching");
              setError(null);
              setBroadcast(null);
              await cancellableSleep(SEARCH_INTERVAL_MS, active, signal);
            }
          }

          if (!active() || !target) return;

          backoff = 3000;
          setBroadcast(target);
          setStatus("live");
          setError(null);

          /* ── Phase 2: poll live chat ───────────────────────────────────── */
          let pageToken: string | undefined;
          let skipBacklog = true; // first page returns recent history — never replay it

          while (active()) {
            const page = await fetchLiveChatMessages(target.liveChatId, pageToken);
            if (!active()) return;
            // Keep the last good token if YouTube omits nextPageToken on an empty
            // poll — requesting without a token would re-send recent history.
            if (page.nextPageToken) pageToken = page.nextPageToken;

            if (page.offlineAt) {
              throw new YouTubeApiError("This livestream has ended.", 404, "liveChatEnded");
            }

            if (skipBacklog) {
              skipBacklog = false;
            } else {
              for (const msg of page.messages) {
                if (!active()) return;
                if (processedRef.current.has(msg.id)) continue;
                processedRef.current.add(msg.id);
                if (processedRef.current.size > 800) {
                  let toDelete = processedRef.current.size - 400;
                  for (const id of processedRef.current) {
                    if (toDelete <= 0) break;
                    processedRef.current.delete(id);
                    toDelete -= 1;
                  }
                }
                onChatMessageRef.current({
                  authorName: msg.authorName,
                  message: msg.message,
                  authorChannelId: msg.authorChannelId,
                });
              }
            }

            await cancellableSleep(page.pollingIntervalMillis, active, signal);
          }
          return;
        } catch (err) {
          if (!active()) return;

          if (err instanceof YouTubeAuthError) {
            failAuth();
            return;
          }

          if (err instanceof YouTubeApiError) {
            // Stream / chat ended or video is unusable
            if (err.chatEnded || err.videoMissing || err.reason === "noLiveChat") {
              setBroadcast(null);
              if (targetMode === "manual") {
                stopWithError(
                  err.videoMissing
                    ? "Video not found. Double-check the URL or video ID."
                    : err.reason === "noLiveChat"
                      ? "No active live chat on that video yet. Make sure it is live and chat is enabled, then try again."
                      : err.message || "That livestream's chat has ended.",
                );
                return;
              }
              if (err.reason === "noLiveChat" || err.videoMissing) {
                stopWithError(err.message);
                return;
              }
              // Auto mode: the broadcast ended — go back to searching for the next one.
              searchAnnounced = false;
              searchAttempt = 0;
              setStatus("searching");
              setError(null);
              await cancellableSleep(4000, active, signal);
              continue;
            }
          }

          // Transient problem (network / timeout / quota / 5xx): stay alive, back off, retry.
          setStatus("error");
          setError(err instanceof Error ? err.message : "YouTube listener error. Retrying automatically…");
          setBroadcast(null);
          const wake = await waitForRetry(backoff, signal);
          if (!active()) return;
          // A fresh "online" event means the connection just returned — retry now from the short delay.
          backoff = wake === "online" ? 3000 : Math.min(backoff * 2, 30_000);
          searchAnnounced = false;
          searchAttempt = 0;
        }
      }
    },
    [],
  );

  const begin = useCallback(
    (nextMode: "auto" | "manual", videoId: string | null) => {
      if (!sessionRef.current || !isYouTubeSessionFresh(sessionRef.current)) {
        onTokenExpiredRef.current();
        setMode(nextMode);
        setRunning(false);
        setStatus("auth");
        setBroadcast(null);
        setError("Reconnect YouTube to start the chat listener.");
        return;
      }
      runIdRef.current += 1;
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const runId = runIdRef.current;
      setMode(nextMode);
      setRunning(true);
      setError(null);
      setBroadcast(null);
      setStatus(nextMode === "manual" ? "connecting" : "searching");
      void runListener(runId, nextMode, videoId, controller.signal);
    },
    [runListener],
  );

  const startAuto = useCallback(() => begin("auto", null), [begin]);

  const startManual = useCallback(
    async (rawInput: string): Promise<boolean> => {
      const videoId = extractVideoId(rawInput);
      if (!videoId) {
        setError("That doesn’t look like a YouTube video ID or URL. Try youtu.be/VIDEO_ID or a /live/ link.");
        return false;
      }
      begin("manual", videoId);
      return true;
    },
    [begin],
  );

  const stop = useCallback(() => {
    runIdRef.current += 1;
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setRunning(false);
    setStatus("idle");
    setBroadcast(null);
    setError(null);
  }, []);

  return useMemo(
    () => ({ running, status, mode, broadcast, error, startAuto, startManual, stop }),
    [running, status, mode, broadcast, error, startAuto, startManual, stop],
  );
}
