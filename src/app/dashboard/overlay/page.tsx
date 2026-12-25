"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  AudioLines,
  Check,
  Info,
  KeyRound,
  Loader2,
  MonitorPlay,
  RefreshCw,
  ShieldCheck,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardProvider";
import { CopyButton } from "@/components/ui/CopyButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useOverlayUrl } from "@/hooks/useOverlayUrl";
import { cn } from "@/lib/utils";

type TestTone = "idle" | "sending" | "sent";

interface TestFeedback {
  tone: "ok" | "warn";
  message: string;
}

export default function OverlaySetupPage() {
  const { overlayKey, regenerateOverlayKey, broadcastStatus, testOverlay, muted, commands } =
    useDashboard();
  const overlayUrl = useOverlayUrl(overlayKey);

  const [testState, setTestState] = useState<TestTone>("idle");
  const [feedback, setFeedback] = useState<TestFeedback | null>(null);
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenBusy, setRegenBusy] = useState(false);
  const [regenError, setRegenError] = useState<string | null>(null);
  const [rotatedAt, setRotatedAt] = useState<number | null>(null);
  const [showKey, setShowKey] = useState(false);
  const testTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (testTimer.current) window.clearTimeout(testTimer.current);
    };
  }, []);

  const relayLive = broadcastStatus === "live";
  const relayLabel =
    broadcastStatus === "live" ? "Relay live" : broadcastStatus === "connecting" ? "Relay linking…" : "Relay offline";

  async function handleTest() {
    if (testState === "sending") return;
    setTestState("sending");
    setFeedback(null);
    const liveWhenSent = broadcastStatus === "live";
    try {
      await testOverlay();
      if (testTimer.current) window.clearTimeout(testTimer.current);
      if (!liveWhenSent) {
        setFeedback({
          tone: "warn",
          message: `Test fired, but the Realtime relay is ${broadcastStatus}. OBS won’t hear it until the relay reconnects — give it a second, then test again.`,
        });
      } else if (muted) {
        setFeedback({
          tone: "warn",
          message:
            "Test sent. Master mute is ON, so OBS shows the “Overlay connected” toast silently — unmute to hear the chime.",
        });
      } else {
        setFeedback({
          tone: "ok",
          message:
            "Test tone sent to OBS. You should hear the chime in your stream audio and see an “Overlay connected” toast on the overlay.",
        });
      }
      setTestState("sent");
      testTimer.current = window.setTimeout(() => {
        setTestState("idle");
        setFeedback(null);
      }, 6500);
    } catch (err) {
      console.error("[ApexBuddy] test sound failed:", err);
      setFeedback({
        tone: "warn",
        message: "Could not send the test tone. Check your connection and try again.",
      });
      setTestState("idle");
    }
  }

  async function handleRegenerate() {
    if (regenBusy) return;
    setRegenBusy(true);
    setRegenError(null);
    try {
      const next = await regenerateOverlayKey();
      if (!next) throw new Error("Could not rotate the overlay key. Try again.");
      setRegenOpen(false);
      setRotatedAt(Date.now());
    } catch (err) {
      setRegenError(err instanceof Error ? err.message : "Could not rotate the overlay key.");
    } finally {
      setRegenBusy(false);
    }
  }

  const enabledCount = commands.filter((c) => c.enabled).length;

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-caps text-volt">OBS Overlay Setup</p>
          <h1 className="mt-2 text-2xl font-bold tracking-[-0.02em] sm:text-[28px]">
            Beam sounds into OBS
          </h1>
          <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
            One transparent Browser Source is all OBS needs. It sits quietly on top of your scene, listens on
            your private realtime channel, and shows a toast whenever a sound fires.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em]",
              relayLive
                ? "border-mint/40 bg-mint/10 text-mint"
                : broadcastStatus === "connecting"
                  ? "border-volt/40 bg-volt/10 text-volt"
                  : "border-crimson/40 bg-crimson/10 text-crimson",
            )}
          >
            <span className={cn("led bg-current", !relayLive && "animate-soft-pulse")} />
            {relayLabel}
          </span>
        </div>
      </div>

      {rotatedAt && (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-mint/35 bg-mint/[0.06] px-4 py-3">
          <div className="flex min-w-0 items-start gap-2.5 text-[13px] leading-relaxed text-ink">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-mint" />
            <p>
              <span className="font-semibold text-mint">Overlay key rotated.</span> Every old overlay URL is
              now dead. Copy the new URL below, then right-click your Browser Source in OBS →{" "}
              <span className="font-semibold">Refresh</span> (or paste the new URL) so it reconnects.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRotatedAt(null)}
            aria-label="Dismiss notice"
            className="shrink-0 text-muted transition hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        {/* ── LEFT COLUMN: URL, key, relay / test ─────────────────────────── */}
        <div className="min-w-0 space-y-6">
          {/* Private URL */}
          <section className="panel overflow-hidden">
            <div className="flex items-center gap-3 border-b border-line px-5 py-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-volt/25 bg-volt/10 text-volt">
                <MonitorPlay className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-tight">Your private overlay URL</h2>
                <p className="text-[12px] text-muted">
                  Treat it like a password — anyone with this link can watch your overlay.
                </p>
              </div>
            </div>

            <div className="space-y-4 p-5">
              <div>
                <label htmlFor="overlay-url" className="label-caps mb-2 block">
                  Browser Source URL
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="overlay-url"
                    readOnly
                    value={overlayUrl || "Preparing your overlay URL…"}
                    onFocus={(event) => event.currentTarget.select()}
                    spellCheck={false}
                    aria-label="OBS Browser Source URL"
                    className="h-11 min-w-0 flex-1 select-all truncate rounded-xl border border-line bg-obsidian/70 px-3 font-mono text-[12px] text-ink focus:border-volt/60 focus:outline-none"
                  />
                  <CopyButton
                    text={overlayUrl}
                    label="Copy URL"
                    copiedLabel="URL copied!"
                    disabled={!overlayUrl}
                    size="lg"
                    tone="volt"
                    className="shrink-0"
                  />
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-muted">
                  The URL includes your secret overlay key (a UUID). The browser overlay never touches your
                  account tables — it only asks Supabase for a sanitized sound list via the{" "}
                  <code className="font-mono text-ink/80">get_overlay_config</code> function.
                </p>
              </div>

              {/* Overlay key + regenerate */}
              <div className="rounded-xl border border-line bg-obsidian/50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="label-caps">Overlay key</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowKey((value) => !value)}
                      className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-line bg-surface px-2 text-[11px] font-medium text-muted transition hover:border-line-strong hover:text-ink"
                    >
                      {showKey ? "Hide" : "Reveal"}
                    </button>
                    <CopyButton
                      text={overlayKey ?? ""}
                      label="Copy key"
                      copiedLabel="Copied!"
                      size="sm"
                      disabled={!overlayKey}
                    />
                  </div>
                </div>
                <p className="mt-2 break-all font-mono text-[12px] text-ink/90">
                  {overlayKey
                    ? showKey
                      ? overlayKey
                      : `${overlayKey.slice(0, 8)}${"•".repeat(16)}${overlayKey.slice(-4)}`
                    : "—"}
                </p>
              </div>

              <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-line bg-obsidian/50 p-3.5">
                <div className="flex min-w-0 items-start gap-2.5">
                  <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-ink">Regenerate key</p>
                    <p className="mt-1 max-w-sm text-[12px] leading-relaxed text-muted">
                      Leaked your link? Rotate the key to kill the old URL instantly. Your commands and
                      sounds stay untouched — you just have to update the Browser Source URL in OBS.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRegenError(null);
                    setRegenOpen(true);
                  }}
                  disabled={!overlayKey}
                  className="inline-flex h-9 shrink-0 items-center gap-2 rounded-xl border border-line-strong bg-raised px-3.5 text-xs font-semibold text-ink transition hover:border-crimson/60 hover:text-crimson active:translate-y-px disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Regenerate Key
                </button>
              </div>

              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted underline-offset-4 transition hover:text-volt hover:underline"
              >
                Back to the Live Deck
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </section>

          {/* Relay + test */}
          <section className="panel overflow-hidden">
            <div className="flex items-center gap-3 border-b border-line px-5 py-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-mint/25 bg-mint/10 text-mint">
                <AudioLines className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-tight">Realtime relay &amp; test tone</h2>
                <p className="text-[12px] text-muted">
                  Dashboard → Supabase Realtime Broadcast → OBS Browser Source.
                </p>
              </div>
            </div>

            <div className="space-y-4 p-5">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-obsidian/50 px-3.5 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  {relayLive ? (
                    <Wifi className="h-4 w-4 shrink-0 text-mint" />
                  ) : (
                    <WifiOff className="h-4 w-4 shrink-0 text-crimson" />
                  )}
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-ink">
                      {relayLive
                        ? "Dashboard relay is live"
                        : broadcastStatus === "connecting"
                          ? "Connecting to the relay…"
                          : "Dashboard relay is offline"}
                    </p>
                    <p className="truncate font-mono text-[10px] text-muted" title={overlayKey ? `apexbuddy:${overlayKey}` : undefined}>
                      {overlayKey ? `broadcast channel · apexbuddy:${overlayKey.slice(0, 8)}…` : "waiting for key"}
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    "led shrink-0",
                    relayLive ? "bg-mint shadow-[0_0_10px_rgba(0,229,160,0.9)]" : "bg-crimson",
                  )}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleTest()}
                  disabled={testState === "sending" || !overlayKey}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-volt px-4 text-sm font-bold text-obsidian shadow-[0_10px_26px_-12px_rgba(255,176,0,0.8)] transition hover:bg-volt-soft active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {testState === "sending" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                  {testState === "sending" ? "Sending test…" : "Test Sound"}
                </button>
                <p className="text-[11px] leading-relaxed text-muted">
                  Plays a short chime here and in OBS, and pops an{" "}
                  <span className="font-mono text-ink/80">Overlay connected</span> toast on the overlay.
                  {enabledCount === 0 && " (Add a command to hear real sounds.)"}
                </p>
              </div>

              {feedback && (
                <div
                  className={cn(
                    "flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[12px] leading-relaxed",
                    feedback.tone === "ok"
                      ? "border-mint/35 bg-mint/[0.06] text-ink"
                      : "border-volt/35 bg-volt/[0.06] text-ink",
                  )}
                  role="status"
                >
                  {feedback.tone === "ok" ? (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-mint" strokeWidth={2.6} />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-volt" />
                  )}
                  <p>{feedback.message}</p>
                </div>
              )}

              <div className="flex items-start gap-2.5 rounded-xl border border-line/80 bg-surface/60 px-3.5 py-3 text-[12px] leading-relaxed text-muted">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                <p>
                  Keep this dashboard tab open while streaming. It polls YouTube chat for commands, writes
                  trigger logs and beams each sound to OBS over WebSockets — closing it stops chat commands
                  and OBS playback, but your overlay stays transparent and connected.
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* ── RIGHT COLUMN: OBS setup checklist ───────────────────────────── */}
        <div className="min-w-0 space-y-6">
          <section className="panel overflow-hidden">
            <div className="flex items-center gap-3 border-b border-line px-5 py-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-raised text-volt">
                <MonitorPlay className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-tight">Add the Browser Source in OBS</h2>
                <p className="text-[12px] text-muted">Takes about two minutes. Works in OBS Studio &amp; Streamlabs.</p>
              </div>
            </div>

            <ol className="divide-y divide-line">
              <Step n="01" title="Create a Browser source">
                In your scene, click <span className="font-semibold text-ink">+</span> under{" "}
                <span className="font-semibold text-ink">Sources</span>, choose{" "}
                <span className="font-semibold text-ink">Browser</span>, and name it something like{" "}
                <span className="font-mono text-[11px] text-volt">ApexBuddy Overlay</span>.
              </Step>
              <Step n="02" title="Paste your overlay URL">
                Copy the URL from the left card and paste it into the{" "}
                <span className="font-semibold text-ink">URL</span> field — key included, no edits needed.
              </Step>
              <Step n="03" title="Set the canvas size">
                Set <span className="font-semibold text-ink">Width</span> to{" "}
                <span className="font-mono text-volt">1920</span> and{" "}
                <span className="font-semibold text-ink">Height</span> to{" "}
                <span className="font-mono text-volt">1080</span>. The page is fully transparent and scales
                to any size.
              </Step>
              <Step n="04" title="Apply the two must-have checkboxes">
                In the source properties, match the checklist below exactly:
                <div className="mt-3 space-y-2">
                  <CheckRow checked label="Control audio via OBS" hint="Required — routes sounds into your stream mix." />
                  <CheckRow
                    checked={false}
                    label="Shutdown source when not visible"
                    hint="Must stay unchecked — otherwise OBS reloads the overlay and mutes it whenever you switch scenes."
                  />
                </div>
              </Step>
              <Step n="05" title="Test and keep the dashboard open">
                Hit{" "}
                <span className="inline-flex items-center gap-1 font-semibold text-ink">
                  Test Sound
                </span>{" "}
                on the left. When you hear the chime and see the toast over your scene, go live and press{" "}
                <span className="font-semibold text-ink">Start Chat Listener</span> on the Live Deck.
              </Step>
            </ol>

            {/* Settings quick-reference card */}
            <div className="border-t border-line bg-obsidian/40 p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="label-caps">Source settings reference</span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-volt/30 bg-volt/10 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-volt">
                  <MonitorPlay className="h-3 w-3" />
                  Browser Source
                </span>
              </div>

              <dl className="mt-3.5 grid grid-cols-2 gap-2.5">
                <RefTile label="Width" value="1920 px" />
                <RefTile label="Height" value="1080 px" />
                <RefTile label="Control audio via OBS" value="Checked" tone="mint" />
                <RefTile label="Shutdown when not visible" value="Unchecked" tone="crimson" />
                <RefTile label="Refresh when scene active" value="Unchecked" />
                <RefTile label="Custom CSS" value="Leave empty" />
              </dl>

              <div className="mt-4 space-y-2.5 text-[12px] leading-relaxed text-muted">
                <p className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint" strokeWidth={2.6} />
                  <span>
                    <span className="font-medium text-ink/90">Control audio via OBS</span> is what lets
                    viewers hear sounds in your stream (and VODs). Without it, playback only lives on your
                    desktop.
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-crimson" strokeWidth={2.6} />
                  <span>
                    <span className="font-medium text-ink/90">Shutdown source when not visible</span> includes
                    when the source hides after a scene change. Leave it off and the overlay stays ready on
                    every scene.
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <RefreshCw className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
                  <span>
                    In OBS 30+, right-click the Browser Source →{" "}
                    <span className="font-medium text-ink/90">Refresh cache of current page</span> is the
                    cleanest way to reconnect or pick up a rotated key.
                  </span>
                </p>
              </div>
            </div>
          </section>

          {/* Transparency note */}
          <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface/60 px-4 py-3.5 text-[12px] leading-relaxed text-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-mint" />
            <p>
              <span className="font-semibold text-ink">Why is nothing visible in OBS right now?</span> The
              overlay page is fully transparent and shows nothing while idle — only sound toasts appear,
              for a couple of seconds, when a command fires or you press Test Sound. If you open the URL
              in a regular browser tab you&apos;ll see a dark backdrop instead of transparency.
            </p>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={regenOpen}
        title="Regenerate overlay key?"
        message="Your current overlay URL stops working immediately. You'll need to paste the new URL into your OBS Browser Source and refresh it before sounds can reach your stream again. Commands, sounds and logs are not affected."
        confirmLabel="Rotate key"
        busy={regenBusy}
        onConfirm={() => void handleRegenerate()}
        onClose={() => {
          if (!regenBusy) setRegenOpen(false);
        }}
      >
        {regenError && (
          <p className="mt-3 rounded-xl border border-crimson/40 bg-crimson/10 px-3 py-2 text-xs leading-relaxed text-crimson">
            {regenError}
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}

function Step({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3.5 px-5 py-4">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-raised font-mono text-[10px] font-bold text-volt">
        {n}
      </span>
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-ink">{title}</p>
        <div className="mt-1 text-[12px] leading-relaxed text-muted">{children}</div>
      </div>
    </li>
  );
}

function CheckRow({ checked, label, hint }: { checked: boolean; label: string; hint: string }) {
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-2.5 py-2",
        checked ? "border-mint/30 bg-mint/[0.05]" : "border-crimson/25 bg-crimson/[0.04]",
      )}
    >
      <span
        className={cn(
          "mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded border",
          checked ? "border-mint bg-mint text-obsidian" : "border-crimson/60 bg-transparent text-crimson",
        )}
        aria-hidden="true"
      >
        {checked ? <Check className="h-3 w-3" strokeWidth={3.4} /> : <X className="h-3 w-3" strokeWidth={3.2} />}
      </span>
      <div className="min-w-0">
        <p className="text-[12px] font-semibold text-ink">
          {label} <span className="text-muted">· {checked ? "checked" : "unchecked"}</span>
        </p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{hint}</p>
      </div>
    </div>
  );
}

function RefTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "mint" | "crimson";
}) {
  return (
    <div className="rounded-xl border border-line bg-surface/70 px-3 py-2.5">
      <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted">{label}</dt>
      <dd
        className={cn(
          "mt-1 font-mono text-[13px] font-bold",
          tone === "mint" ? "text-mint" : tone === "crimson" ? "text-crimson" : "text-ink",
        )}
      >
        {value}
      </dd>
    </div>
  );
}
