"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Coins, Play, Volume2 } from "lucide-react";
import { Fader } from "@/components/ui/Fader";
import { categoryMeta } from "@/lib/constants";
import { formatPoints } from "@/lib/points";
import type { Command } from "@/lib/types";
import { cn, formatCountdown } from "@/lib/utils";
import { useCooldownDeadlines, useCooldownNow, useDashboardActions } from "./DashboardProvider";

const COOLDOWN_RING_LENGTH = 2 * Math.PI * 9;

/** Tactile soundboard key: depresses on press, shows cooldown ring + quick volume fader. */
export const PadButton = memo(function PadButton({ command }: { command: Command }) {
  const { triggerManual, updateCommand, preloadPad } = useDashboardActions();

  const [pressed, setPressed] = useState(false);
  const [volume, setVolume] = useState(command.volume);
  const pressTimer = useRef<number | null>(null);
  const volumeTimer = useRef<number | null>(null);
  const pendingVolume = useRef(command.volume);

  // Keep the local fader in sync when the command changes elsewhere (modal, DB refresh).
  useEffect(() => {
    setVolume(command.volume);
    pendingVolume.current = command.volume;
  }, [command.volume]);

  useEffect(() => {
    return () => {
      if (pressTimer.current) window.clearTimeout(pressTimer.current);
      if (volumeTimer.current) window.clearTimeout(volumeTimer.current);
    };
  }, []);

  const meta = categoryMeta(command.category);

  function handlePlay() {
    setPressed(true);
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => setPressed(false), 240);
    void triggerManual(command);
  }

  function handleVolume(next: number) {
    setVolume(next);
    pendingVolume.current = next;
    if (volumeTimer.current) window.clearTimeout(volumeTimer.current);
    volumeTimer.current = window.setTimeout(() => {
      const value = pendingVolume.current;
      if (value === command.volume) return;
      void updateCommand(command.id, { volume: value }).catch((err: unknown) => {
        console.warn("[ApexBuddy] Could not update pad volume:", err);
        setVolume(command.volume);
        pendingVolume.current = command.volume;
      });
    }, 350);
  }

  return (
    <div className="pad group" data-category={command.category} data-pressed={pressed}>
      <button
        type="button"
        onClick={handlePlay}
        onPointerEnter={() => preloadPad(command.id, command.audio_url)}
        onFocus={() => preloadPad(command.id, command.audio_url)}
        onPointerDown={() => setPressed(true)}
        onPointerUp={() => {
          if (pressTimer.current) window.clearTimeout(pressTimer.current);
          pressTimer.current = window.setTimeout(() => setPressed(false), 180);
        }}
        onPointerLeave={() => setPressed(false)}
        onPointerCancel={() => setPressed(false)}
        aria-label={`Play ${command.trigger}: ${command.label || command.trigger}`}
        className="flex w-full flex-1 flex-col rounded-t-2xl px-4 pb-3 pt-4 text-left focus-visible:outline-none"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <span className={cn("h-2 w-2 shrink-0 rounded-full", meta.dot)} />
            <span className={cn("truncate font-mono text-[10px] font-semibold uppercase tracking-[0.18em]", meta.text)}>
              {command.category}
            </span>
          </span>
          <span className="shrink-0 font-mono text-[15px] font-bold tracking-tight text-ink transition-colors group-hover:text-volt">
            {command.trigger}
          </span>
        </div>

        <p className="mt-3 line-clamp-2 min-h-[3.2rem] text-[17px] font-semibold leading-snug tracking-[-0.01em] text-ink">
          {command.label || command.trigger}
        </p>

        <div className="mt-1.5 flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            <span className="inline-flex items-center gap-1.5 truncate font-mono text-[10px] uppercase tracking-[0.1em] text-muted">
              <Play className="h-3 w-3 shrink-0 text-muted" fill="currentColor" />
              {command.play_count.toLocaleString()} play{command.play_count === 1 ? "" : "s"}
            </span>
            {(command.point_cost ?? 0) > 0 && (
              <span
                className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] font-bold text-volt"
                title={`${formatPoints(command.point_cost)} loyalty points per chat redemption (free from the deck)`}
              >
                <Coins className="h-3 w-3" />
                {formatPoints(command.point_cost)}
              </span>
            )}
          </span>

          <PadCooldownBadge commandId={command.id} cooldownSec={command.cooldown_sec} />
        </div>
      </button>

      {/* Quick volume bar (calmer at rest, full contrast on hover/focus) */}
      <div className="flex items-center gap-2 border-t border-white/[0.05] px-4 py-2.5 opacity-75 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <Volume2 className="h-3.5 w-3.5 shrink-0 text-muted" />
        <Fader
          value={volume}
          onChange={handleVolume}
          ariaLabel={`Volume for ${command.trigger}`}
          className="flex-1"
        />
        <span className="w-8 shrink-0 text-right font-mono text-[10px] font-semibold tabular-nums text-muted">
          {Math.round(volume)}%
        </span>
      </div>
    </div>
  );
});

function ReadyBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-mint">
      <span className="h-1.5 w-1.5 rounded-full bg-mint shadow-[0_0_8px_rgba(0,229,160,0.8)]" />
      Ready
    </span>
  );
}

/** Subscribes to deadlines only; mounts the 10Hz countdown consumer strictly while a deadline exists. */
function PadCooldownBadge({ commandId, cooldownSec }: { commandId: string; cooldownSec: number }) {
  const cooldownUntil = useCooldownDeadlines();
  const until = cooldownUntil[commandId] ?? 0;
  if (until <= 0) return <ReadyBadge />;
  return <PadCooldownCountdown until={until} totalMs={Math.max(1, cooldownSec * 1000)} />;
}

function PadCooldownCountdown({ until, totalMs }: { until: number; totalMs: number }) {
  const now = useCooldownNow();
  // Clamp to totalMs so the first frame before the ticker fires never flashes an epoch offset.
  const remaining = until > now ? Math.min(totalMs, until - now) : 0;
  if (remaining <= 0) return <ReadyBadge />;
  const ratio = Math.min(1, remaining / totalMs);
  return (
    <span className="inline-flex items-center gap-1.5 text-crimson">
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] -rotate-90" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="none" stroke="var(--line-strong)" strokeWidth="3" />
        <circle
          cx="12"
          cy="12"
          r="9"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={COOLDOWN_RING_LENGTH}
          strokeDashoffset={COOLDOWN_RING_LENGTH * (1 - ratio)}
          className="transition-[stroke-dashoffset] duration-100 ease-linear"
        />
      </svg>
      <span className="font-mono text-[11px] font-bold tabular-nums">{formatCountdown(remaining)}</span>
    </span>
  );
}
