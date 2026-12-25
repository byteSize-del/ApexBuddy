"use client";

import { memo, useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  Clock,
  Coins,
  ExternalLink,
  Link2,
  Loader2,
  Play,
  Power,
  Radio,
  RotateCw,
  Square,
} from "lucide-react";
import type { FeedItem, ListenerStatus, TriggerStatus } from "@/lib/types";
import { cn, formatTimeAgo } from "@/lib/utils";
import { useDashboard, useDashboardFeed } from "./DashboardProvider";

const STATUS_PILL: Record<ListenerStatus, string> = {
  idle: "border-line bg-raised text-muted",
  searching: "border-volt/40 bg-volt/10 text-volt",
  connecting: "border-volt/40 bg-volt/10 text-volt",
  live: "border-mint/40 bg-mint/10 text-mint",
  error: "border-crimson/40 bg-crimson/10 text-crimson",
  auth: "border-volt/40 bg-volt/10 text-volt",
};

export function ListenerCard() {
  const {
    listener,
    tokenState,
    reconnectYouTube,
    linkError,
    globalCooldownSec,
    viewerCooldownSec,
  } = useDashboard();
  const { feed, clearFeed } = useDashboardFeed();
  const [manualInput, setManualInput] = useState("");
  const [manualBusy, setManualBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const hasFeed = feed.length > 0;

  useEffect(() => {
    if (!hasFeed) return;
    setNowMs(Date.now());
    let id: number | null = null;
    const start = () => {
      if (id !== null || document.visibilityState === "hidden") return;
      id = window.setInterval(() => setNowMs(Date.now()), 10_000);
    };
    const stop = () => {
      if (id !== null) {
        window.clearInterval(id);
        id = null;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        setNowMs(Date.now());
        start();
      } else {
        stop();
      }
    };
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [hasFeed]);

  const { running, status, mode, broadcast, error } = listener;
  const tokenFresh = tokenState === "fresh";

  const pillLabel =
    status === "idle"
      ? "Idle"
      : status === "searching"
        ? "Searching for live"
        : status === "connecting"
          ? "Connecting"
          : status === "live"
            ? "Live · listening"
            : status === "auth"
              ? "Reconnect needed"
              : running
                ? "Retrying"
                : "Listener error";

  const pillPulse = status === "live" || status === "searching" || status === "connecting";

  async function handleManualSubmit(event: FormEvent) {
    event.preventDefault();
    const value = manualInput.trim();
    if (!value || manualBusy) return;
    if (!tokenFresh) {
      await reconnectYouTube();
      return;
    }
    setManualBusy(true);
    try {
      await listener.startManual(value);
    } finally {
      setManualBusy(false);
    }
  }

  const showErrorInForm = Boolean(error) && status !== "error" && status !== "auth";

  return (
    <section className="panel overflow-hidden">
      {/* Card header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-volt/25 bg-volt/10 text-volt">
            <Radio className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold tracking-tight">YouTube Live Listener</h2>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.14em]",
                  STATUS_PILL[status],
                )}
              >
                <span className="relative flex h-1.5 w-1.5">
                  {pillPulse && <span className="animate-live-ping absolute inline-flex h-full w-full rounded-full bg-current" />}
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" />
                </span>
                {pillLabel}
              </span>
            </div>
            <p className="mt-0.5 text-[13px] text-muted">
              Auto-detects your active stream and reads <span className="font-mono text-ink/85">!commands</span> from chat.
            </p>
          </div>
        </div>

        {running ? (
          <button
            type="button"
            onClick={listener.stop}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-crimson/45 bg-crimson/10 px-4 text-sm font-semibold text-crimson transition hover:bg-crimson/15 active:translate-y-px"
          >
            <Square className="h-3.5 w-3.5" fill="currentColor" />
            Stop Listener
          </button>
        ) : (
          <button
            type="button"
            onClick={listener.startAuto}
            disabled={!tokenFresh}
            title={!tokenFresh ? "Connect YouTube first" : "Detect your active livestream and start listening to chat"}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-volt px-4 text-sm font-bold text-obsidian shadow-[0_10px_26px_-12px_rgba(255,176,0,0.8)] transition hover:bg-volt-soft active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
          >
            <Play className="h-3.5 w-3.5" fill="currentColor" />
            Start Chat Listener
          </button>
        )}
      </div>

      {/* Token expiry / missing scope prompt */}
      {!tokenFresh && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-volt/20 bg-volt/[0.05] px-5 py-3 sm:px-6">
          <div className="flex min-w-0 items-start gap-2.5 text-[13px] leading-relaxed text-volt/90">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              {tokenState === "expired"
                ? "YouTube access expired (~1 hr token limit). Reconnect to keep listening — your deck and overlay stay intact."
                : "Connect YouTube to auto-detect your stream, read live chat, and send optional bot replies."}
            </p>
          </div>
          <button
            type="button"
            onClick={reconnectYouTube}
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-xl bg-volt px-3.5 text-xs font-bold text-obsidian transition hover:bg-volt-soft active:translate-y-px"
          >
            <RotateCw className="h-3.5 w-3.5" />
            {tokenState === "expired" ? "Reconnect YouTube" : "Connect YouTube"}
          </button>
        </div>
      )}

      <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[1.08fr_0.92fr]">
        {/* LEFT: state + manual override */}
        <div className="min-w-0 space-y-4">
          <StatusBlock
            status={status}
            running={running}
            mode={mode}
            broadcast={broadcast}
            error={error}
            onReconnect={reconnectYouTube}
          />

          <div className="rounded-xl border border-line bg-obsidian/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="manual-video" className="label-caps">
                Manual livestream override
              </label>
              {mode === "manual" && running && (
                <span className="rounded-full border border-volt/40 bg-volt/10 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-volt">
                  Manual video
                </span>
              )}
            </div>
            <p className="mt-1.5 text-[12px] text-muted">
              Can’t auto-detect? Paste a live URL or 11-character video ID.
            </p>

            <form onSubmit={handleManualSubmit} className="mt-3 flex flex-col gap-2 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  id="manual-video"
                  value={manualInput}
                  onChange={(event) => setManualInput(event.target.value)}
                  placeholder="https://youtube.com/live/… or Video ID"
                  autoComplete="off"
                  spellCheck={false}
                  className="h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-3 font-mono text-[12px] text-ink placeholder:font-sans placeholder:text-muted/80 focus:border-volt/60 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!manualInput.trim() || manualBusy || !tokenFresh}
                title={!tokenFresh ? "Connect YouTube first" : "Use this livestream's chat"}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-volt/60 hover:text-volt active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45"
              >
                {manualBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" fill="currentColor" />
                )}
                Use Video
              </button>
            </form>

            {mode === "manual" && running && (
              <button
                type="button"
                onClick={() => {
                  setManualInput("");
                  listener.startAuto();
                }}
                className="mt-3 text-xs font-medium text-muted underline-offset-4 transition hover:text-ink hover:underline"
              >
                Switch back to auto-detect
              </button>
            )}

            {showErrorInForm && <p className="mt-2.5 text-xs leading-relaxed text-crimson">{error}</p>}
            {!tokenFresh && !error && (
              <p className="mt-2.5 text-[11px] text-muted">
                {linkError ?? "Reconnect YouTube above to enable the manual override."}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-muted">
            <span className="rounded-md border border-line/80 bg-obsidian/50 px-2 py-1">
              global {globalCooldownSec > 0 ? `${globalCooldownSec}s` : "off"}
            </span>
            {viewerCooldownSec > 0 && (
              <span className="rounded-md border border-line/80 bg-obsidian/50 px-2 py-1">
                viewer-wide {viewerCooldownSec}s
              </span>
            )}
            <span className="rounded-md border border-line/80 bg-obsidian/50 px-2 py-1">
              manual clicks free
            </span>
            <span className="rounded-md border border-line/80 bg-obsidian/50 px-2 py-1">
              skips chat backlog
            </span>
          </div>
        </div>

        {/* RIGHT: live feed */}
        <FeedPanel feed={feed} nowMs={nowMs} onClear={clearFeed} />
      </div>
    </section>
  );
}

const StatusBlock = memo(function StatusBlock({
  status,
  running,
  mode,
  broadcast,
  error,
  onReconnect,
}: {
  status: ListenerStatus;
  running: boolean;
  mode: "auto" | "manual";
  broadcast: { videoId: string; title: string; liveChatId: string } | null;
  error: string | null;
  onReconnect: () => void;
}) {
  if (status === "live" && broadcast) {
    return (
      <div className="rounded-xl border border-mint/30 bg-mint/[0.045] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="relative mt-1 flex h-2.5 w-2.5 shrink-0">
              <span className="animate-live-ping absolute inline-flex h-full w-full rounded-full bg-mint" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-mint" />
            </span>
            <div className="min-w-0">
              <p className="label-caps text-mint">Listening to live chat</p>
              <h3 className="mt-1.5 line-clamp-1 text-[15px] font-semibold text-ink" title={broadcast.title}>
                {broadcast.title}
              </h3>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10px] text-muted">
                <span>video {broadcast.videoId}</span>
                <span className="text-line-strong">/</span>
                <span>{mode === "manual" ? "manual override" : "auto-detected"}</span>
              </p>
            </div>
          </div>
          <a
            href={`https://www.youtube.com/watch?v=${broadcast.videoId}`}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line-strong bg-obsidian/60 px-2.5 text-[11px] font-semibold text-ink transition hover:border-mint/50 hover:text-mint"
          >
            Open
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    );
  }

  if (status === "searching") {
    return (
      <div className="rounded-xl border border-volt/25 bg-volt/[0.04] p-4">
        <div className="flex items-start gap-3">
          <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-volt" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Hunting for your livestream…</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              No active broadcast on your channel yet. ApexBuddy checks YouTube every 15 seconds — go live in
              YouTube Studio, or paste a Video ID in the manual override.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (status === "connecting") {
    return (
      <div className="rounded-xl border border-volt/25 bg-volt/[0.04] p-4">
        <div className="flex items-start gap-3">
          <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-volt" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Resolving live chat…</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              Reading the active chat ID for the video you provided, then subscribing to new messages.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (status === "auth") {
    return (
      <div className="rounded-xl border border-volt/30 bg-volt/[0.05] p-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-volt" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">YouTube access expired</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              {error ?? "Reconnect YouTube to keep listening. Your deck and OBS overlay stay untouched."}
            </p>
            <button
              type="button"
              onClick={onReconnect}
              className="mt-3 inline-flex h-9 items-center gap-2 rounded-xl bg-volt px-3.5 text-xs font-bold text-obsidian transition hover:bg-volt-soft"
            >
              <RotateCw className="h-3.5 w-3.5" />
              Reconnect YouTube
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="rounded-xl border border-crimson/35 bg-crimson/[0.05] p-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-crimson" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">
              {running ? "YouTube hiccup — retrying automatically…" : "Listener stopped on an error"}
            </p>
            <p className="mt-1 break-words text-[12px] leading-relaxed text-muted">
              {error ?? "Something interrupted the chat listener."}
            </p>
            {running && (
              <p className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-crimson/90">
                Backing off · retrying
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-line bg-obsidian/60 p-4">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-raised text-muted">
          <Power className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">Listener is off</p>
            <p className="mt-1 text-[12px] text-muted">
              Nothing polls yet — press <span className="text-ink/85">Start Chat Listener</span> when you go live.
            </p>
        </div>
      </div>
    </div>
  );
});

const FeedPanel = memo(function FeedPanel({
  feed,
  nowMs,
  onClear,
}: {
  feed: FeedItem[];
  nowMs: number;
  onClear: () => void;
}) {
  return (
    <div className="flex min-h-[280px] min-w-0 flex-col rounded-xl border border-line bg-obsidian/60">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <Activity className="h-3.5 w-3.5 text-volt" />
          <span className="label-caps">Trigger feed</span>
          {feed.length > 0 && (
            <span className="rounded-full bg-raised px-1.5 py-0.5 font-mono text-[9px] text-muted">
              {feed.length}
            </span>
          )}
        </div>
        {feed.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="text-[11px] font-medium text-muted transition hover:text-ink"
          >
            Clear feed
          </button>
        )}
      </div>

      <div className="max-h-[318px] min-h-[232px] flex-1 space-y-1.5 overflow-y-auto p-2.5">
        {feed.length === 0 ? (
          <div className="flex h-full min-h-[212px] flex-col items-center justify-center px-4 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface text-muted">
              <Radio className="h-4 w-4" />
            </span>
            <p className="mt-3 text-[13px] font-semibold text-ink/85">Waiting for triggers…</p>
            <p className="mt-1 max-w-[230px] text-[12px] leading-relaxed text-muted">
              Type a command like{" "}
              <span className="font-mono text-volt">!airhorn</span> in your live chat, or tap a pad on the
              deck.
            </p>
          </div>
        ) : (
          feed.map((item) => {
            const visual = feedVisual(item.status);
            const StatusIcon = visual.icon;
            return (
              <div
                key={item.id}
                className="animate-feed-in flex items-center gap-2.5 rounded-lg border border-line/70 bg-surface/70 px-2.5 py-2"
              >
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border",
                    visual.box,
                  )}
                >
                  <StatusIcon className="h-3.5 w-3.5" strokeWidth={visual.strokeWidth} />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className={cn("truncate font-mono text-[12px] font-bold", visual.trigger)}>
                      {item.trigger}
                    </span>
                    <span className="shrink-0 rounded border border-line bg-obsidian/70 px-1 py-px font-mono text-[8px] uppercase tracking-[0.12em] text-muted">
                      {item.source === "youtube_chat" ? "Chat" : "Deck"}
                    </span>
                  </div>
                  <p className="truncate text-[11px] text-muted">
                    <span className="text-ink/75">{item.viewer}</span>
                    {item.label && item.label !== item.trigger ? ` · ${item.label}` : ""}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p className={cn("font-mono text-[9px] font-semibold uppercase tracking-[0.12em]", visual.labelTone)}>
                    {visual.label}
                  </p>
                  {item.detail && (
                    <p
                      className="mt-0.5 max-w-[128px] truncate font-mono text-[9px] text-muted"
                      title={item.detail}
                    >
                      {item.detail}
                    </p>
                  )}
                  <p className="mt-0.5 font-mono text-[9px] text-muted">{formatTimeAgo(item.createdAt, nowMs)}</p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});

function feedVisual(status: TriggerStatus): {
  icon: typeof Check;
  label: string;
  box: string;
  trigger: string;
  labelTone: string;
  strokeWidth: number;
} {
  if (status === "played") {
    return {
      icon: Check,
      label: "Played",
      box: "border-mint/30 bg-mint/10 text-mint",
      trigger: "text-volt",
      labelTone: "text-mint",
      strokeWidth: 3,
    };
  }
  if (status === "insufficient_points") {
    return {
      icon: Coins,
      label: "Needs pts",
      box: "border-volt/30 bg-volt/10 text-volt",
      trigger: "text-ink/70",
      labelTone: "text-volt",
      strokeWidth: 2.2,
    };
  }
  return {
    icon: Clock,
    label: "Cooldown",
    box: "border-crimson/30 bg-crimson/10 text-crimson",
    trigger: "text-ink/70",
    labelTone: "text-crimson",
    strokeWidth: 2.2,
  };
}
