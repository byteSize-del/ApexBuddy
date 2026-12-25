"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen, RotateCw, Square, Volume2, VolumeX } from "lucide-react";
import { LogoMark } from "@/components/brand/Logo";
import { Fader } from "@/components/ui/Fader";
import { cn, formatCompactNumber } from "@/lib/utils";
import { useDashboard } from "./DashboardProvider";

function initialsOf(value: string): string {
  const words = value
    .replace(/[^a-zA-Z0-9 ]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "AB";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function TopBar({
  sidebarHidden,
  onToggleSidebar,
}: {
  sidebarHidden: boolean;
  onToggleSidebar: () => void;
}) {
  const {
    profile,
    user,
    listener,
    tokenState,
    reconnectYouTube,
    linking,
    linkError,
    masterVolume,
    setMasterVolume,
    muted,
    toggleMute,
    stopAll,
  } = useDashboard();
  const [stopped, setStopped] = useState(false);
  const stoppedTimer = useRef<number | null>(null);

  const isLive = listener.status === "live";
  const channelTitle = profile?.yt_channel_title ?? null;
  const displayName = channelTitle || profile?.full_name || user?.email?.split("@")[0] || "Your channel";
  const avatar = profile?.yt_channel_avatar;
  const initials = initialsOf(displayName);
  const reconnectLabel = tokenState === "expired" ? "Reconnect YouTube" : "Connect YouTube";

  function handleStopAll() {
    stopAll();
    setStopped(true);
    if (stoppedTimer.current) window.clearTimeout(stoppedTimer.current);
    stoppedTimer.current = window.setTimeout(() => setStopped(false), 900);
  }

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-obsidian/85 backdrop-blur-xl">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6 lg:px-8">
        {/* Channel identity + live state */}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={sidebarHidden ? "Show sidebar" : "Hide sidebar"}
            aria-expanded={!sidebarHidden}
            aria-controls="dashboard-sidebar"
            title={sidebarHidden ? "Show sidebar" : "Hide sidebar"}
            className={cn(
              "hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition active:translate-y-px lg:inline-flex",
              sidebarHidden
                ? "border-volt/40 bg-volt/10 text-volt hover:bg-volt/20"
                : "border-line bg-surface/80 text-muted hover:border-line-strong hover:bg-raised hover:text-ink",
            )}
          >
            {sidebarHidden ? (
              <PanelLeftOpen className="h-[18px] w-[18px]" />
            ) : (
              <PanelLeftClose className="h-[18px] w-[18px]" />
            )}
          </button>

          <Link href="/dashboard" className="shrink-0 lg:hidden" aria-label="ApexBuddy dashboard">
            <LogoMark size={32} />
          </Link>

          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatar}
              alt=""
              width={40}
              height={40}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="hidden h-10 w-10 shrink-0 rounded-full border border-line-strong bg-raised object-cover sm:block"
            />
          ) : (
            <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line-strong bg-raised text-xs font-bold text-volt sm:flex">
              {initials}
            </span>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="truncate text-sm font-semibold text-ink">{displayName}</p>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.14em]",
                  isLive ? "border-mint/35 bg-mint/10 text-mint" : "border-line bg-raised text-muted",
                )}
              >
                {isLive ? (
                  <>
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="animate-live-ping absolute inline-flex h-full w-full rounded-full bg-mint" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-mint" />
                    </span>
                    Live
                  </>
                ) : (
                  <>
                    <span className="h-1.5 w-1.5 rounded-full bg-muted/60" />
                    Offline
                  </>
                )}
              </span>
            </div>
            <p className="truncate font-mono text-[10px] text-muted">
              {linking
                ? "Syncing channel…"
                : channelTitle
                  ? `Linked YouTube channel${
                      profile?.yt_subscriber_count != null
                        ? ` · ${formatCompactNumber(profile.yt_subscriber_count)} subs`
                        : ""
                    }`
                  : "YouTube channel not linked"}
            </p>
          </div>

          {tokenState !== "fresh" && (
            <button
              type="button"
              onClick={reconnectYouTube}
              disabled={linking}
              title={linkError ?? "Refresh your Google YouTube access (read-only)"}
              className="ml-1 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-volt/40 bg-volt/10 px-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-volt transition hover:bg-volt/20 disabled:opacity-60"
            >
              <RotateCw className={cn("h-3 w-3", linking && "animate-spin")} />
              <span className="hidden sm:inline">{reconnectLabel}</span>
            </button>
          )}
        </div>

        {/* Master mixer + panic button */}
        <div className="flex w-full items-center gap-2 sm:w-auto sm:gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-surface/80 px-2.5 py-1.5 sm:flex-none">
            {muted ? (
              <VolumeX className="h-4 w-4 shrink-0 text-crimson" />
            ) : (
              <Volume2 className="h-4 w-4 shrink-0 text-volt" />
            )}
            <Fader
              value={masterVolume}
              onChange={setMasterVolume}
              accent={muted ? "crimson" : "volt"}
              ariaLabel="Master volume"
              className="w-24 sm:w-32"
            />
            <span
              className={cn(
                "w-10 shrink-0 text-right font-mono text-[11px] font-semibold",
                muted ? "text-crimson" : "text-ink",
              )}
            >
              {muted ? "MUTE" : `${masterVolume}%`}
            </span>
          </div>

          <button
            type="button"
            onClick={toggleMute}
            aria-pressed={muted}
            title={muted ? "Unmute all sounds" : "Mute all sounds (listener keeps running)"}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition active:translate-y-px",
              muted
                ? "border-crimson/50 bg-crimson/15 text-crimson"
                : "border-line-strong bg-raised text-ink hover:border-muted/60",
            )}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span className="hidden md:inline">{muted ? "Muted" : "Mute"}</span>
          </button>

          <button
            type="button"
            onClick={handleStopAll}
            title="Stop every sound on the deck and in OBS"
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] transition active:translate-y-px",
              stopped
                ? "bg-ink text-obsidian"
                : "bg-crimson text-[#1a0407] shadow-[0_8px_24px_-10px_rgba(255,77,94,0.85)] hover:brightness-110",
            )}
          >
            <Square className="h-3.5 w-3.5" fill="currentColor" />
            {stopped ? "Stopped" : "Stop All"}
          </button>
        </div>
      </div>
    </header>
  );
}
