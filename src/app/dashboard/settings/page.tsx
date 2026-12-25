"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowUpRight,
  Check,
  Clock,
  Coins,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Mail,
  MonitorPlay,
  RefreshCw,
  RotateCw,
  Scale,
  ShieldCheck,
  Trophy,
  User,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardProvider";
import { CopyButton } from "@/components/ui/CopyButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Fader } from "@/components/ui/Fader";
import { Toggle } from "@/components/ui/Toggle";
import { useOverlayUrl } from "@/hooks/useOverlayUrl";
import { LEGAL_CONTACT_EMAIL, LEGAL_DOCS } from "@/lib/legal";
import { POINTS_DEFAULTS, POINTS_LIMITS } from "@/lib/points";
import { cn, formatCompactNumber } from "@/lib/utils";

const COOLDOWN_PRESETS = [0, 2, 5, 10, 30] as const;
const VIEWER_COOLDOWN_PRESETS = [0, 5, 15, 30, 60] as const;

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

export default function SettingsPage() {
  const {
    user,
    profile,
    ytSession,
    tokenState,
    linking,
    linkError,
    reconnectYouTube,
    refreshChannel,
    muted,
    setMuted,
    masterVolume,
    setMasterVolume,
    globalCooldownSec,
    setGlobalCooldownSec,
    viewerCooldownSec,
    setViewerCooldownSec,
    overlayKey,
    regenerateOverlayKey,
    signOut,
  } = useDashboard();
  const overlayUrl = useOverlayUrl(overlayKey);

  /* ── Channel refresh feedback ─────────────────────────────────────────── */
  const refreshRequestedRef = useRef(false);
  const [refreshNotice, setRefreshNotice] = useState<string | null>(null);
  const refreshNoticeTimer = useRef<number | null>(null);

  useEffect(() => {
    if (linking) return;
    if (!refreshRequestedRef.current) return;
    refreshRequestedRef.current = false;
    if (!linkError) {
      setRefreshNotice("Channel details are up to date.");
      if (refreshNoticeTimer.current) window.clearTimeout(refreshNoticeTimer.current);
      refreshNoticeTimer.current = window.setTimeout(() => setRefreshNotice(null), 3500);
    }
  }, [linking, linkError]);

  useEffect(() => {
    return () => {
      if (refreshNoticeTimer.current) window.clearTimeout(refreshNoticeTimer.current);
    };
  }, []);

  function handleRefreshChannel() {
    setRefreshNotice(null);
    refreshRequestedRef.current = tokenState === "fresh";
    void refreshChannel();
  }

  /* ── Overlay key rotation ─────────────────────────────────────────────── */
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenBusy, setRegenBusy] = useState(false);
  const [regenError, setRegenError] = useState<string | null>(null);
  const [rotatedAt, setRotatedAt] = useState<number | null>(null);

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

  /* ── Derived identity values ──────────────────────────────────────────── */
  const email = profile?.email || user?.email || "";
  const fullName = profile?.full_name || user?.user_metadata?.full_name || user?.user_metadata?.name || "";
  const displayName = fullName || profile?.yt_channel_title || email.split("@")[0] || "Streamer";
  const channelTitle = profile?.yt_channel_title ?? null;
  const channelAvatar = profile?.yt_channel_avatar ?? null;
  const tokenFresh = tokenState === "fresh";
  const tokenLabel = tokenFresh
    ? "YouTube access active"
    : tokenState === "expired"
      ? "YouTube access expired"
      : "YouTube not connected";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-caps text-volt">Account Settings</p>
          <h1 className="mt-2 text-2xl font-bold tracking-[-0.02em] sm:text-[28px]">Studio settings</h1>
          <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
            Your identity, linked YouTube channel, playback defaults and overlay credentials — all stored in
            your own Supabase project.
          </p>
        </div>
        <Link
          href="/dashboard"
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-volt/60 hover:text-volt"
        >
          Back to Live Deck
          <ArrowUpRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* ── Account ─────────────────────────────────────────────────────── */}
        <SectionCard
          icon={User}
          title="Google account"
          description="Used only to sign you in and prove you own your data."
        >
          <div className="flex items-center gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line-strong bg-raised text-sm font-bold text-volt">
              {channelAvatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={channelAvatar}
                  alt=""
                  width={48}
                  height={48}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                initialsOf(displayName)
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold text-ink">{displayName}</p>
              <p className="truncate font-mono text-[11px] text-muted">{email || "No email on file"}</p>
            </div>
          </div>

          <dl className="mt-4 divide-y divide-line/70 rounded-xl border border-line bg-obsidian/50">
            <InfoRow icon={Mail} label="Email" value={email || "—"} />
            <InfoRow icon={User} label="Display name" value={fullName || "—"} />
            <InfoRow
              icon={ShieldCheck}
              label="Account ID"
              value={profile?.id ?? user?.id ?? "—"}
              mono
            />
          </dl>

          <div className="mt-4 rounded-xl border border-line bg-obsidian/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                  <span
                    className={cn(
                      "led",
                      tokenFresh
                        ? "bg-mint shadow-[0_0_8px_rgba(0,229,160,0.8)]"
                        : tokenState === "expired"
                          ? "bg-crimson"
                          : "bg-muted",
                    )}
                  />
                  {tokenLabel}
                </p>
                <p className="mt-1 text-[12px] leading-relaxed text-muted">
                  {tokenFresh
                    ? "Read-only YouTube token is held in a secure HttpOnly cookie on this browser. Google tokens last about an hour."
                    : "Reconnect YouTube to auto-detect your livestream, listen to chat and refresh channel details."}
                </p>
              </div>
              <button
                type="button"
                onClick={reconnectYouTube}
                disabled={linking}
                className="inline-flex h-9 shrink-0 items-center gap-2 rounded-xl bg-volt px-3.5 text-xs font-bold text-obsidian transition hover:bg-volt-soft active:translate-y-px disabled:opacity-60"
              >
                {linking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCw className="h-3.5 w-3.5" />}
                {linking ? "Opening Google…" : "Reconnect YouTube"}
              </button>
            </div>
            <p className="mt-2.5 font-mono text-[10px] leading-relaxed text-muted">
              scope · youtube.readonly
              {ytSession
                ? ` · token stored ${new Date(ytSession.savedAt).toLocaleTimeString()} · HttpOnly cookie`
                : " · no active token"}
            </p>
            {linkError && (
              <p className="mt-2.5 rounded-lg border border-crimson/35 bg-crimson/10 px-3 py-2 text-[12px] leading-relaxed text-crimson">
                {linkError}
              </p>
            )}
          </div>
        </SectionCard>

        {/* ── Linked channel ──────────────────────────────────────────────── */}
        <SectionCard
          icon={Link2}
          title="Linked YouTube channel"
          description="Auto-linked from your Google account when YouTube access is active."
        >
          {channelTitle ? (
            <>
              <div className="flex items-center gap-3.5 rounded-xl border border-line bg-obsidian/50 p-3.5">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line-strong bg-raised text-sm font-bold text-volt">
                  {channelAvatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={channelAvatar}
                      alt=""
                      width={48}
                      height={48}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    initialsOf(channelTitle)
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-ink">{channelTitle}</p>
                  <p className="mt-0.5 truncate font-mono text-[10px] text-muted">
                    channel {profile?.yt_channel_id ?? "—"}
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-mint/35 bg-mint/10 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-mint">
                  Linked
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-line bg-obsidian/50 px-3.5 py-3">
                  <p className="label-caps">Subscribers</p>
                  <p className="mt-1.5 font-mono text-xl font-bold tracking-tight text-ink">
                    {profile?.yt_subscriber_count != null
                      ? formatCompactNumber(profile.yt_subscriber_count)
                      : "Hidden"}
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-obsidian/50 px-3.5 py-3">
                  <p className="label-caps">Listener source</p>
                  <p className="mt-1.5 font-mono text-xl font-bold tracking-tight text-ink">Live chat</p>
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-line-strong px-4 py-7 text-center">
              <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-raised text-muted">
                <Link2 className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-ink">No channel linked yet</p>
              <p className="mx-auto mt-1 max-w-xs text-[12px] leading-relaxed text-muted">
                Connect YouTube with the read-only scope and your channel name, avatar and subscriber count
                appear here automatically.
              </p>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleRefreshChannel}
              disabled={linking || !tokenFresh}
              title={
                tokenFresh
                  ? "Re-fetch your channel name, avatar and subscriber count"
                  : "Reconnect YouTube first to refresh channel details"
              }
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-volt/60 hover:text-volt active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45"
            >
              {linking ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              {linking ? "Refreshing…" : "Refresh channel"}
            </button>
            {refreshNotice && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-mint" role="status">
                <Check className="h-3.5 w-3.5" strokeWidth={2.8} />
                {refreshNotice}
              </span>
            )}
            {!tokenFresh && (
              <span className="text-[11px] leading-relaxed text-muted">
                Reconnect YouTube above to unlock refresh.
              </span>
            )}
          </div>
        </SectionCard>

        {/* ── Playback & chat ─────────────────────────────────────────────── */}
        <SectionCard
          icon={Volume2}
          title="Playback & chat rules"
          description="Master playback, global cooldown and per-viewer cooldown. Per-sound cooldowns live on each command."
          className="lg:col-span-2"
        >
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Master volume + mute */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="label-caps">Master volume</span>
                <span className="font-mono text-xs font-bold text-volt">
                  {muted ? "Muted (0%)" : `${Math.round(masterVolume)}%`}
                </span>
              </div>
              <div className="rounded-xl border border-line bg-obsidian/60 px-3.5 py-3">
                <div className="flex items-center gap-3">
                  {muted ? (
                    <VolumeX className="h-4 w-4 shrink-0 text-crimson" />
                  ) : (
                    <Volume2 className="h-4 w-4 shrink-0 text-volt" />
                  )}
                  <Fader
                    value={masterVolume}
                    onChange={setMasterVolume}
                    ariaLabel="Master volume"
                    accent={muted ? "crimson" : "volt"}
                    className="flex-1"
                  />
                  <span className="w-10 shrink-0 text-right font-mono text-xs font-semibold text-ink">
                    {Math.round(masterVolume)}%
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-obsidian/50 px-3.5 py-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-ink">Mute all sounds</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                    Triggers still log and toast silently in OBS while muted. Saved on this device.
                  </p>
                </div>
                <Toggle checked={muted} onChange={setMuted} label="Mute all sounds" />
              </div>
              <p className="text-[11px] leading-relaxed text-muted">
                Every sound&apos;s final loudness is{" "}
                <span className="font-mono text-ink/80">pad volume × master volume</span>. Changes save
                automatically.
              </p>
            </div>

            {/* Global + per-viewer cooldowns */}
            <div className="space-y-6">
              <CooldownControl
                title="Global cooldown · everyone"
                ariaLabel="Global chat cooldown in seconds"
                value={globalCooldownSec}
                presets={COOLDOWN_PRESETS}
                max={300}
                activeSummary={(seconds) => (seconds === 0 ? "Off" : `${seconds}s between sounds`)}
                savedMessage={(seconds) =>
                  seconds === 0
                    ? "Saved — global cooldown is off. Per-pad and per-viewer cooldowns still apply."
                    : `Saved — chat triggers now wait ${seconds}s between sounds.`
                }
                fallbackError="Could not save the global cooldown."
                help="Everyone must wait this long between any two chat-triggered sounds, on top of each pad's sound cooldown. Manual pad clicks on the deck always fire instantly so you can layer sounds. Maximum 300s."
                onSave={setGlobalCooldownSec}
              />
              <CooldownControl
                title="Viewer cooldown · per viewer, all sounds"
                ariaLabel="Per-viewer cooldown across all sounds in seconds"
                value={viewerCooldownSec}
                presets={VIEWER_COOLDOWN_PRESETS}
                max={300}
                activeSummary={(seconds) => (seconds === 0 ? "Off" : `${seconds}s per viewer`)}
                savedMessage={(seconds) =>
                  seconds === 0
                    ? "Saved — per-viewer board cooldown is off. Per-pad viewer cooldowns still apply."
                    : `Saved — each viewer now waits ${seconds}s between chat sounds.`
                }
                fallbackError="Could not save the viewer cooldown."
                help="Each viewer must wait this long before redeeming another sound from chat (any pad). Per-pad viewer cooldowns are set on each command in Commands. Manual pad clicks skip this too. Maximum 300s."
                onSave={setViewerCooldownSec}
              />
            </div>
          </div>
        </SectionCard>

        {/* ── Viewer points & loyalty ────────────────────────────────────── */}
        <PointsSettingsCard />

        {/* ── Overlay credentials ─────────────────────────────────────────── */}
        <SectionCard
          icon={KeyRound}
          title="OBS overlay access"
          description="Your overlay URL and secret key. Rotate the key any time if it leaks."
          className="lg:col-span-2"
        >
          {rotatedAt && (
            <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-mint/35 bg-mint/[0.06] px-3.5 py-2.5 text-[12px] leading-relaxed text-ink">
              <p>
                <span className="font-semibold text-mint">Key rotated.</span> Copy the new URL below and
                refresh your OBS Browser Source — the old URL no longer works.
              </p>
            </div>
          )}

          <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
            <div className="min-w-0 flex-1">
              <label htmlFor="settings-overlay-url" className="label-caps mb-2 block">
                Browser Source URL
              </label>
              <input
                id="settings-overlay-url"
                readOnly
                value={overlayUrl || "Preparing your overlay URL…"}
                onFocus={(event) => event.currentTarget.select()}
                spellCheck={false}
                className="h-11 w-full select-all truncate rounded-xl border border-line bg-obsidian/70 px-3 font-mono text-[12px] text-ink focus:border-volt/60 focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <CopyButton
                text={overlayUrl}
                label="Copy URL"
                copiedLabel="Copied!"
                disabled={!overlayUrl}
                size="lg"
                tone="volt"
                className="shrink-0"
              />
              <button
                type="button"
                onClick={() => {
                  setRegenError(null);
                  setRegenOpen(true);
                }}
                disabled={!overlayKey}
                className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-crimson/60 hover:text-crimson active:translate-y-px disabled:opacity-50"
              >
                <RefreshCw className="h-4 w-4" />
                Regenerate Key
              </button>
              <Link
                href="/dashboard/overlay"
                className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-volt/60 hover:text-volt"
              >
                <MonitorPlay className="h-4 w-4" />
                OBS setup guide
              </Link>
            </div>
          </div>

          <p className="mt-3 text-[11px] leading-relaxed text-muted">
            Overlay key ·{" "}
            <span className="font-mono text-ink/80">
              {overlayKey ? `${overlayKey.slice(0, 8)}••••-••••-••••-••••${overlayKey.slice(-4)}` : "—"}
            </span>{" "}
            · The overlay only receives a sanitized list of enabled sounds and live play events over
            Supabase Realtime Broadcast.
          </p>
        </SectionCard>

        {/* ── Legal & privacy ─────────────────────────────────────────────── */}
        <SectionCard
          icon={Scale}
          title="Legal & privacy"
          description="The policies that apply when you use ApexBuddy, plus how to reach us."
          className="lg:col-span-2"
        >
          <div className="grid gap-2.5 sm:grid-cols-2">
            {LEGAL_DOCS.map((doc) => (
              <Link
                key={doc.href}
                href={doc.href}
                className="group flex items-start justify-between gap-3 rounded-xl border border-line bg-obsidian/50 px-4 py-3 transition hover:border-volt/45 hover:bg-raised"
              >
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-ink transition group-hover:text-volt">
                    {doc.label}
                  </span>
                  <span className="mt-1 block text-[11.5px] leading-relaxed text-muted">{doc.blurb}</span>
                </span>
                <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-muted transition group-hover:text-volt" />
              </Link>
            ))}
          </div>
          <div className="mt-4 flex flex-col gap-2 rounded-xl border border-line bg-obsidian/40 px-4 py-3 text-[11.5px] leading-relaxed text-muted sm:flex-row sm:items-center sm:justify-between">
            <span className="inline-flex items-start gap-2">
              <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint" />
              <span>
                Privacy requests, abuse reports or legal questions:{" "}
                <a
                  href={`mailto:${LEGAL_CONTACT_EMAIL}`}
                  className="font-medium text-ink underline decoration-line-strong underline-offset-2 transition hover:text-volt"
                >
                  {LEGAL_CONTACT_EMAIL}
                </a>
              </span>
            </span>
            <Link
              href="/cookies"
              className="inline-flex shrink-0 items-center gap-1 font-medium text-ink transition hover:text-volt"
            >
              Cookies &amp; storage
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </SectionCard>

        {/* ── Session ─────────────────────────────────────────────────────── */}
        <section className="panel flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center lg:col-span-2">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-raised text-muted">
              <LogOut className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h2 className="text-base font-semibold tracking-tight">Sign out of this device</h2>
              <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-muted">
                Ends your Supabase session and clears the secure YouTube token cookie on this browser. Chat
                listening stops immediately; your commands, sounds, logs and overlay key stay saved for next
                time.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-crimson/45 bg-crimson/10 px-4 text-sm font-semibold text-crimson transition hover:bg-crimson/15 active:translate-y-px"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </section>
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

function PointsSettingsCard() {
  const { profile, updatePointsSettings } = useDashboard();

  const savedPerMessage = profile?.points_per_message ?? POINTS_DEFAULTS.points_per_message;
  const savedCooldownSec = profile?.points_chat_cooldown_sec ?? POINTS_DEFAULTS.points_chat_cooldown_sec;
  const savedStartingBalance = profile?.points_starting_balance ?? POINTS_DEFAULTS.points_starting_balance;
  const leaderboardEnabled = profile?.overlay_leaderboard_enabled ?? POINTS_DEFAULTS.overlay_leaderboard_enabled;
  const leaderboardSize = profile?.overlay_leaderboard_size ?? POINTS_DEFAULTS.overlay_leaderboard_size;

  const [perMessage, setPerMessage] = useState(String(savedPerMessage));
  const [cooldownSec, setCooldownSec] = useState(String(savedCooldownSec));
  const [startingBalance, setStartingBalance] = useState(String(savedStartingBalance));

  const [savingRules, setSavingRules] = useState(false);
  const [rulesError, setRulesError] = useState<string | null>(null);
  const [rulesNotice, setRulesNotice] = useState<string | null>(null);
  const rulesNoticeTimer = useRef<number | null>(null);

  const [leaderboardBusy, setLeaderboardBusy] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);

  // Keep drafts in sync with the saved profile (load, other tab, etc.).
  useEffect(() => {
    setPerMessage(String(savedPerMessage));
    setCooldownSec(String(savedCooldownSec));
    setStartingBalance(String(savedStartingBalance));
  }, [savedPerMessage, savedCooldownSec, savedStartingBalance]);

  useEffect(() => {
    return () => {
      if (rulesNoticeTimer.current) window.clearTimeout(rulesNoticeTimer.current);
    };
  }, []);

  function parseWholeNumber(raw: string, min: number, max: number): number | null {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const value = Number(trimmed);
    return Number.isInteger(value) && value >= min && value <= max ? value : null;
  }

  const parsedPerMessage = parseWholeNumber(perMessage, 0, POINTS_LIMITS.MAX_PER_MESSAGE);
  const parsedCooldownSec = parseWholeNumber(cooldownSec, 0, POINTS_LIMITS.MAX_COOLDOWN_SEC);
  const parsedStartingBalance = parseWholeNumber(startingBalance, 0, POINTS_LIMITS.MAX_STARTING_BALANCE);
  const rulesValid =
    parsedPerMessage !== null && parsedCooldownSec !== null && parsedStartingBalance !== null;
  const rulesDirty =
    perMessage.trim() !== String(savedPerMessage) ||
    cooldownSec.trim() !== String(savedCooldownSec) ||
    startingBalance.trim() !== String(savedStartingBalance);

  function editRule(setter: (value: string) => void, value: string) {
    setter(value);
    setRulesError(null);
    setRulesNotice(null);
  }

  async function saveRules() {
    if (savingRules) return;
    if (parsedPerMessage === null || parsedCooldownSec === null || parsedStartingBalance === null) {
      setRulesError("Use whole numbers only — per message 0–1,000, earn cooldown 0–3,600s, starting balance 0–1,000,000.");
      return;
    }
    setSavingRules(true);
    setRulesError(null);
    setRulesNotice(null);
    try {
      await updatePointsSettings({
        points_per_message: parsedPerMessage,
        points_chat_cooldown_sec: parsedCooldownSec,
        points_starting_balance: parsedStartingBalance,
      });
      setRulesNotice("Points rules saved — new chat messages use them right away.");
      if (rulesNoticeTimer.current) window.clearTimeout(rulesNoticeTimer.current);
      rulesNoticeTimer.current = window.setTimeout(() => setRulesNotice(null), 4500);
    } catch (err) {
      setRulesError(err instanceof Error ? err.message : "Could not save your points rules.");
    } finally {
      setSavingRules(false);
    }
  }

  async function saveLeaderboard(patch: {
    overlay_leaderboard_enabled?: boolean;
    overlay_leaderboard_size?: number;
  }) {
    if (leaderboardBusy) return;
    setLeaderboardBusy(true);
    setLeaderboardError(null);
    try {
      await updatePointsSettings(patch);
    } catch (err) {
      setLeaderboardError(err instanceof Error ? err.message : "Could not save the leaderboard setting.");
    } finally {
      setLeaderboardBusy(false);
    }
  }

  const numberInputClass =
    "h-10 w-full rounded-xl border border-line bg-obsidian/70 pl-3 pr-12 font-mono text-sm font-semibold text-ink transition focus:border-volt/60 focus:outline-none";

  return (
    <SectionCard
      icon={Coins}
      title="Viewer points & loyalty"
      description="Reward chat regulars with points they can spend on paid sound commands."
      className="lg:col-span-2"
    >
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Earning rules */}
        <div className="min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="label-caps">Earning rules</span>
            <span className="font-mono text-[10px] text-muted">chat loyalty</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="settings-points-per-message" className="label-caps mb-1.5 block">
                Per chat message
              </label>
              <div className="relative">
                <input
                  id="settings-points-per-message"
                  type="number"
                  min={0}
                  max={POINTS_LIMITS.MAX_PER_MESSAGE}
                  step={1}
                  inputMode="numeric"
                  value={perMessage}
                  onChange={(event) => editRule(setPerMessage, event.target.value)}
                  className={numberInputClass}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-muted">
                  pts
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                0–1,000. 0 pauses chat earning.
              </p>
            </div>
            <div>
              <label htmlFor="settings-points-cooldown" className="label-caps mb-1.5 block">
                Earn cooldown
              </label>
              <div className="relative">
                <input
                  id="settings-points-cooldown"
                  type="number"
                  min={0}
                  max={POINTS_LIMITS.MAX_COOLDOWN_SEC}
                  step={1}
                  inputMode="numeric"
                  value={cooldownSec}
                  onChange={(event) => editRule(setCooldownSec, event.target.value)}
                  className={numberInputClass}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-muted">
                  sec
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                Per viewer. 0–3,600s between earn ticks.
              </p>
            </div>
            <div>
              <label htmlFor="settings-points-starting" className="label-caps mb-1.5 block">
                Starting balance
              </label>
              <div className="relative">
                <input
                  id="settings-points-starting"
                  type="number"
                  min={0}
                  max={POINTS_LIMITS.MAX_STARTING_BALANCE}
                  step={1}
                  inputMode="numeric"
                  value={startingBalance}
                  onChange={(event) => editRule(setStartingBalance, event.target.value)}
                  className={numberInputClass}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-muted">
                  pts
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                Granted once when a viewer is first seen. 0–1,000,000.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void saveRules()}
              disabled={!rulesDirty || !rulesValid || savingRules}
              title={
                !rulesValid
                  ? "Enter whole numbers within each field’s range"
                  : !rulesDirty
                    ? "No unsaved changes"
                    : "Save points rules"
              }
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-volt px-4 text-sm font-bold text-obsidian transition hover:bg-volt-soft active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45"
            >
              {savingRules ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" strokeWidth={2.8} />
              )}
              {savingRules ? "Saving…" : "Save points rules"}
            </button>
            <span className="text-[11px] leading-relaxed text-muted">
              {rulesDirty && rulesValid
                ? "Unsaved changes — viewers keep earning under the saved rules until you save."
                : "The first chat message from a new viewer joins them and pays the starting balance plus the first-message reward."}
            </span>
          </div>

          {!rulesValid && (
            <p className="text-[11px] leading-relaxed text-crimson">
              Use whole numbers only — per message 0–1,000, earn cooldown 0–3,600s, starting balance
              0–1,000,000.
            </p>
          )}
          {rulesError && (
            <p className="rounded-lg border border-crimson/35 bg-crimson/10 px-3 py-2 text-[12px] leading-relaxed text-crimson">
              {rulesError}
            </p>
          )}
          {rulesNotice && (
            <p className="flex items-start gap-1.5 rounded-lg border border-mint/30 bg-mint/[0.06] px-3 py-2 text-[12px] leading-relaxed text-ink" role="status">
              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint" strokeWidth={2.8} />
              {rulesNotice}
            </p>
          )}
        </div>

        {/* Overlay leaderboard */}
        <div className="min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="label-caps">OBS overlay leaderboard</span>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-volt">
              <Trophy className="h-3.5 w-3.5" />
              Top {leaderboardSize}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-obsidian/50 px-3.5 py-3">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-ink">Show top viewers on the overlay</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                Adds a compact Loyalty Leaderboard to the top-right corner of your OBS overlay. It
                refreshes live as balances change.
              </p>
            </div>
            <Toggle
              checked={leaderboardEnabled}
              onChange={(next) => void saveLeaderboard({ overlay_leaderboard_enabled: next })}
              disabled={leaderboardBusy}
              label="Show loyalty leaderboard on the OBS overlay"
            />
          </div>

          <div className="rounded-xl border border-line bg-obsidian/50 px-3.5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="label-caps">Viewers shown</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {[3, 5, 10, 20].map((size) => {
                  const active = leaderboardSize === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      onClick={() => void saveLeaderboard({ overlay_leaderboard_size: size })}
                      disabled={leaderboardBusy || active}
                      aria-pressed={active}
                      className={cn(
                        "inline-flex h-7 items-center rounded-lg border px-2.5 font-mono text-[11px] font-semibold transition disabled:cursor-default",
                        active
                          ? "border-volt/60 bg-volt/15 text-volt"
                          : "border-line bg-obsidian/60 text-muted hover:border-volt/40 hover:text-ink disabled:opacity-50",
                      )}
                    >
                      Top {size}
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              Only viewers with points above zero are listed. The overlay reads names and balances through
              a sanitized RPC — never emails, user IDs or tokens.
            </p>
          </div>

          {leaderboardError && (
            <p className="rounded-lg border border-crimson/35 bg-crimson/10 px-3 py-2 text-[12px] leading-relaxed text-crimson">
              {leaderboardError}
            </p>
          )}

          <p className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
            <Coins className="mt-0.5 h-3.5 w-3.5 shrink-0 text-volt" />
            <span>
              Set each pad&apos;s redeem cost, sound cooldown and viewer cooldown in Commands; points are only
              deducted from chat viewers when the sound actually plays.{" "}
              <Link
                href="/dashboard/points"
                className="font-semibold text-volt underline-offset-4 transition hover:underline"
              >
                Open Viewer Points →
              </Link>
            </span>
          </p>
        </div>
      </div>
    </SectionCard>
  );
}

