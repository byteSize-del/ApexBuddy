"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { AudioLines, Coins, MessageSquare, Square, Trophy, Zap } from "lucide-react";
import { effectiveVolume, getChimeUrl, SoundBoardPlayer } from "@/lib/audio";
import { isValidOverlayKey, OVERLAY_EVENTS, overlayChannelName } from "@/lib/realtime";
import { connectRelayChannel } from "@/lib/realtime-connection";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type {
  BotMessagePayload,
  OverlayConfig,
  OverlayLeaderboard,
  PlaySoundPayload,
  PointsDeniedPayload,
  StopAllPayload,
  TestSoundPayload,
} from "@/lib/types";
import { clamp, cn, uid } from "@/lib/utils";

type ConfigState = "loading" | "ready" | "invalid";
type ToastTone = "play" | "test" | "stop" | "denied" | "bot";

interface ToastItem {
  id: string;
  tone: ToastTone;
  title: string;
  subtitle?: string;
  viewer?: string;
  cost?: number;
  balance?: number;
  leaving?: boolean;
}

/** Validates + normalizes the sanitized get_overlay_leaderboard() response. */
function normalizeLeaderboard(raw: unknown): OverlayLeaderboard | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<OverlayLeaderboard>;
  const entries = Array.isArray(value.entries)
    ? value.entries
        .map((entry, index) => ({
          rank: Number.isFinite(Number(entry?.rank)) ? Math.max(1, Math.round(Number(entry.rank))) : index + 1,
          display_name: String(entry?.display_name ?? "Viewer").slice(0, 80),
          points: Math.max(0, Math.round(Number(entry?.points) || 0)),
        }))
        .filter((entry) => entry.points > 0)
    : [];
  return {
    enabled: Boolean(value.enabled),
    size: Number.isFinite(Number(value.size)) ? clamp(Math.round(Number(value.size)), 1, 20) : 5,
    entries,
  };
}

/**
 * OBS Browser Source overlay.
 * Transparent, silent and invisible while idle. Subscribes to the private Realtime
 * Broadcast channel `apexbuddy:<overlay_key>` and plays preloaded sounds.
 */
