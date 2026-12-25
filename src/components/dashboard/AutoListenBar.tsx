"use client";

import { useState, type FormEvent } from "react";
import { ExternalLink, Link2, Loader2, RotateCw, X } from "lucide-react";
import { Toggle } from "@/components/ui/Toggle";
import { cn } from "@/lib/utils";
import { useDashboard } from "./DashboardProvider";

/**
 * Compact 1-row auto-listen toggle replacing the heavy YouTube Live Listener card.
 * Auto-detects the streamer's active broadcast every 60s when toggled on; exposes a
 * tiny inline manual URL input only if the streamer expands it.
 */
export function AutoListenBar() {
  const { listener, autoListen, setAutoListen, tokenState, reconnectYouTube } = useDashboard();
  const [showManual, setShowManual] = useState(false);
  const [manualInput, setManualInput] = useState("");
  const [manualBusy, setManualBusy] = useState(false);

  const tokenFresh = tokenState === "fresh";
  const { status, broadcast, error, mode, running } = listener;

  const dotClass =
    status === "live"
      ? "bg-mint shadow-[0_0_8px_rgba(0,229,160,0.8)]"
      : status === "searching" || status === "connecting"
        ? "animate-soft-pulse bg-volt"
        : status === "error" || status === "auth"
          ? "bg-crimson"
          : "bg-muted/60";

  const statusText = !tokenFresh
    ? tokenState === "expired"
      ? "YouTube access expired — reconnect to resume auto-listen"
      : "Connect YouTube to auto-listen for live chat"
    : status === "live" && broadcast
      ? broadcast.title
      : status === "searching"
        ? "Auto-listen on · checking for live every 60s"
        : status === "connecting"
          ? "Connecting to live chat…"
          : status === "auth"
            ? "YouTube access expired — reconnect to resume"
            : status === "error"
              ? error || "Listener error — retrying automatically"
              : autoListen
                ? "Auto-listen starting…"
                : "Auto-listen paused";

  async function handleManualSubmit(event: FormEvent) {
    event.preventDefault();
    const value = manualInput.trim();
    if (!value || manualBusy) return;
    if (!tokenFresh) {
      reconnectYouTube();
      return;
    }
    setManualBusy(true);
    try {
      const ok = await listener.startManual(value);
      if (ok) {
        setManualInput("");
        setShowManual(false);
      }
    } finally {
      setManualBusy(false);
    }
  }

  return (
    <div className="panel px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className={cn("h-2 w-2 shrink-0 rounded-full", dotClass)} />
          <p className="min-w-0 truncate text-[13px] font-medium text-ink" title={statusText}>
            {status === "live" && (
              <span className="mr-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-mint">
                Live
              </span>
            )}
            <span className={cn(status === "live" ? "text-ink" : "text-muted")}>{statusText}</span>
          </p>
          {status === "live" && broadcast && (
            <a
              href={`https://www.youtube.com/watch?v=${broadcast.videoId}`}
              target="_blank"
              rel="noreferrer noopener"
              aria-label="Open livestream on YouTube"
              className="shrink-0 text-muted transition hover:text-mint"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {!tokenFresh ? (
            <button
              type="button"
              onClick={reconnectYouTube}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-volt px-3 text-xs font-bold text-obsidian transition hover:bg-volt-soft"
            >
              <RotateCw className="h-3 w-3" />
              {tokenState === "expired" ? "Reconnect" : "Connect"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowManual((open) => !open)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition",
                showManual
                  ? "border-volt/50 bg-volt/10 text-volt"
                  : "border-line bg-obsidian/60 text-muted hover:border-line-strong hover:text-ink",
              )}
            >
              <Link2 className="h-3 w-3" />
              {showManual ? "Hide URL" : "Manual URL"}
            </button>
          )}

          <div className="flex items-center gap-2 border-l border-line pl-3">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              Auto-listen
            </span>
            <Toggle
              checked={autoListen}
              onChange={setAutoListen}
              label="Auto-start YouTube live chat listener"
              size="sm"
            />
          </div>
        </div>
      </div>

      {showManual && tokenFresh && (
        <form onSubmit={(e) => void handleManualSubmit(e)} className="mt-3 flex flex-col gap-2 border-t border-line/70 pt-3 sm:flex-row">
          <input
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="https://youtube.com/live/… or 11-char Video ID"
            aria-label="Manual livestream URL or video ID"
            autoComplete="off"
            spellCheck={false}
            className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-obsidian/70 px-3 font-mono text-[12px] text-ink placeholder:font-sans placeholder:text-muted/75 focus:border-volt/60 focus:outline-none"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={!manualInput.trim() || manualBusy}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-volt px-3.5 text-xs font-bold text-obsidian transition hover:bg-volt-soft disabled:opacity-45"
            >
              {manualBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Connect
            </button>
            {mode === "manual" && running && (
              <button
                type="button"
                onClick={() => {
                  listener.startAuto();
                  setShowManual(false);
                }}
                className="inline-flex h-9 shrink-0 items-center rounded-lg border border-line bg-raised px-3 text-xs font-semibold text-muted transition hover:text-ink"
              >
                Back to auto
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowManual(false)}
              aria-label="Close manual URL input"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-raised text-muted transition hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {error && <p className="text-[11px] text-crimson sm:self-center">{error}</p>}
        </form>
      )}
    </div>
  );
}