function CooldownControl({
  title,
  ariaLabel,
  value,
  presets,
  max,
  activeSummary,
  savedMessage,
  fallbackError,
  help,
  onSave,
}: {
  title: string;
  ariaLabel: string;
  value: number;
  presets: readonly number[];
  max: number;
  activeSummary: (seconds: number) => string;
  savedMessage: (seconds: number) => string;
  fallbackError: string;
  help: string;
  onSave: (seconds: number) => Promise<void>;
}) {
  const [draft, setDraft] = useState(String(value));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<number | null>(null);

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  useEffect(() => {
    return () => {
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    };
  }, []);

  const trimmed = draft.trim();
  const parsed = /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
  const valid = Number.isInteger(parsed) && parsed >= 0 && parsed <= max;
  const dirty = trimmed !== String(value);

  async function save(seconds: number) {
    if (saving) return;
    if (!Number.isInteger(seconds) || seconds < 0 || seconds > max) {
      setError(`Enter a whole number of seconds between 0 and ${max}.`);
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await onSave(seconds);
      setDraft(String(seconds));
      setNotice(savedMessage(seconds));
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
      noticeTimer.current = window.setTimeout(() => setNotice(null), 4200);
    } catch (err) {
      setError(err instanceof Error ? err.message : fallbackError);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="label-caps">{title}</span>
        <span className="font-mono text-xs font-bold text-volt">{activeSummary(value)}</span>
      </div>
      <div className="rounded-xl border border-line bg-obsidian/60 p-3.5">
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative w-full sm:w-40">
            <input
              type="number"
              min={0}
              max={max}
              step={1}
              inputMode="numeric"
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                setError(null);
              }}
              aria-label={ariaLabel}
              className="h-10 w-full rounded-xl border border-line bg-obsidian/70 pl-3 pr-11 font-mono text-sm font-semibold text-ink focus:border-volt/60 focus:outline-none"
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-muted">
              sec
            </span>
          </div>
          <button
            type="button"
            onClick={() => void save(parsed)}
            disabled={!dirty || !valid || saving}
            title={
              !valid
                ? `Enter a whole number between 0 and ${max}`
                : !dirty
                  ? "No unsaved changes"
                  : "Save cooldown"
            }
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-volt px-4 text-sm font-bold text-obsidian transition hover:bg-volt-soft active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" strokeWidth={2.8} />
            )}
            {saving ? "Saving…" : "Save"}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">Presets</span>
          {presets.map((preset) => {
            const active = value === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => void save(preset)}
                disabled={saving || active}
                aria-pressed={active}
                className={cn(
                  "inline-flex h-7 items-center rounded-lg border px-2.5 font-mono text-[11px] font-semibold transition disabled:cursor-default",
                  active
                    ? "border-volt/60 bg-volt/15 text-volt"
                    : "border-line bg-obsidian/60 text-muted hover:border-volt/40 hover:text-ink disabled:opacity-50",
                )}
              >
                {preset === 0 ? "Off" : `${preset}s`}
              </button>
            );
          })}
        </div>

        {trimmed !== "" && !valid && (
          <p className="mt-2.5 text-[11px] text-crimson">Use a whole number from 0 to {max}.</p>
        )}
        {error && (
          <p className="mt-2.5 rounded-lg border border-crimson/35 bg-crimson/10 px-3 py-2 text-[12px] leading-relaxed text-crimson">
            {error}
          </p>
        )}
        {notice && (
          <p
            className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-mint/30 bg-mint/[0.06] px-3 py-2 text-[12px] leading-relaxed text-ink"
            role="status"
          >
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint" strokeWidth={2.8} />
            {notice}
          </p>
        )}
      </div>
      <p className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
        <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>{help}</span>
      </p>
    </div>
  );
}

function SectionCard({
  icon: Icon,
  title,
  description,
  children,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("panel overflow-hidden", className)}>
      <div className="flex items-center gap-3 border-b border-line px-5 py-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-volt/25 bg-volt/10 text-volt">
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          <p className="text-[12px] text-muted">{description}</p>
        </div>
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function InfoRow({
  icon: Icon,
  label,
  value,
  mono,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 px-3.5 py-2.5">
      <Icon className="h-3.5 w-3.5 shrink-0 text-muted" />
      <dt className="w-24 shrink-0 text-[11px] text-muted">{label}</dt>
      <dd
        className={cn(
          "min-w-0 flex-1 truncate text-right text-[12px] text-ink/90",
          mono && "font-mono text-[11px]",
        )}
        title={value}
      >
        {value}
      </dd>
    </div>
  );
}