export function OverlayExperience() {
  const searchParams = useSearchParams();
  const rawKey = searchParams.get("key");
  const key = rawKey && isValidOverlayKey(rawKey) ? rawKey.trim().toLowerCase() : null;

  const [configState, setConfigState] = useState<ConfigState>("loading");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [leaderboard, setLeaderboard] = useState<OverlayLeaderboard | null>(null);

  const playerRef = useRef<SoundBoardPlayer | null>(null);
  const configRef = useRef<OverlayConfig | null>(null);
  const chimeRef = useRef<HTMLAudioElement | null>(null);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const leaderboardTimerRef = useRef<number | null>(null);
  const leaderboardSeqRef = useRef(0);
  const lastConfigLoadedAtRef = useRef(0);
  const lastLeaderboardLoadedAtRef = useRef(0);

  const getPlayer = useCallback((): SoundBoardPlayer => {
    if (!playerRef.current) playerRef.current = new SoundBoardPlayer();
    return playerRef.current;
  }, []);

  /* Keep OBS's embedded browser from ever showing scrollbars on the overlay route. */
  useEffect(() => {
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const previousBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.body.style.overflow = previousBodyOverflow;
    };
  }, []);

  /* ── Toast queue ───────────────────────────────────────────────────────── */
  const clearToastTimers = useCallback(() => {
    for (const timer of toastTimersRef.current.values()) window.clearTimeout(timer);
    toastTimersRef.current.clear();
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, "id" | "leaving">, durationMs = 2400) => {
      const id = uid("toast");
      setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 4));

      const hideTimer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.map((item) => (item.id === id ? { ...item, leaving: true } : item)));
        const removeTimer = window.setTimeout(() => {
          toastTimersRef.current.delete(`${id}:out`);
          setToasts((prev) => prev.filter((item) => item.id !== id));
        }, 260);
        toastTimersRef.current.set(`${id}:out`, removeTimer);
      }, durationMs);
      toastTimersRef.current.set(id, hideTimer);
    },
    [],
  );

  useEffect(() => {
    return () => {
      clearToastTimers();
      if (leaderboardTimerRef.current) window.clearTimeout(leaderboardTimerRef.current);
      leaderboardSeqRef.current += 1;
      chimeRef.current?.pause();
      playerRef.current?.dispose();
    };
  }, [clearToastTimers]);

  /* ── Config fetch: sanitized via the get_overlay_config RPC ────────────── */
  const loadConfig = useCallback(async (): Promise<"ok" | "invalid" | "error"> => {
    if (!key) return "invalid";
    try {
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase.rpc("get_overlay_config", { p_key: key });
      if (error) throw error;
      if (!data) {
        configRef.current = null;
        setConfigState("invalid");
        setLeaderboard(null);
        return "invalid";
      }
      const raw = data as Partial<OverlayConfig>;
      const normalized: OverlayConfig = {
        overlay_key: raw.overlay_key ?? key,
        global_volume: Number.isFinite(Number(raw.global_volume)) ? Number(raw.global_volume) : 80,
        commands: Array.isArray(raw.commands) ? raw.commands : [],
      };
      configRef.current = normalized;
      lastConfigLoadedAtRef.current = Date.now();
      setConfigState("ready");
      getPlayer().preload(
        normalized.commands
          .filter((command) => command.enabled !== false)
          .map((command) => ({ id: command.id, audio_url: command.audio_url })),
        "auto",
      );
      return "ok";
    } catch (err) {
      console.error("[ApexBuddy overlay] config load failed:", err);
      return "error";
    }
  }, [getPlayer, key]);

  /* ── Leaderboard fetch: sanitized via the get_overlay_leaderboard RPC ──── */
  const loadLeaderboard = useCallback(async () => {
    if (!key) return;
    const seq = ++leaderboardSeqRef.current;
    try {
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase.rpc("get_overlay_leaderboard", { p_key: key });
      if (error) throw error;
      if (seq !== leaderboardSeqRef.current) return;
      lastLeaderboardLoadedAtRef.current = Date.now();
      setLeaderboard(normalizeLeaderboard(data));
    } catch (err) {
      if (seq !== leaderboardSeqRef.current) return;
      // Missing migration, unknown key or a transient network blip — keep the last good
      // widget and try again on the next Realtime event / channel reconnect.
      console.warn("[ApexBuddy overlay] leaderboard load failed:", err);
    }
  }, [key]);

  /** Coalesces bursts of points updates into one leaderboard refetch. */
  const scheduleLeaderboardReload = useCallback(() => {
    if (leaderboardTimerRef.current) window.clearTimeout(leaderboardTimerRef.current);
    leaderboardTimerRef.current = window.setTimeout(() => {
      leaderboardTimerRef.current = null;
      void loadLeaderboard();
    }, 350);
  }, [loadLeaderboard]);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    let retryTimer: number | null = null;

    const run = async () => {
      const result = await loadConfig();
      if (!cancelled && result === "error") {
        retryTimer = window.setTimeout(() => void run(), 4000);
      }
    };
    void run();

    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
    };
  }, [key, loadConfig]);

  useEffect(() => {
    if (!key) return;
    void loadLeaderboard();
  }, [key, loadLeaderboard]);

  /* ── Sound event handlers ──────────────────────────────────────────────── */
  const handlePlay = useCallback(
    (payload: PlaySoundPayload | null | undefined) => {
      if (!payload || typeof payload !== "object") return;
      const cfg = configRef.current;
      const cfgCmd = cfg?.commands.find((command) => command.id === payload.commandId);
      const url =
        (typeof payload.audioUrl === "string" && payload.audioUrl) || cfgCmd?.audio_url || "";
      const trigger = payload.trigger || cfgCmd?.trigger || "!sound";
      const label = payload.label || cfgCmd?.label || "";
      const viewer = String(payload.viewer || "Viewer").slice(0, 60);

      const commandVolume = Number.isFinite(payload.volume)
        ? payload.volume
        : (cfgCmd?.volume ?? 80);
      const globalVolume = Number.isFinite(payload.globalVolume)
        ? payload.globalVolume
        : (cfg?.global_volume ?? 80);

      if (url) {
        // command.volume (0–100) × global_volume (0–100)
        const gain = effectiveVolume(commandVolume, globalVolume);
        if (gain > 0) {
          getPlayer().play(payload.commandId || trigger, url, gain);
        }
      }

      pushToast({
        tone: "play",
        title: trigger,
        subtitle: label && label.toLowerCase() !== trigger.toLowerCase() ? label : undefined,
        viewer,
      });
    },
    [getPlayer, pushToast],
  );

  const handleStopAll = useCallback(
    (_payload?: StopAllPayload | null) => {
      getPlayer().stopAll();
      if (chimeRef.current) {
        try {
          chimeRef.current.pause();
        } catch {
          /* ignore */
        }
        chimeRef.current = null;
      }
      clearToastTimers();
      setToasts([]);
      pushToast({ tone: "stop", title: "All sounds stopped" }, 1300);
    },
    [clearToastTimers, getPlayer, pushToast],
  );

  const handleTest = useCallback(
    (payload?: Partial<TestSoundPayload> | null) => {
      const level = clamp(Number(payload?.volume ?? 80), 0, 100);
      if (level > 0) {
        try {
          chimeRef.current?.pause();
          const audio = new Audio(getChimeUrl());
          audio.volume = (level / 100) * 0.7;
          chimeRef.current = audio;
          void audio.play().catch(() => {
            /* autoplay blocked until a gesture — OBS allows it */
          });
        } catch {
          /* ignore */
        }
      }
      pushToast(
        {
          tone: "test",
          title: "Overlay connected",
          subtitle: level > 0 ? "Test tone" : "Muted test",
        },
        2200,
      );
    },
    [pushToast],
  );

  const handleDenied = useCallback(
    (payload: PointsDeniedPayload | null | undefined) => {
      if (!payload || typeof payload !== "object") return;
      const trigger = String(payload.trigger || "!sound").slice(0, 32);
      const label = String(payload.label || "").slice(0, 60);
      const viewer = String(payload.viewer || "Viewer").slice(0, 60);
      const cost = Math.max(0, Math.round(Number(payload.cost) || 0));
      const balance = Math.max(0, Math.round(Number(payload.balance) || 0));
      pushToast(
        {
          tone: "denied",
          title: trigger,
          subtitle: label && label.toLowerCase() !== trigger.toLowerCase() ? label : undefined,
          viewer,
          cost,
          balance,
        },
        3200,
      );
    },
    [pushToast],
  );

  const handleBotMessage = useCallback(
    (payload: BotMessagePayload | null | undefined) => {
      if (!payload || typeof payload !== "object") return;
      const message = String(payload.message ?? "").trim().slice(0, 200);
      if (!message) return;
      const title = String(payload.title || "Chat Bot").slice(0, 40);
      pushToast(
        {
          tone: "bot",
          title,
          subtitle: message,
          viewer: payload.viewer ? String(payload.viewer).slice(0, 60) : undefined,
        },
        3600,
      );
    },
    [pushToast],
  );

  /* ── Realtime Broadcast subscription with automatic reconnection ───────── */
  useEffect(() => {
    if (!key) return;

    const supabase = getSupabaseBrowserClient();
    let live = false;
    let lastLoggedError = "";

    const relay = connectRelayChannel<RealtimeChannel>({
      create: () => {
        const next = supabase.channel(overlayChannelName(key), {
          // Private channel: 0004 RLS policies allow the anonymous overlay to read
          // broadcasts for an existing overlay key, and only the owner to publish.
          config: { private: true, broadcast: { self: false, ack: false } },
        });
        next
          .on("broadcast", { event: OVERLAY_EVENTS.PLAY_SOUND }, (message) => {
            handlePlay(message.payload as PlaySoundPayload);
          })
          .on("broadcast", { event: OVERLAY_EVENTS.STOP_ALL }, (message) => {
            handleStopAll(message.payload as StopAllPayload);
          })
          .on("broadcast", { event: OVERLAY_EVENTS.TEST_SOUND }, (message) => {
            handleTest((message.payload ?? undefined) as TestSoundPayload | undefined);
          })
          .on("broadcast", { event: OVERLAY_EVENTS.CONFIG_CHANGED }, () => {
            void loadConfig();
            scheduleLeaderboardReload();
          })
          .on("broadcast", { event: OVERLAY_EVENTS.POINTS_DENIED }, (message) => {
            handleDenied((message.payload ?? undefined) as PointsDeniedPayload | undefined);
          })
          .on("broadcast", { event: OVERLAY_EVENTS.POINTS_UPDATED }, () => {
            scheduleLeaderboardReload();
          })
          .on("broadcast", { event: OVERLAY_EVENTS.BOT_MESSAGE }, (message) => {
            handleBotMessage((message.payload ?? undefined) as BotMessagePayload | undefined);
          });
        return next;
      },
      dispose: async (channel) => {
        await supabase.removeChannel(channel);
      },
      onStatus: (status) => {
        live = status === "live";
        if (live) {
          lastLoggedError = "";
          // Refresh config on reconnect so edits made while offline are picked up,
          // but skip duplicate fetches on the initial connect right after boot.
          const now = Date.now();
          if (now - lastConfigLoadedAtRef.current > 3000) void loadConfig();
          if (now - lastLeaderboardLoadedAtRef.current > 3000) void loadLeaderboard();
        }
      },
      onError: (status, err) => {
        const detail = err instanceof Error ? err.message : String(err ?? status);
        if (detail !== lastLoggedError) {
          lastLoggedError = detail;
          console.warn(`[ApexBuddy overlay] Realtime ${status}:`, detail);
        }
      },
    });

    const onOnline = () => {
      if (!live) relay.reconnect();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && !live) relay.reconnect();
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      relay.dispose();
    };
  }, [key, handlePlay, handleStopAll, handleTest, handleDenied, handleBotMessage, loadConfig, loadLeaderboard, scheduleLeaderboardReload]);

  /* ── Render ────────────────────────────────────────────────────────────── */

  if (!key) {
    return (
      <OverlayNotice message="missing or invalid overlay key. Copy the full URL from Dashboard → OBS Overlay Setup." />
    );
  }

  if (configState === "invalid") {
    return (
      <OverlayNotice message="this overlay key is no longer active. Copy the latest URL from Dashboard → OBS Overlay Setup, then refresh this source." />
    );
  }

  const showLeaderboard = Boolean(leaderboard?.enabled && leaderboard.entries.length > 0);

  return (
    <div
      data-overlay-root
      className="pointer-events-none fixed inset-0 select-none overflow-hidden bg-transparent"
    >
      {showLeaderboard && leaderboard && <LeaderboardWidget leaderboard={leaderboard} />}

      {toasts.length > 0 && (
        <div className="absolute inset-x-0 bottom-12 flex flex-col-reverse items-center gap-2.5 px-6">
          {toasts.map((toast) => (
            <ToastPill key={toast.id} toast={toast} />
          ))}
        </div>
      )}
    </div>
  );
}

function LeaderboardWidget({ leaderboard }: { leaderboard: OverlayLeaderboard }) {
  return (
    <div
      data-overlay-leaderboard
      className="absolute right-5 top-5 w-[276px] max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-2xl border border-[rgba(255,176,0,0.4)] bg-[rgba(11,12,14,0.94)] shadow-[0_24px_55px_-16px_rgba(0,0,0,0.95),0_0_38px_-14px_rgba(255,176,0,0.42)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[rgba(255,176,0,0.2)] px-4 py-2.5">
        <span className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-volt">
          <Trophy className="h-3.5 w-3.5" strokeWidth={2.4} />
          Loyalty Leaderboard
        </span>
      </div>
      <ol className="space-y-0.5 px-2 py-2">
        {leaderboard.entries.map((entry, index) => (
          <li
            key={`${entry.rank}-${entry.display_name}-${index}`}
            className="flex items-center gap-2.5 rounded-xl px-2 py-1.5"
          >
            <span
              className={cn(
                "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-bold",
                index === 0
                  ? "bg-volt text-obsidian"
                  : index === 1
                    ? "bg-[#d7dce3] text-obsidian"
                    : index === 2
                      ? "bg-[#c98a4b] text-obsidian"
                      : "bg-raised text-muted",
              )}
            >
              {entry.rank}
            </span>
            <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink">
              {entry.display_name}
            </span>
            <span className="shrink-0 font-mono text-[14px] font-bold text-volt">
              {entry.points.toLocaleString("en-US")}
              <span className="ml-1 font-mono text-[9px] font-medium uppercase tracking-[0.12em] text-muted">
                pts
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ToastPill({ toast }: { toast: ToastItem }) {
  const isTest = toast.tone === "test";
  const isStop = toast.tone === "stop";
  const isDenied = toast.tone === "denied";
  const isBot = toast.tone === "bot";

  return (
    <div
      data-toast-tone={toast.tone}
      className={cn(
        "flex items-center gap-3.5 rounded-2xl border bg-[rgba(11,12,14,0.96)] px-5 py-3 shadow-[0_24px_55px_-16px_rgba(0,0,0,0.95),0_0_38px_-12px_rgba(255,176,0,0.5)]",
        isTest || isBot
          ? "border-[rgba(0,229,160,0.6)]"
          : isDenied
            ? "border-[rgba(255,77,94,0.7)]"
            : isStop
              ? "border-[rgba(255,77,94,0.65)]"
              : "border-[rgba(255,176,0,0.65)]",
        toast.leaving ? "animate-toast-out" : "animate-toast-in",
      )}
    >
      <span
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
          isTest || isBot
            ? "bg-mint text-obsidian"
            : isStop || isDenied
              ? "bg-crimson text-[#1a0407]"
              : "bg-volt text-obsidian",
        )}
      >
        {isTest ? (
          <AudioLines className="h-5 w-5" strokeWidth={2.6} />
        ) : isBot ? (
          <MessageSquare className="h-5 w-5" strokeWidth={2.4} />
        ) : isStop ? (
          <Square className="h-4 w-4" fill="currentColor" />
        ) : isDenied ? (
          <Coins className="h-5 w-5" strokeWidth={2.4} />
        ) : (
          <Zap className="h-5 w-5" fill="currentColor" strokeWidth={2.2} />
        )}
      </span>

      <div className="min-w-0 leading-tight">
        <div className="flex items-baseline gap-2.5">
          <span
            className={cn(
              "font-mono font-bold tracking-tight",
              isBot ? "text-[14px] uppercase tracking-[0.14em] text-mint" : "text-[20px]",
              isTest ? "text-mint" : isDenied ? "text-crimson" : isStop ? "text-ink" : !isBot && "text-volt",
            )}
          >
            {toast.title}
          </span>
          {!isBot && toast.subtitle && (
            <span className="max-w-[340px] truncate text-[16px] font-medium text-[#F4F5F7]">
              {toast.subtitle}
            </span>
          )}
        </div>
        <p className={cn("mt-1 text-[13px]", isBot ? "max-w-[440px] text-[#F4F5F7]" : "text-muted")}>
          {isBot ? (
            toast.subtitle
          ) : isStop ? (
            "Stop all received — playback reset."
          ) : isTest ? (
            "Test tone from ApexBuddy · overlay is live"
          ) : isDenied ? (
            <>
              <span className="font-semibold text-[#F4F5F7]">{toast.viewer ?? "Viewer"}</span> needs{" "}
              <span className="font-mono font-semibold text-volt">{toast.cost ?? 0} pts</span> · balance{" "}
              <span className="font-mono font-semibold text-[#F4F5F7]">{toast.balance ?? 0} pts</span>
            </>
          ) : (
            <>
              played for <span className="font-semibold text-[#F4F5F7]">{toast.viewer ?? "Viewer"}</span>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

function OverlayNotice({ message }: { message: string }) {
  return (
    <div className="pointer-events-none fixed inset-0 flex items-center justify-center bg-transparent p-6">
      <div className="max-w-lg rounded-xl border border-[rgba(255,77,94,0.5)] bg-[rgba(11,12,14,0.95)] px-4 py-3 text-center font-mono text-[13px] leading-relaxed text-crimson shadow-[0_20px_50px_-15px_rgba(0,0,0,0.9)]">
        ApexBuddy overlay · {message}
      </div>
    </div>
  );
}
