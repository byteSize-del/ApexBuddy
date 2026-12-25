"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { RealtimeChannel, User } from "@supabase/supabase-js";
import { useYouTubeListener, type ChatMessageEvent, type YouTubeListenerApi } from "@/hooks/useYouTubeListener";
import { effectiveVolume, playChime, SoundBoardPlayer } from "@/lib/audio";
import { signInWithGoogle, signOut as authSignOut } from "@/lib/auth";
import {
  BOT_DEFAULTS,
  BOT_LIMITS,
  composeBotMessage,
  isTimerDue,
  renderBotTemplate,
  sendBotChatMessage,
} from "@/lib/chat-bot";
import { AUTO_LISTEN_STORAGE_KEY, MUTE_STORAGE_KEY, SOUNDS_BUCKET, YT_SESSION_TTL_MS } from "@/lib/constants";
import { CooldownLedger, type CooldownReservation } from "@/lib/cooldowns";
import { POINTS_LIMITS, viewerKeyFor } from "@/lib/points";
import { buildPublicCommandsUrl, resolveChannelSlug } from "@/lib/public-commands";
import { OVERLAY_EVENTS, overlayChannelName } from "@/lib/realtime";
import { connectRelayChannel } from "@/lib/realtime-connection";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type {
  AdjustPointsInput,
  AdjustPointsResult,
  BotMessageKind,
  BotMessagePayload,
  BotSettingsPatch,
  BroadcastStatus,
  ChatAwardResult,
  ChatCommand,
  ChatCommandDraft,
  ChatTimer,
  ChatTimerDraft,
  Command,
  CommandDraft,
  PlaySoundPayload,
  PointsDeniedPayload,
  PointsSettingsPatch,
  Profile,
  SpendPointsResult,
  TestSoundPayload,
  TriggerOutcome,
  TriggerSource,
  TriggerStatus,
  YouTubeSession,
} from "@/lib/types";
import { clamp, normalizeCategory, normalizeTrigger, parseChatTrigger, uid } from "@/lib/utils";
import { fetchMyChannel, resetYouTubeDiscoveryCache, YouTubeAuthError } from "@/lib/youtube";
import { fetchYouTubeSession, isYouTubeSessionFresh } from "@/lib/youtube-session";

type TokenState = "missing" | "fresh" | "expired";

export interface DashboardContextValue {
  ready: boolean;
  fatalError: string | null;
  user: User | null;
  profile: Profile | null;

  /* YouTube token */
  ytSession: YouTubeSession | null;
  tokenState: TokenState;
  linking: boolean;
  linkError: string | null;
  reconnectYouTube: () => void;
  refreshChannel: () => Promise<void>;

  /* Commands CRUD */
  commands: Command[];
  createCommand: (draft: CommandDraft) => Promise<Command>;
  updateCommand: (id: string, patch: Partial<CommandDraft>) => Promise<Command>;
  deleteCommand: (id: string) => Promise<void>;
  toggleCommand: (id: string, enabled: boolean) => Promise<void>;

  /* Mixer & profile */
  muted: boolean;
  setMuted: (value: boolean) => void;
  toggleMute: () => void;
  masterVolume: number;
  setMasterVolume: (value: number) => void;
  globalCooldownSec: number;
  setGlobalCooldownSec: (value: number) => Promise<void>;
  viewerCooldownSec: number;
  setViewerCooldownSec: (value: number) => Promise<void>;
  overlayKey: string | null;
  regenerateOverlayKey: () => Promise<string | null>;

  /* Playback + Realtime */
  broadcastStatus: BroadcastStatus;
  triggerManual: (command: Command) => Promise<TriggerOutcome>;
  stopAll: () => void;
  testOverlay: () => Promise<void>;

  /* Chat listener */
  listener: YouTubeListenerApi;
  autoListen: boolean;
  setAutoListen: (value: boolean) => void;

  /* Viewer loyalty points */
  pointsVersion: number;
  updatePointsSettings: (patch: PointsSettingsPatch) => Promise<Profile>;
  adjustViewerPoints: (input: AdjustPointsInput) => Promise<AdjustPointsResult>;

  /* Logs */
  logsVersion: number;

  /* Chat bot: templates, custom text commands & timed messages (0005) */
  chatCommands: ChatCommand[];
  createChatCommand: (draft: ChatCommandDraft) => Promise<ChatCommand>;
  updateChatCommand: (id: string, patch: Partial<ChatCommandDraft>) => Promise<ChatCommand>;
  deleteChatCommand: (id: string) => Promise<void>;
  chatTimers: ChatTimer[];
  createChatTimer: (draft: ChatTimerDraft) => Promise<ChatTimer>;
  updateChatTimer: (id: string, patch: Partial<ChatTimerDraft>) => Promise<ChatTimer>;
  deleteChatTimer: (id: string) => Promise<void>;
  updateBotSettings: (patch: BotSettingsPatch) => Promise<Profile>;
  sendTestBotMessage: (message: string, opts?: { postToChat?: boolean }) => Promise<{ sentChat: boolean; error?: string }>;
  botLastError: string | null;
  clearBotLastError: () => void;

  signOut: () => Promise<void>;
}

export interface DashboardActionsContextValue {
  triggerManual: (command: Command) => Promise<TriggerOutcome>;
  updateCommand: (id: string, patch: Partial<CommandDraft>) => Promise<Command>;
  preloadPad: (id: string, audioUrl: string) => void;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);
const DashboardActionsContext = createContext<DashboardActionsContextValue | null>(null);
const CooldownDeadlinesContext = createContext<Record<string, number>>({});
const CooldownClockContext = createContext<number>(0);

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext);
  if (!ctx) throw new Error("useDashboard must be used inside <DashboardProvider>");
  return ctx;
}

/** Stable command callbacks that do not change on volume drags, timer ticks, or listener state. */
export function useDashboardActions(): DashboardActionsContextValue {
  const ctx = useContext(DashboardActionsContext);
  if (!ctx) throw new Error("useDashboardActions must be used inside <DashboardProvider>");
  return ctx;
}

/** Per-command cooldown deadlines (changes only when a cooldown is reserved or rolled back). */
export function useCooldownDeadlines(): Record<string, number> {
  return useContext(CooldownDeadlinesContext);
}

/** 10Hz clock that ticks only while a cooldown is active (consumed only by cooling pads). */
export function useCooldownNow(): number {
  return useContext(CooldownClockContext);
}

/** Isolated state holder so 100ms ticks never re-render the dashboard shell or unrelated pages. */
function CooldownClockProvider({
  ledger,
  cooldownUntil,
  globalCooldownUntil,
  children,
}: {
  ledger: CooldownLedger;
  cooldownUntil: Record<string, number>;
  globalCooldownUntil: number;
  children: ReactNode;
}) {
  const [now, setNow] = useState(0);

  useEffect(() => {
    const hasActive = () => ledger.hasActive(Date.now());
    if (!hasActive()) return;
    setNow(Date.now());
    const interval = window.setInterval(() => {
      setNow(Date.now());
      if (!hasActive()) window.clearInterval(interval);
    }, 100);
    return () => window.clearInterval(interval);
  }, [ledger, cooldownUntil, globalCooldownUntil]);

  return <CooldownClockContext.Provider value={now}>{children}</CooldownClockContext.Provider>;
}

function isMissingTableError(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    /does not exist|schema cache/i.test(error.message ?? "")
  );
}

function describeDbError(error: { code?: string | null; message?: string | null } | null | undefined, fallback: string): string {
  if (!error) return fallback;
  const message = error.message ?? "";
  if (error.code === "23505") return "A command with that trigger already exists on your deck. Pick a different !trigger.";
  if (error.code === "23514") return "Those values aren’t allowed. Check the trigger, volume, cooldowns and point cost.";
  if (/chat_commands|chat_timers|bot_chat_enabled|bot_redeem_|bot_prefix|reply_template/i.test(message)) {
    return "Supabase is missing the chat bot update. Run supabase/migrations/0005_chat_bot.sql in the SQL Editor, then try again.";
  }
  if (/user_cooldown_sec|viewer_cooldown_sec/i.test(message)) {
    return "Supabase is missing the viewer cooldown update. Run supabase/migrations/0003_cooldowns.sql in the SQL Editor, then try again.";
  }
  if (
    error.code === "PGRST202" ||
    error.code === "PGRST204" ||
    error.code === "42703" ||
    (/viewer_points|point_cost|overlay_leaderboard|points_per_message|points_chat|points_starting/i.test(message) &&
      (error.code === "42P01" || error.code === "PGRST205"))
  ) {
    return "Supabase is missing the viewer points update. Run supabase/migrations/0002_points.sql in the SQL Editor, then try again.";
  }
  if (error.code === "42501" || error.code === "42P01" || error.code === "PGRST205") {
    return "Supabase couldn’t find that table or blocked the request. Run supabase/migrations/0001_init.sql first.";
  }
  return message ? `${fallback} (${message})` : fallback;
}

function cleanDraftPatch(patch: Partial<CommandDraft>): Partial<CommandDraft> {
  const clean: Partial<CommandDraft> = {};
  if (patch.trigger !== undefined) clean.trigger = normalizeTrigger(patch.trigger);
  if (patch.label !== undefined) clean.label = patch.label.trim().slice(0, 60);
  if (patch.audio_url !== undefined) clean.audio_url = patch.audio_url.trim();
  if (patch.volume !== undefined) clean.volume = Math.round(clamp(Number(patch.volume), 0, 100));
  if (patch.cooldown_sec !== undefined) clean.cooldown_sec = Math.round(clamp(Number(patch.cooldown_sec), 0, 3600));
  if (patch.user_cooldown_sec !== undefined) {
    clean.user_cooldown_sec = Math.round(clamp(Number(patch.user_cooldown_sec), 0, 3600));
  }
  if (patch.point_cost !== undefined) clean.point_cost = Math.round(clamp(Number(patch.point_cost), 0, POINTS_LIMITS.MAX_COST));
  if (patch.enabled !== undefined) clean.enabled = Boolean(patch.enabled);
  if (patch.category !== undefined) clean.category = normalizeCategory(patch.category);
  if (patch.reply_template !== undefined) {
    const trimmed = (patch.reply_template ?? "").trim().slice(0, BOT_LIMITS.MAX_TEMPLATE);
    clean.reply_template = trimmed || null;
  }
  return clean;
}

function cleanChatCommandPatch(patch: Partial<ChatCommandDraft>): Partial<ChatCommandDraft> {
  const clean: Partial<ChatCommandDraft> = {};
  if (patch.trigger !== undefined) clean.trigger = normalizeTrigger(patch.trigger);
  if (patch.response !== undefined) clean.response = patch.response.trim().slice(0, BOT_LIMITS.MAX_MESSAGE);
  if (patch.cooldown_sec !== undefined) {
    clean.cooldown_sec = Math.round(clamp(Number(patch.cooldown_sec), 0, BOT_LIMITS.MAX_COOLDOWN_SEC));
  }
  if (patch.user_cooldown_sec !== undefined) {
    clean.user_cooldown_sec = Math.round(clamp(Number(patch.user_cooldown_sec), 0, BOT_LIMITS.MAX_COOLDOWN_SEC));
  }
  if (patch.post_to_chat !== undefined) clean.post_to_chat = Boolean(patch.post_to_chat);
  if (patch.post_to_overlay !== undefined) clean.post_to_overlay = Boolean(patch.post_to_overlay);
  if (patch.enabled !== undefined) clean.enabled = Boolean(patch.enabled);
  return clean;
}

function cleanChatTimerPatch(patch: Partial<ChatTimerDraft>): Partial<ChatTimerDraft> {
  const clean: Partial<ChatTimerDraft> = {};
  if (patch.name !== undefined) clean.name = patch.name.trim().slice(0, BOT_LIMITS.MAX_TIMER_NAME);
  if (patch.message !== undefined) clean.message = patch.message.trim().slice(0, BOT_LIMITS.MAX_MESSAGE);
  if (patch.interval_minutes !== undefined) {
    clean.interval_minutes = Math.round(
      clamp(Number(patch.interval_minutes), BOT_LIMITS.MIN_INTERVAL_MINUTES, BOT_LIMITS.MAX_INTERVAL_MINUTES),
    );
  }
  if (patch.min_chat_messages !== undefined) {
    clean.min_chat_messages = Math.round(clamp(Number(patch.min_chat_messages), 0, BOT_LIMITS.MAX_MIN_CHATS));
  }
  if (patch.trigger_mode !== undefined) {
    clean.trigger_mode = patch.trigger_mode === "or" ? "or" : "and";
  }
  if (patch.post_to_chat !== undefined) clean.post_to_chat = Boolean(patch.post_to_chat);
  if (patch.post_to_overlay !== undefined) clean.post_to_overlay = Boolean(patch.post_to_overlay);
  if (patch.enabled !== undefined) clean.enabled = Boolean(patch.enabled);
  return clean;
}

export function DashboardProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [commands, setCommands] = useState<Command[]>([]);
  const [chatCommands, setChatCommands] = useState<ChatCommand[]>([]);
  const [chatTimers, setChatTimers] = useState<ChatTimer[]>([]);
  const [botLastError, setBotLastError] = useState<string | null>(null);

  const [ytSession, setYtSession] = useState<YouTubeSession | null>(null);
  const [tokenRevoked, setTokenRevoked] = useState(false);
  const [, setTokenTick] = useState(0);
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  const [masterVolume, setMasterVolumeState] = useState(80);
  const [globalCooldownSec, setGlobalCooldownSecState] = useState(2);
  const [viewerCooldownSec, setViewerCooldownSecState] = useState(0);
  const [muted, setMutedState] = useState(false);
  const [autoListen, setAutoListenState] = useState(true);
  const [autoListenLoaded, setAutoListenLoaded] = useState(false);

  const [broadcastStatus, setBroadcastStatus] = useState<BroadcastStatus>("offline");
  const [cooldownUntil, setCooldownUntil] = useState<Record<string, number>>({});
  const [globalCooldownUntil, setGlobalCooldownUntil] = useState(0);
  const [logsVersion, setLogsVersion] = useState(0);
  const [pointsVersion, setPointsVersion] = useState(0);

  /* ── Refs mirroring state for the async engine ─────────────────────────── */
  const profileRef = useRef<Profile | null>(null);
  const commandsRef = useRef<Command[]>([]);
  const chatCommandsRef = useRef<ChatCommand[]>([]);
  const chatTimersRef = useRef<ChatTimer[]>([]);
  const chatMessageCountRef = useRef(0);
  const timerStateRef = useRef<Map<string, { lastSentAt: number; chatCountAtSend: number }>>(new Map());
  const liveChatIdRef = useRef<string | null>(null);
  const tokenFreshRef = useRef(false);
  const masterVolumeRef = useRef(80);
  const mutedRef = useRef(false);
  const playerRef = useRef<SoundBoardPlayer | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  /* Cooldown ledger: four-layer reservations with rollback for failed point charges. */
  const [cooldownLedger] = useState(() => new CooldownLedger());
  const persistVolumeTimer = useRef<number | null>(null);
  const pointsBroadcastTimer = useRef<number | null>(null);
  const linkedTokenRef = useRef<string | null>(null);
  const nextAwardAtRef = useRef<Map<string, number>>(new Map());

  const getPlayer = useCallback((): SoundBoardPlayer => {
    if (!playerRef.current) playerRef.current = new SoundBoardPlayer();
    return playerRef.current;
  }, []);

  const applyProfile = useCallback((next: Profile | null) => {
    profileRef.current = next;
    setProfile(next);
  }, []);

  const applyCommands = useCallback((updater: (prev: Command[]) => Command[]) => {
    const next = updater(commandsRef.current);
    commandsRef.current = next;
    setCommands(next);
  }, []);

  const applyChatCommands = useCallback((updater: (prev: ChatCommand[]) => ChatCommand[]) => {
    const next = updater(chatCommandsRef.current);
    chatCommandsRef.current = next;
    setChatCommands(next);
  }, []);

  const applyChatTimers = useCallback((updater: (prev: ChatTimer[]) => ChatTimer[]) => {
    const next = updater(chatTimersRef.current);
    chatTimersRef.current = next;
    setChatTimers(next);
  }, []);

  /* ── YouTube session status (token itself is in an HttpOnly cookie) ────── */
  useEffect(() => {
    const controller = new AbortController();
    void fetchYouTubeSession(controller.signal).then((session) => {
      if (!controller.signal.aborted) setYtSession(session);
    });
    return () => controller.abort();
  }, []);

  /* ── Initial load: auth → [profile ∥ commands] ─────────────────────────── */
  useEffect(() => {
    try {
      const storedMute = window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
      mutedRef.current = storedMute;
      setMutedState(storedMute);
      const storedAuto = window.localStorage.getItem(AUTO_LISTEN_STORAGE_KEY);
      if (storedAuto === "0") setAutoListenState(false);
    } catch {
      /* storage blocked */
    } finally {
      setAutoListenLoaded(true);
    }

    let cancelled = false;
    const supabase = getSupabaseBrowserClient();

    async function load() {
      try {
        const {
          data: { user: authUser },
          error: authError,
        } = await supabase.auth.getUser();
        if (cancelled) return;
        if (authError || !authUser) {
          setFatalError("Your session has expired. Sign in again to open your studio.");
          setReady(true);
          return;
        }
        setUser(authUser);

        // Profile, commands, text commands, and timers are independent: load in parallel.
        const userId = authUser.id;
        const [loadedProfile, loadedCommands, loadedChatCommands, loadedChatTimers] = await Promise.all([
          (async (): Promise<Profile> => {
            const { data: profileRow, error: profileError } = await supabase
              .from("profiles")
              .select("*")
              .eq("id", userId)
              .maybeSingle();
            if (profileError) throw profileError;
            if (profileRow) return profileRow as Profile;
            // The on_auth_user_created trigger normally provisions this row; fall back just in case.
            const meta = (authUser.user_metadata ?? {}) as { full_name?: string; name?: string };
            const { data: created, error: createError } = await supabase
              .from("profiles")
              .insert({
                id: userId,
                email: authUser.email ?? null,
                full_name: meta.full_name ?? meta.name ?? null,
              })
              .select("*")
              .single();
            if (createError) throw createError;
            return created as Profile;
          })(),
          (async (): Promise<Command[]> => {
            const { data: cmdRows, error: cmdError } = await supabase
              .from("commands")
              .select("*")
              .eq("user_id", userId)
              .order("created_at", { ascending: true });
            if (cmdError) throw cmdError;
            return (cmdRows ?? []) as Command[];
          })(),
          (async (): Promise<ChatCommand[]> => {
            const { data: rows, error } = await supabase
              .from("chat_commands")
              .select("*")
              .eq("user_id", userId)
              .order("created_at", { ascending: true });
            if (error) {
              if (isMissingTableError(error)) return [];
              throw error;
            }
            return (rows ?? []) as ChatCommand[];
          })(),
          (async (): Promise<ChatTimer[]> => {
            const { data: rows, error } = await supabase
              .from("chat_timers")
              .select("*")
              .eq("user_id", userId)
              .order("created_at", { ascending: true });
            if (error) {
              if (isMissingTableError(error)) return [];
              throw error;
            }
            return (rows ?? []) as ChatTimer[];
          })(),
        ]);
        if (cancelled) return;

        applyProfile(loadedProfile);
        masterVolumeRef.current = loadedProfile.global_volume;
        setMasterVolumeState(loadedProfile.global_volume);
        setGlobalCooldownSecState(loadedProfile.global_cooldown_sec);
        setViewerCooldownSecState(loadedProfile.viewer_cooldown_sec ?? 0);

        commandsRef.current = loadedCommands;
        setCommands(loadedCommands);
        chatCommandsRef.current = loadedChatCommands;
        setChatCommands(loadedChatCommands);
        chatTimersRef.current = loadedChatTimers;
        setChatTimers(loadedChatTimers);
        setReady(true);
      } catch (err) {
        if (cancelled) return;
        console.error("[ApexBuddy] dashboard load failed:", err);
        setFatalError(
          err instanceof Error
            ? describeDbError({ message: err.message }, "Could not load your studio.")
            : "Could not load your studio.",
        );
        setReady(true);
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [applyCommands, applyProfile, getPlayer]);

  /* ── Token freshness (single timeout scheduled for exact expiry) ───────── */
  const ytSavedAt = ytSession?.savedAt ?? null;
  useEffect(() => {
    if (!ytSavedAt || tokenRevoked) return;
    const remainingMs = ytSavedAt + YT_SESSION_TTL_MS - Date.now();
    if (remainingMs <= 0) {
      setTokenTick((tick) => tick + 1);
      return;
    }
    const id = window.setTimeout(() => setTokenTick((tick) => tick + 1), remainingMs + 250);
    return () => window.clearTimeout(id);
  }, [ytSavedAt, tokenRevoked]);

  const tokenState: TokenState = !ytSession
    ? "missing"
    : tokenRevoked || !isYouTubeSessionFresh(ytSession)
      ? "expired"
      : "fresh";
  tokenFreshRef.current = tokenState === "fresh";

  const markTokenExpired = useCallback(() => {
    resetYouTubeDiscoveryCache();
    setTokenRevoked(true);
  }, []);

  const reconnectYouTube = useCallback(() => {
    setLinkError(null);
    void signInWithGoogle().catch((err: unknown) => {
      setLinkError(err instanceof Error ? err.message : "Could not open Google sign-in. Try again.");
    });
  }, []);

  /* ── Auto-link the YouTube channel once per fresh token ────────────────── */
  const linkChannel = useCallback(
    async () => {
      setLinking(true);
      setLinkError(null);
      try {
        const channel = await fetchMyChannel();
        const current = profileRef.current;
        if (!current) return;
        if (!channel) {
          setLinkError("No YouTube channel found on this Google account. You can still use the deck manually.");
          return;
        }
        // Keep an existing avatar if this API response omitted thumbnails; only
        // overwrite it with a real URL so a transient empty value can't wipe it.
        const nextAvatar = channel.avatar || current.yt_channel_avatar || "";
        const needsUpdate =
          current.yt_channel_id !== channel.id ||
          current.yt_channel_title !== channel.title ||
          (current.yt_channel_avatar ?? "") !== nextAvatar ||
          current.yt_subscriber_count !== channel.subscriberCount;
        if (!needsUpdate) return;

        const supabase = getSupabaseBrowserClient();
        const patch = {
          yt_channel_id: channel.id,
          yt_channel_title: channel.title,
          yt_channel_avatar: nextAvatar || null,
          yt_subscriber_count: channel.subscriberCount,
        };
        const { data: updatedRow, error } = await supabase
          .from("profiles")
          .update(patch)
          .eq("id", current.id)
          .select("*")
          .single();
        if (error) throw error;
        applyProfile((updatedRow ?? { ...current, ...patch }) as Profile);
      } catch (err) {
        if (err instanceof YouTubeAuthError) {
          markTokenExpired();
          setLinkError("YouTube access expired while linking your channel. Reconnect YouTube.");
        } else {
          setLinkError(err instanceof Error ? err.message : "Could not link your YouTube channel.");
        }
      } finally {
        setLinking(false);
      }
    },
    [applyProfile, markTokenExpired],
  );

  const hasProfile = profile !== null;
  useEffect(() => {
    if (!hasProfile || tokenState !== "fresh" || !ytSession) return;
    const stamp = String(ytSession.savedAt);
    if (linkedTokenRef.current === stamp) return;
    linkedTokenRef.current = stamp;
    void linkChannel();
  }, [hasProfile, tokenState, ytSession, linkChannel]);

  const refreshChannel = useCallback(async () => {
    if (!ytSession || tokenState !== "fresh") {
      setLinkError("Reconnect YouTube to refresh channel details.");
      return;
    }
    await linkChannel();
  }, [linkChannel, tokenState, ytSession]);

  /* ── Realtime Broadcast channel: apexbuddy:<overlay_key> ───────────────── */
  useEffect(() => {
    const key = profile?.overlay_key;
    if (!key) return;

    const supabase = getSupabaseBrowserClient();
    let cancelled = false;
    let live = false;
    let relay: ReturnType<typeof connectRelayChannel<RealtimeChannel>> | null = null;
    let lastLoggedError = "";

    const { data: authSub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.access_token) {
        void supabase.realtime.setAuth(session.access_token);
      }
    });

    const start = async () => {
      // Ensure Realtime has the latest JWT before joining a private RLS-protected channel.
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.access_token) await supabase.realtime.setAuth(session.access_token);
      } catch {
        /* continue — Realtime will use whatever auth token it already holds */
      }
      if (cancelled) return;

      relay = connectRelayChannel<RealtimeChannel>({
        create: () =>
          supabase.channel(overlayChannelName(key), {
            // Private channel: Realtime Authorization RLS policies (0004) decide who may
            // publish (the signed-in owner) and who may subscribe (the OBS overlay key).
            config: { private: true, broadcast: { self: false, ack: false } },
          }),
        dispose: async (channel) => {
          await supabase.removeChannel(channel);
        },
        onStatus: (status) => {
          live = status === "live";
          if (live) lastLoggedError = "";
          setBroadcastStatus(status);
        },
        onError: (status, err) => {
          const detail = err instanceof Error ? err.message : String(err ?? status);
          if (detail !== lastLoggedError) {
            lastLoggedError = detail;
            console.warn(`[ApexBuddy] OBS relay ${status}:`, detail);
          }
        },
        onChannel: (channel) => {
          channelRef.current = channel;
        },
      });
    };

    const onOnline = () => {
      if (!live) relay?.reconnect();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && !live) relay?.reconnect();
    };

    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibilityChange);
    void start();

    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      authSub.subscription.unsubscribe();
      relay?.dispose();
      channelRef.current = null;
    };
  }, [profile?.overlay_key]);

  /* ── Preload local monitor audio only when enabled URLs or mute change ─── */
  const audioSignature = useMemo(
    () =>
      commands
        .filter((c) => c.enabled && c.audio_url)
        .map((c) => `${c.id}\u0000${c.audio_url}`)
        .join("\n"),
    [commands],
  );
  useEffect(() => {
    const items = audioSignature
      ? audioSignature.split("\n").map((entry) => {
          const sep = entry.indexOf("\u0000");
          return { id: entry.slice(0, sep), audio_url: entry.slice(sep + 1) };
        })
      : [];
    // When muted, skip network requests for local monitor audio; otherwise fetch metadata
    // only and promote individual pads to eager buffering on hover/focus.
    getPlayer().preload(items, muted ? "none" : "metadata");
  }, [audioSignature, muted, getPlayer]);

  const preloadPad = useCallback(
    (id: string, audioUrl: string) => {
      if (mutedRef.current || !audioUrl) return;
      getPlayer().preloadOne(id, audioUrl);
    },
    [getPlayer],
  );

  useEffect(() => {
    return () => {
      if (persistVolumeTimer.current) window.clearTimeout(persistVolumeTimer.current);
      if (pointsBroadcastTimer.current) window.clearTimeout(pointsBroadcastTimer.current);
      playerRef.current?.dispose();
    };
  }, []);

  /* ── Low-level helpers ─────────────────────────────────────────────────── */
  const sendBroadcast = useCallback(async (event: string, payload: unknown): Promise<boolean> => {
    const channel = channelRef.current;
    if (!channel) return false;
    try {
      const result = await channel.send({ type: "broadcast", event, payload });
      if (result !== "ok") console.warn(`[ApexBuddy] Realtime broadcast "${event}" → ${result}`);
      return result === "ok";
    } catch (err) {
      console.warn(`[ApexBuddy] Realtime broadcast "${event}" failed:`, err);
      return false;
    }
  }, []);

  const writeLog = useCallback(
    async (trigger: string, triggeredBy: string, source: TriggerSource, status: TriggerStatus) => {
      const current = profileRef.current;
      if (!current) return;
      try {
        const supabase = getSupabaseBrowserClient();
        const { error } = await supabase.from("trigger_logs").insert({
          user_id: current.id,
          command_trigger: trigger,
          triggered_by: triggeredBy.slice(0, 120),
          source,
          status,
        });
        if (error) {
          console.warn("[ApexBuddy] Could not write trigger log:", error.message);
        } else {
          setLogsVersion((v) => v + 1);
        }
      } catch (err) {
        console.warn("[ApexBuddy] Could not write trigger log:", err);
      }
    },
    [],
  );

  const bumpPlayCount = useCallback((commandId: string) => {
    applyCommands((prev) => prev.map((c) => (c.id === commandId ? { ...c, play_count: c.play_count + 1 } : c)));
    void (async () => {
      try {
        const supabase = getSupabaseBrowserClient();
        const { data, error } = await supabase.rpc("increment_command_play", { p_command_id: commandId });
        if (error) throw error;
        if (typeof data === "number") {
          applyCommands((prev) => prev.map((c) => (c.id === commandId ? { ...c, play_count: data } : c)));
        }
      } catch (err) {
        // Local optimistic count stays; the DB value is re-synced on next load.
        console.warn("[ApexBuddy] Could not sync play count:", err);
      }
    })();
  }, [applyCommands]);

  /* ── Viewer points ─────────────────────────────────────────────────────── */
  /** Bumps the points page / refreshes data and nudges the overlay leaderboard (debounced). */
  const notifyPointsChanged = useCallback(() => {
    setPointsVersion((v) => v + 1);
    if (pointsBroadcastTimer.current) window.clearTimeout(pointsBroadcastTimer.current);
    pointsBroadcastTimer.current = window.setTimeout(() => {
      pointsBroadcastTimer.current = null;
      void sendBroadcast(OVERLAY_EVENTS.POINTS_UPDATED, { ts: Date.now() });
    }, 600);
  }, [sendBroadcast]);

  const updatePointsSettings = useCallback(
    async (patch: PointsSettingsPatch): Promise<Profile> => {
      const current = profileRef.current;
      if (!current) throw new Error("You are not signed in.");

      const clean: PointsSettingsPatch = {};
      if (patch.points_per_message !== undefined) {
        clean.points_per_message = Math.round(clamp(Number(patch.points_per_message), 0, POINTS_LIMITS.MAX_PER_MESSAGE));
      }
      if (patch.points_chat_cooldown_sec !== undefined) {
        clean.points_chat_cooldown_sec = Math.round(clamp(Number(patch.points_chat_cooldown_sec), 0, POINTS_LIMITS.MAX_COOLDOWN_SEC));
      }
      if (patch.points_starting_balance !== undefined) {
        clean.points_starting_balance = Math.round(clamp(Number(patch.points_starting_balance), 0, POINTS_LIMITS.MAX_STARTING_BALANCE));
      }
      if (patch.overlay_leaderboard_enabled !== undefined) {
        clean.overlay_leaderboard_enabled = Boolean(patch.overlay_leaderboard_enabled);
      }
      if (patch.overlay_leaderboard_size !== undefined) {
        clean.overlay_leaderboard_size = Math.round(clamp(Number(patch.overlay_leaderboard_size), 1, POINTS_LIMITS.MAX_LEADERBOARD_SIZE));
      }
      if (Object.keys(clean).length === 0) return current;

      let data: unknown;
      let error: { code?: string | null; message?: string | null } | null = null;
      try {
        const supabase = getSupabaseBrowserClient();
        const result = await supabase
          .from("profiles")
          .update(clean)
          .eq("id", current.id)
          .select("*")
          .single();
        data = result.data;
        error = result.error;
      } catch (err) {
        throw new Error(err instanceof Error ? err.message : "Could not save point settings.");
      }
      if (error) throw new Error(describeDbError(error, "Could not save point settings."));
      if (!data) throw new Error("Could not save point settings.");

      const updated = data as Profile;
      nextAwardAtRef.current.clear();
      applyProfile(updated);
      // Settings affect the overlay leaderboard (and config), so nudge it to refresh.
      void sendBroadcast(OVERLAY_EVENTS.CONFIG_CHANGED, { ts: Date.now() });
      return updated;
    },
    [applyProfile, sendBroadcast],
  );

  const adjustViewerPoints = useCallback(
    async ({ viewerKey, displayName, delta }: AdjustPointsInput): Promise<AdjustPointsResult> => {
      const current = profileRef.current;
      if (!current) throw new Error("You are not signed in.");
      const key = viewerKey.trim().slice(0, 160);
      if (!key) throw new Error("Choose a viewer first.");
      const amount = Math.round(Number(delta));
      if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > POINTS_LIMITS.MAX_ADJUST) {
        throw new Error("Enter a whole number of points between 1 and 1,000,000.");
      }
      const name = displayName.trim().slice(0, 80) || "Viewer";

      let data: unknown;
      let error: { code?: string | null; message?: string | null } | null = null;
      try {
        const supabase = getSupabaseBrowserClient();
        const result = await supabase.rpc("adjust_viewer_points", {
          p_viewer_key: key,
          p_display_name: name,
          p_delta: amount,
        });
        data = result.data;
        error = result.error;
      } catch (err) {
        throw new Error(err instanceof Error ? err.message : "Could not adjust points.");
      }
      if (error) throw new Error(describeDbError(error, "Could not adjust points."));

      const result = data as AdjustPointsResult | null;
      if (!result || typeof result.points !== "number") {
        throw new Error("Points adjustment returned an unexpected response.");
      }
      notifyPointsChanged();
      return result;
    },
    [notifyPointsChanged],
  );

  const dispatchBotMessage = useCallback(
    async (opts: {
      kind: BotMessageKind;
      title: string;
      message: string;
      viewer?: string;
      postToOverlay: boolean;
      postToChat: boolean;
    }): Promise<{ sentChat: boolean; error?: string }> => {
      const current = profileRef.current;
      const formatted = composeBotMessage(current?.bot_prefix ?? BOT_DEFAULTS.bot_prefix, opts.message);
      if (!formatted) return { sentChat: false };

      if (opts.postToOverlay) {
        const payload: BotMessagePayload = {
          eventId: uid("bot"),
          kind: opts.kind,
          title: opts.title,
          message: formatted,
          viewer: opts.viewer?.slice(0, 60),
          ts: Date.now(),
        };
        void sendBroadcast(OVERLAY_EVENTS.BOT_MESSAGE, payload);
      }

      const canPostChat =
        opts.postToChat &&
        Boolean(current?.bot_chat_enabled ?? BOT_DEFAULTS.bot_chat_enabled) &&
        Boolean(liveChatIdRef.current) &&
        tokenFreshRef.current;
      if (!canPostChat || !liveChatIdRef.current) return { sentChat: false };

      const result = await sendBotChatMessage(liveChatIdRef.current, formatted);
      if (result.status === 401) {
        markTokenExpired();
        const msg = "YouTube access expired — reconnect YouTube to send chat messages.";
        setBotLastError(msg);
        return { sentChat: false, error: msg };
      }
      if (!result.ok) {
        const msg =
          result.status === 403
            ? "Chat send was blocked (403). Reconnect YouTube to grant chat-send permission, or check your quota."
            : result.error || "Could not send message to YouTube chat.";
        setBotLastError(msg);
        return { sentChat: false, error: msg };
      }
      setBotLastError(null);
      return { sentChat: true };
    },
    [markTokenExpired, sendBroadcast],
  );

  /* ── Core trigger engine ───────────────────────────────────────────────── */
  const executeTrigger = useCallback(
    async (
      commandId: string,
      opts: {
        viewer: string;
        viewerKey?: string | null;
        viewerBalance?: number | null;
        source: TriggerSource;
        enforceCooldown: boolean;
      },
    ): Promise<TriggerOutcome> => {
      const cmd = commandsRef.current.find((c) => c.id === commandId);
      const currentProfile = profileRef.current;
      if (!cmd || !currentProfile) return "not_found";
      if (!cmd.enabled) return "disabled";

      const timestamp = Date.now();
      const label = cmd.label || cmd.trigger;
      const viewerKey = opts.source === "youtube_chat" ? (opts.viewerKey ?? null) : null;

      /* 4-layer cooldowns are checked + reserved atomically (synchronously) before any
         await, so racing chat messages can't both slip through while points are being
         charged. Failed charges roll every reservation back; blocked triggers never
         consume cooldowns. Manual pad clicks skip all of this. */
      let reservation: CooldownReservation | null = null;
      if (opts.enforceCooldown) {
        const decision = cooldownLedger.reserve({
          commandId: cmd.id,
          viewerKey,
          now: timestamp,
          rules: {
            commandMs: Math.max(0, cmd.cooldown_sec) * 1000,
            viewerCommandMs: Math.max(0, cmd.user_cooldown_sec ?? 0) * 1000,
            viewerBoardMs: Math.max(0, currentProfile.viewer_cooldown_sec ?? 0) * 1000,
            globalMs: Math.max(0, currentProfile.global_cooldown_sec) * 1000,
          },
        });
        if (!decision.allowed) {
          void writeLog(cmd.trigger, opts.viewer, opts.source, "cooldown");
          return "cooldown";
        }
        reservation = decision.reservation;
        if (reservation.reservedCommand) setCooldownUntil({ ...cooldownLedger.commandCooldowns });
        if (reservation.reservedGlobal) setGlobalCooldownUntil(reservation.globalUntil ?? 0);
      }

      const rollbackReservedCooldowns = () => {
        reservation?.rollback();
        if (reservation?.reservedCommand) setCooldownUntil({ ...cooldownLedger.commandCooldowns });
        if (reservation?.reservedGlobal) setGlobalCooldownUntil(cooldownLedger.globalDeadline);
      };

      /* Loyalty points: only chat triggers with a point cost are charged, and only
         once every cooldown check passed (i.e. when the sound will actually play).
         Manual pad clicks and free commands never touch a viewer's balance. */
      const cost = viewerKey ? Math.max(0, Math.round(Number(cmd.point_cost) || 0)) : 0;
      let remainingBalance: number | null = opts.viewerBalance ?? null;

      if (viewerKey && cost > 0) {
        let spend: SpendPointsResult | null = null;
        try {
          const supabase = getSupabaseBrowserClient();
          const { data, error } = await supabase.rpc("spend_viewer_points", {
            p_viewer_key: viewerKey,
            p_cost: cost,
          });
          if (error) throw error;
          spend = (data ?? null) as SpendPointsResult | null;
        } catch (err) {
          rollbackReservedCooldowns();
          console.warn("[ApexBuddy] Could not charge points for", cmd.trigger, err);
          return "points_error";
        }

        if (!spend || spend.ok !== true) {
          rollbackReservedCooldowns();
          if (spend?.reason === "insufficient") {
            const balance = Math.max(0, Math.round(Number(spend.points) || 0));
            void writeLog(cmd.trigger, opts.viewer, opts.source, "insufficient_points");
            const denied: PointsDeniedPayload = {
              eventId: uid("evt"),
              trigger: cmd.trigger,
              label,
              viewer: opts.viewer.slice(0, 80),
              cost,
              balance,
              ts: Date.now(),
            };
            void sendBroadcast(OVERLAY_EVENTS.POINTS_DENIED, denied);
            notifyPointsChanged();
            return "insufficient_points";
          }
          // "not_found": the viewer's balance row never registered (e.g. the award RPC
          // failed). Treat it as a transient points error instead of playing for free.
          console.warn("[ApexBuddy] Point spend rejected:", spend);
          return "points_error";
        }
        remainingBalance = Math.max(0, Math.round(Number(spend.points) || 0));
        notifyPointsChanged();
      }

      const effectiveGlobal = mutedRef.current ? 0 : masterVolumeRef.current;
      const payload: PlaySoundPayload = {
        eventId: uid("evt"),
        commandId: cmd.id,
        trigger: cmd.trigger,
        label,
        audioUrl: cmd.audio_url,
        volume: cmd.volume,
        globalVolume: effectiveGlobal,
        viewer: opts.viewer.slice(0, 80),
        source: opts.source,
        ts: timestamp,
      };

      // Fan out to OBS first (fire-and-forget), then play the local monitor copy.
      void sendBroadcast(OVERLAY_EVENTS.PLAY_SOUND, payload);
      if (effectiveGlobal > 0) {
        getPlayer().play(cmd.id, cmd.audio_url, effectiveVolume(cmd.volume, effectiveGlobal));
      }

      void writeLog(cmd.trigger, opts.viewer, opts.source, "played");
      bumpPlayCount(cmd.id);

      // Plain-text redemption announcement (overlay = 0 quota; YouTube chat = toggleable).
      if (opts.source === "youtube_chat") {
        const announceOverlay =
          currentProfile.bot_redeem_announce_overlay ?? BOT_DEFAULTS.bot_redeem_announce_overlay;
        const announceChat =
          currentProfile.bot_redeem_announce_chat ?? BOT_DEFAULTS.bot_redeem_announce_chat;
        if (announceOverlay || announceChat) {
          const template =
            (cmd.reply_template ?? "").trim() ||
            (currentProfile.bot_redeem_template ?? "").trim() ||
            BOT_DEFAULTS.bot_redeem_template;
          const rendered = renderBotTemplate(template, {
            user: opts.viewer,
            trigger: cmd.trigger,
            label,
            sound: label,
            points: cost,
            cost,
            balance: remainingBalance ?? 0,
            count: cmd.play_count + 1,
          });
          if (rendered) {
            void dispatchBotMessage({
              kind: "redeem",
              title: cmd.trigger,
              message: rendered,
              viewer: opts.viewer,
              postToOverlay: announceOverlay,
              postToChat: announceChat,
            });
          }
        }
      }
      return "played";
    },
    [bumpPlayCount, cooldownLedger, dispatchBotMessage, getPlayer, notifyPointsChanged, sendBroadcast, writeLog],
  );

  const triggerManual = useCallback(
    async (command: Command): Promise<TriggerOutcome> => {
      // Streamer clicks always fire (so pads can layer) and are always free; cooldowns guard against chat spam.
      return executeTrigger(command.id, { viewer: "Manual", source: "dashboard", enforceCooldown: false });
    },
    [executeTrigger],
  );

  const bumpChatCommandUse = useCallback(
    (commandId: string) => {
      applyChatCommands((prev) =>
        prev.map((c) => (c.id === commandId ? { ...c, use_count: c.use_count + 1 } : c)),
      );
      void (async () => {
        try {
          const supabase = getSupabaseBrowserClient();
          const { data, error } = await supabase.rpc("increment_chat_command_use", { p_command_id: commandId });
          if (error) throw error;
          if (typeof data === "number") {
            applyChatCommands((prev) => prev.map((c) => (c.id === commandId ? { ...c, use_count: data } : c)));
          }
        } catch (err) {
          console.warn("[ApexBuddy] Could not sync chat command count:", err);
        }
      })();
    },
    [applyChatCommands],
  );

  const bumpTimerSend = useCallback(
    (timerId: string) => {
      applyChatTimers((prev) =>
        prev.map((t) => (t.id === timerId ? { ...t, send_count: t.send_count + 1 } : t)),
      );
      void (async () => {
        try {
          const supabase = getSupabaseBrowserClient();
          const { data, error } = await supabase.rpc("increment_chat_timer_send", { p_timer_id: timerId });
          if (error) throw error;
          if (typeof data === "number") {
            applyChatTimers((prev) => prev.map((t) => (t.id === timerId ? { ...t, send_count: data } : t)));
          }
        } catch (err) {
          console.warn("[ApexBuddy] Could not sync timer send count:", err);
        }
      })();
    },
    [applyChatTimers],
  );

  const handleChatMessage = useCallback(
    (event: ChatMessageEvent) => {
      const viewer = event.authorName.trim().slice(0, 80) || "Viewer";
      const viewerKey = viewerKeyFor(event.authorChannelId, viewer);
      chatMessageCountRef.current += 1;

      void (async () => {
        const trigger = parseChatTrigger(event.message);
        const matchedPad = trigger ? commandsRef.current.find((c) => c.trigger === trigger && c.enabled) : undefined;
        const needsFreshBalance = Boolean(matchedPad && (matchedPad.point_cost ?? 0) > 0);
        const nowMs = Date.now();
        const nextEligibleAt = nextAwardAtRef.current.get(viewerKey) ?? 0;

        let viewerBalance: number | null = null;
        /* 1. Loyalty points: skip redundant Postgres RPCs during a viewer's active
              earn cooldown unless they triggered a paid pad (which needs fresh balance). */
        if (needsFreshBalance || nowMs >= nextEligibleAt) {
          try {
            const supabase = getSupabaseBrowserClient();
            const { data, error } = await supabase.rpc("award_chat_points", {
              p_viewer_key: viewerKey,
              p_display_name: viewer,
            });
            if (error) throw error;
            const award = (data ?? null) as ChatAwardResult | null;
            if (award && typeof award.points === "number") viewerBalance = award.points;
            const cooldownMs = Math.max(0, Number(profileRef.current?.points_chat_cooldown_sec ?? 30)) * 1000;
            if (award && cooldownMs > 0) {
              if (nextAwardAtRef.current.size > 1000) nextAwardAtRef.current.clear();
              nextAwardAtRef.current.set(viewerKey, nowMs + cooldownMs);
            }
            if (award && ((Number(award.awarded) || 0) > 0 || award.created)) notifyPointsChanged();
          } catch (err) {
            console.warn("[ApexBuddy] Could not award chat points:", err);
          }
        }

        /* 2. Command handling: soundboard pads first, then custom text commands. */
        if (!trigger) return;
        if (matchedPad) {
          void executeTrigger(matchedPad.id, {
            viewer,
            viewerKey,
            viewerBalance,
            source: "youtube_chat",
            enforceCooldown: true,
          });
          return;
        }

        const origin = typeof window !== "undefined" ? window.location.origin : undefined;
        const slug = profileRef.current ? resolveChannelSlug(profileRef.current) : null;
        const commandsUrl = slug ? buildPublicCommandsUrl(slug, origin) : "";

        const textCmd = chatCommandsRef.current.find((c) => c.trigger === trigger && c.enabled);
        if (textCmd) {
          const decision = cooldownLedger.reserve({
            commandId: `text:${textCmd.id}`,
            viewerKey,
            now: Date.now(),
            rules: {
              commandMs: Math.max(0, textCmd.cooldown_sec) * 1000,
              viewerCommandMs: Math.max(0, textCmd.user_cooldown_sec) * 1000,
              viewerBoardMs: 0,
              globalMs: 0,
            },
          });
          if (!decision.allowed) return;

          const rendered = renderBotTemplate(textCmd.response, {
            user: viewer,
            trigger: textCmd.trigger,
            points: viewerBalance ?? 0,
            balance: viewerBalance ?? 0,
            count: textCmd.use_count + 1,
            url: commandsUrl,
          });
          if (!rendered) return;
          bumpChatCommandUse(textCmd.id);
          void dispatchBotMessage({
            kind: "command",
            title: textCmd.trigger,
            message: rendered,
            viewer,
            postToOverlay: textCmd.post_to_overlay,
            postToChat: textCmd.post_to_chat,
          });
          return;
        }

        // Built-in !commands reply: automatically shares the streamer's public command library link.
        if (trigger === "!commands" && commandsUrl) {
          const decision = cooldownLedger.reserve({
            commandId: "builtin:commands",
            viewerKey,
            now: Date.now(),
            rules: { commandMs: 10_000, viewerCommandMs: 20_000, viewerBoardMs: 0, globalMs: 0 },
          });
          if (!decision.allowed) return;
          const current = profileRef.current;
          void dispatchBotMessage({
            kind: "command",
            title: "!commands",
            message: `Commands list: ${commandsUrl}`,
            viewer,
            postToOverlay: current?.bot_redeem_announce_overlay ?? BOT_DEFAULTS.bot_redeem_announce_overlay,
            postToChat: Boolean(current?.bot_chat_enabled ?? BOT_DEFAULTS.bot_chat_enabled),
          });
        }
      })();
    },
    [bumpChatCommandUse, cooldownLedger, dispatchBotMessage, executeTrigger, notifyPointsChanged],
  );

  const listener = useYouTubeListener({
    session: ytSession,
    fresh: tokenState === "fresh",
    onTokenExpired: markTokenExpired,
    onChatMessage: handleChatMessage,
  });

  const setAutoListen = useCallback(
    (value: boolean) => {
      setAutoListenState(value);
      try {
        window.localStorage.setItem(AUTO_LISTEN_STORAGE_KEY, value ? "1" : "0");
      } catch {
        /* storage blocked */
      }
      if (!value) {
        listener.stop();
      } else if (tokenFreshRef.current && !listener.running) {
        listener.startAuto();
      }
    },
    [listener],
  );

  // Auto-start listening for live chat when enabled and a fresh YouTube token is present.
  useEffect(() => {
    if (!ready || !autoListenLoaded || !autoListen) return;
    if (tokenState !== "fresh") return;
    if (!listener.running && listener.status === "idle") {
      listener.startAuto();
    }
  }, [ready, autoListenLoaded, autoListen, tokenState, listener]);

  /* ── Timed & chat-count auto-messages (runs only while live with enabled timers) ── */
  const liveChatId = listener.status === "live" ? (listener.broadcast?.liveChatId ?? null) : null;
  const hasEnabledTimers = useMemo(() => chatTimers.some((timer) => timer.enabled), [chatTimers]);
  useEffect(() => {
    liveChatIdRef.current = liveChatId;
    if (!liveChatId || !hasEnabledTimers) return;

    const startedAt = Date.now();
    const startChatCount = chatMessageCountRef.current;
    timerStateRef.current.clear();
    for (const timer of chatTimersRef.current) {
      timerStateRef.current.set(timer.id, { lastSentAt: startedAt, chatCountAtSend: startChatCount });
    }

    const tick = window.setInterval(() => {
      const nowMs = Date.now();
      const chatCount = chatMessageCountRef.current;
      for (const timer of chatTimersRef.current) {
        if (!timer.enabled) continue;
        let state = timerStateRef.current.get(timer.id);
        if (!state) {
          state = { lastSentAt: nowMs, chatCountAtSend: chatCount };
          timerStateRef.current.set(timer.id, state);
          continue;
        }
        if (!isTimerDue(timer, state, nowMs, chatCount)) continue;
        state.lastSentAt = nowMs;
        state.chatCountAtSend = chatCount;
        bumpTimerSend(timer.id);
        void dispatchBotMessage({
          kind: "timer",
          title: timer.name || "Timer",
          message: timer.message,
          postToOverlay: timer.post_to_overlay,
          postToChat: timer.post_to_chat,
        });
      }
    }, 15_000);

    return () => window.clearInterval(tick);
  }, [bumpTimerSend, dispatchBotMessage, liveChatId, hasEnabledTimers]);

  const stopAll = useCallback(() => {
    getPlayer().stopAll();
    void sendBroadcast(OVERLAY_EVENTS.STOP_ALL, { ts: Date.now() });
  }, [getPlayer, sendBroadcast]);

  const testOverlay = useCallback(async () => {
    const level = mutedRef.current ? 0 : Math.max(35, masterVolumeRef.current);
    playChime((level / 100) * 0.7);
    const payload: TestSoundPayload = { ts: Date.now(), volume: level };
    await sendBroadcast(OVERLAY_EVENTS.TEST_SOUND, payload);
  }, [sendBroadcast]);

  /* ── Mixer handlers ────────────────────────────────────────────────────── */
  const setMuted = useCallback((value: boolean) => {
    mutedRef.current = value;
    setMutedState(value);
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, value ? "1" : "0");
    } catch {
      /* storage blocked */
    }
  }, []);

  const toggleMute = useCallback(() => setMuted(!mutedRef.current), [setMuted]);

  const setMasterVolume = useCallback(
    (value: number) => {
      const next = Math.round(clamp(Number(value), 0, 100));
      masterVolumeRef.current = next;
      setMasterVolumeState(next);

      if (persistVolumeTimer.current) window.clearTimeout(persistVolumeTimer.current);
      persistVolumeTimer.current = window.setTimeout(() => {
        const latest = profileRef.current;
        if (!latest) return;
        const savedVolume = masterVolumeRef.current;
        if (latest.global_volume !== savedVolume) {
          applyProfile({ ...latest, global_volume: savedVolume });
        }
        void (async () => {
          try {
            const supabase = getSupabaseBrowserClient();
            const { error } = await supabase
              .from("profiles")
              .update({ global_volume: savedVolume })
              .eq("id", latest.id);
            if (error) console.warn("[ApexBuddy] Could not save master volume:", error.message);
          } catch (err) {
            console.warn("[ApexBuddy] Could not save master volume:", err);
          }
        })();
      }, 500);
    },
    [applyProfile],
  );

  const setGlobalCooldownSec = useCallback(
    async (value: number) => {
      const current = profileRef.current;
      if (!current) return;
      const next = Math.round(clamp(Number(value), 0, 300));
      const previous = current.global_cooldown_sec;
      applyProfile({ ...current, global_cooldown_sec: next });
      setGlobalCooldownSecState(next);
      try {
        const supabase = getSupabaseBrowserClient();
        const { error } = await supabase
          .from("profiles")
          .update({ global_cooldown_sec: next })
          .eq("id", current.id);
        if (error) throw error;
      } catch (err) {
        applyProfile({ ...current, global_cooldown_sec: previous });
        setGlobalCooldownSecState(previous);
        throw new Error(describeDbError({ message: err instanceof Error ? err.message : undefined }, "Could not save cooldown."));
      }
    },
    [applyProfile],
  );

  const setViewerCooldownSec = useCallback(
    async (value: number) => {
      const current = profileRef.current;
      if (!current) return;
      const next = Math.round(clamp(Number(value), 0, 300));
      const previous = current.viewer_cooldown_sec ?? 0;
      // Pre-0003 schema: saving 0 changes nothing, so don't fail on the missing column.
      if (next === 0 && previous === 0 && current.viewer_cooldown_sec === undefined) {
        setViewerCooldownSecState(0);
        return;
      }
      applyProfile({ ...current, viewer_cooldown_sec: next });
      setViewerCooldownSecState(next);
      try {
        const supabase = getSupabaseBrowserClient();
        const { error } = await supabase
          .from("profiles")
          .update({ viewer_cooldown_sec: next })
          .eq("id", current.id);
        if (error) throw error;
      } catch (err) {
        applyProfile({ ...current, viewer_cooldown_sec: previous });
        setViewerCooldownSecState(previous);
        throw new Error(
          describeDbError(
            { message: err instanceof Error ? err.message : undefined },
            "Could not save the viewer cooldown.",
          ),
        );
      }
    },
    [applyProfile],
  );

  const regenerateOverlayKey = useCallback(async (): Promise<string | null> => {
    const current = profileRef.current;
    if (!current) return null;
    try {
      const newKey = crypto.randomUUID();
      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("profiles")
        .update({ overlay_key: newKey })
        .eq("id", current.id)
        .select("overlay_key")
        .single();
      if (error) throw error;
      const updatedKey = (data as { overlay_key: string }).overlay_key;
      applyProfile({ ...current, overlay_key: updatedKey });
      return updatedKey;
    } catch (err) {
      console.error("[ApexBuddy] Could not regenerate overlay key:", err);
      throw new Error(describeDbError({ message: err instanceof Error ? err.message : undefined }, "Could not regenerate overlay key."));
    }
  }, [applyProfile]);

  /* ── Command CRUD ──────────────────────────────────────────────────────── */
  const notifyConfigChanged = useCallback(() => {
    void sendBroadcast(OVERLAY_EVENTS.CONFIG_CHANGED, { ts: Date.now() });
  }, [sendBroadcast]);

  const maybeRemoveStoredAudio = useCallback((ownerId: string, url: string | null | undefined) => {
    if (!url) return;
    const marker = `/storage/v1/object/public/${SOUNDS_BUCKET}/`;
    const index = url.indexOf(marker);
    if (index === -1) return;
    let path = url.slice(index + marker.length).split("?")[0];
    try {
      path = decodeURIComponent(path);
    } catch {
      /* keep raw */
    }
    if (!path.startsWith(`${ownerId}/`)) return;
    void (async () => {
      try {
        const supabase = getSupabaseBrowserClient();
        await supabase.storage.from(SOUNDS_BUCKET).remove([path]);
      } catch {
        /* best-effort cleanup */
      }
    })();
  }, []);

  const createCommand = useCallback(
    async (draft: CommandDraft): Promise<Command> => {
      const current = profileRef.current;
      if (!current) throw new Error("You are not signed in.");
      const clean = cleanDraftPatch(draft) as CommandDraft;
      if (!clean.trigger || !/^![a-z0-9_]{1,23}$/.test(clean.trigger)) {
        throw new Error("Trigger must look like !scream (letters, numbers, underscores; max 24 chars).");
      }
      if (!clean.audio_url) throw new Error("Add an audio file or a direct audio URL.");

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("commands")
        .insert({
          user_id: current.id,
          trigger: clean.trigger,
          label: clean.label || clean.trigger,
          audio_url: clean.audio_url,
          volume: clean.volume,
          cooldown_sec: clean.cooldown_sec,
          ...(clean.user_cooldown_sec && clean.user_cooldown_sec > 0
            ? { user_cooldown_sec: clean.user_cooldown_sec }
            : {}),
          point_cost: clean.point_cost ?? 0,
          ...(clean.reply_template ? { reply_template: clean.reply_template } : {}),
          enabled: clean.enabled,
          category: clean.category || "Custom",
        })
        .select("*")
        .single();
      if (error) throw new Error(describeDbError(error, "Could not create the command."));

      const created = data as Command;
      applyCommands((prev) => [...prev, created]);
      notifyConfigChanged();
      return created;
    },
    [applyCommands, notifyConfigChanged],
  );

  const updateCommand = useCallback(
    async (id: string, patch: Partial<CommandDraft>): Promise<Command> => {
      const current = profileRef.current;
      if (!current) throw new Error("You are not signed in.");
      const existing = commandsRef.current.find((c) => c.id === id);
      if (!existing) throw new Error("That command no longer exists.");

      const clean = cleanDraftPatch(patch);
      if (clean.trigger !== undefined && !/^![a-z0-9_]{1,23}$/.test(clean.trigger)) {
        throw new Error("Trigger must look like !scream (letters, numbers, underscores; max 24 chars).");
      }
      if (clean.audio_url !== undefined && !clean.audio_url) {
        throw new Error("Add an audio file or a direct audio URL.");
      }
      if (clean.label !== undefined && !clean.label) clean.label = clean.trigger ?? existing.trigger;
      // Pre-0003 / pre-0005 schema: omit optional columns when untouched.
      if (clean.user_cooldown_sec === 0 && existing.user_cooldown_sec === undefined) {
        delete clean.user_cooldown_sec;
      }
      if (clean.reply_template === null && existing.reply_template === undefined) {
        delete clean.reply_template;
      }
      if (Object.keys(clean).length === 0) return existing;

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("commands")
        .update(clean)
        .eq("id", id)
        .eq("user_id", current.id)
        .select("*")
        .single();
      if (error) throw new Error(describeDbError(error, "Could not save the command."));

      const updated = data as Command;
      applyCommands((prev) => prev.map((c) => (c.id === id ? updated : c)));
      if (clean.audio_url !== undefined && clean.audio_url !== existing.audio_url) {
        maybeRemoveStoredAudio(current.id, existing.audio_url);
      }
      notifyConfigChanged();
      return updated;
    },
    [applyCommands, maybeRemoveStoredAudio, notifyConfigChanged],
  );

  const deleteCommand = useCallback(
    async (id: string): Promise<void> => {
      const current = profileRef.current;
      if (!current) throw new Error("You are not signed in.");
      const existing = commandsRef.current.find((c) => c.id === id);
      const supabase = getSupabaseBrowserClient();
      const { error } = await supabase.from("commands").delete().eq("id", id).eq("user_id", current.id);
      if (error) throw new Error(describeDbError(error, "Could not delete the command."));
      applyCommands((prev) => prev.filter((c) => c.id !== id));
      cooldownLedger.forgetCommand(id);
      if (existing) maybeRemoveStoredAudio(current.id, existing.audio_url);
      notifyConfigChanged();
    },
    [applyCommands, cooldownLedger, maybeRemoveStoredAudio, notifyConfigChanged],
  );

  const toggleCommand = useCallback(
    async (id: string, enabled: boolean): Promise<void> => {
      await updateCommand(id, { enabled });
    },
    [updateCommand],
  );

  const clearBotLastError = useCallback(() => setBotLastError(null), []);

  const updateBotSettings = useCallback(
    async (patch: BotSettingsPatch): Promise<Profile> => {
      const current = profileRef.current;
      if (!current) throw new Error("You are not signed in.");
      const clean: BotSettingsPatch = {};
      if (patch.bot_chat_enabled !== undefined) clean.bot_chat_enabled = Boolean(patch.bot_chat_enabled);
      if (patch.bot_prefix !== undefined) {
        clean.bot_prefix = patch.bot_prefix.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, BOT_LIMITS.MAX_PREFIX);
      }
      if (patch.bot_redeem_template !== undefined) {
        clean.bot_redeem_template =
          patch.bot_redeem_template.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, BOT_LIMITS.MAX_TEMPLATE) ||
          BOT_DEFAULTS.bot_redeem_template;
      }
      if (patch.bot_redeem_announce_chat !== undefined) {
        clean.bot_redeem_announce_chat = Boolean(patch.bot_redeem_announce_chat);
      }
      if (patch.bot_redeem_announce_overlay !== undefined) {
        clean.bot_redeem_announce_overlay = Boolean(patch.bot_redeem_announce_overlay);
      }
      if (Object.keys(clean).length === 0) return current;

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("profiles")
        .update(clean)
        .eq("id", current.id)
        .select("*")
        .single();
      if (error) throw new Error(describeDbError(error, "Could not save chat bot settings."));
      const updated = data as Profile;
      applyProfile(updated);
      return updated;
    },
    [applyProfile],
  );

  const createChatCommand = useCallback(
    async (draft: ChatCommandDraft): Promise<ChatCommand> => {
      const current = profileRef.current;
      if (!current) throw new Error("You are not signed in.");
      const clean = cleanChatCommandPatch(draft) as ChatCommandDraft;
      if (!clean.trigger || !/^![a-z0-9_]{1,23}$/.test(clean.trigger)) {
        throw new Error("Trigger must look like !discord (letters, numbers, underscores; max 24 chars).");
      }
      if (!clean.response) throw new Error("Enter a reply message.");

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("chat_commands")
        .insert({ user_id: current.id, ...clean })
        .select("*")
        .single();
      if (error) throw new Error(describeDbError(error, "Could not create the text command."));
      const created = data as ChatCommand;
      applyChatCommands((prev) => [...prev, created]);
      return created;
    },
    [applyChatCommands],
  );

  const updateChatCommand = useCallback(
    async (id: string, patch: Partial<ChatCommandDraft>): Promise<ChatCommand> => {
      const current = profileRef.current;
      if (!current) throw new Error("You are not signed in.");
      const existing = chatCommandsRef.current.find((c) => c.id === id);
      if (!existing) throw new Error("That text command no longer exists.");
      const clean = cleanChatCommandPatch(patch);
      if (clean.trigger !== undefined && !/^![a-z0-9_]{1,23}$/.test(clean.trigger)) {
        throw new Error("Trigger must look like !discord (letters, numbers, underscores; max 24 chars).");
      }
      if (clean.response !== undefined && !clean.response) throw new Error("Enter a reply message.");
      if (Object.keys(clean).length === 0) return existing;

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("chat_commands")
        .update(clean)
        .eq("id", id)
        .eq("user_id", current.id)
        .select("*")
        .single();
      if (error) throw new Error(describeDbError(error, "Could not update the text command."));
      const updated = data as ChatCommand;
      applyChatCommands((prev) => prev.map((c) => (c.id === id ? updated : c)));
      return updated;
    },
    [applyChatCommands],
  );

  const deleteChatCommand = useCallback(
    async (id: string): Promise<void> => {
      const current = profileRef.current;
      if (!current) throw new Error("You are not signed in.");
      const supabase = getSupabaseBrowserClient();
      const { error } = await supabase.from("chat_commands").delete().eq("id", id).eq("user_id", current.id);
      if (error) throw new Error(describeDbError(error, "Could not delete the text command."));
      applyChatCommands((prev) => prev.filter((c) => c.id !== id));
      cooldownLedger.forgetCommand(`text:${id}`);
    },
    [applyChatCommands, cooldownLedger],
  );

  const createChatTimer = useCallback(
    async (draft: ChatTimerDraft): Promise<ChatTimer> => {
      const current = profileRef.current;
      if (!current) throw new Error("You are not signed in.");
      const clean = cleanChatTimerPatch(draft) as ChatTimerDraft;
      if (!clean.message) throw new Error("Enter a timer message.");

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("chat_timers")
        .insert({ user_id: current.id, ...clean, name: clean.name || "Timed message" })
        .select("*")
        .single();
      if (error) throw new Error(describeDbError(error, "Could not create the timer."));
      const created = data as ChatTimer;
      timerStateRef.current.set(created.id, {
        lastSentAt: Date.now(),
        chatCountAtSend: chatMessageCountRef.current,
      });
      applyChatTimers((prev) => [...prev, created]);
      return created;
    },
    [applyChatTimers],
  );

  const updateChatTimer = useCallback(
    async (id: string, patch: Partial<ChatTimerDraft>): Promise<ChatTimer> => {
      const current = profileRef.current;
      if (!current) throw new Error("You are not signed in.");
      const existing = chatTimersRef.current.find((t) => t.id === id);
      if (!existing) throw new Error("That timer no longer exists.");
      const clean = cleanChatTimerPatch(patch);
      if (clean.message !== undefined && !clean.message) throw new Error("Enter a timer message.");
      if (Object.keys(clean).length === 0) return existing;

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase
        .from("chat_timers")
        .update(clean)
        .eq("id", id)
        .eq("user_id", current.id)
        .select("*")
        .single();
      if (error) throw new Error(describeDbError(error, "Could not update the timer."));
      const updated = data as ChatTimer;
      applyChatTimers((prev) => prev.map((t) => (t.id === id ? updated : t)));
      return updated;
    },
    [applyChatTimers],
  );

  const deleteChatTimer = useCallback(
    async (id: string): Promise<void> => {
      const current = profileRef.current;
      if (!current) throw new Error("You are not signed in.");
      const supabase = getSupabaseBrowserClient();
      const { error } = await supabase.from("chat_timers").delete().eq("id", id).eq("user_id", current.id);
      if (error) throw new Error(describeDbError(error, "Could not delete the timer."));
      timerStateRef.current.delete(id);
      applyChatTimers((prev) => prev.filter((t) => t.id !== id));
    },
    [applyChatTimers],
  );

  const sendTestBotMessage = useCallback(
    async (message: string, opts?: { postToChat?: boolean }) => {
      return dispatchBotMessage({
        kind: "test",
        title: "Chat Bot",
        message,
        postToOverlay: true,
        postToChat: Boolean(opts?.postToChat),
      });
    },
    [dispatchBotMessage],
  );

  const signOut = useCallback(async () => {
    resetYouTubeDiscoveryCache();
    nextAwardAtRef.current.clear();
    try {
      await authSignOut();
    } catch (err) {
      console.warn("[ApexBuddy] sign out:", err);
    } finally {
      window.location.assign("/");
    }
  }, []);

  const value = useMemo<DashboardContextValue>(
    () => ({
      ready,
      fatalError,
      user,
      profile,
      ytSession,
      tokenState,
      linking,
      linkError,
      reconnectYouTube,
      refreshChannel,
      commands,
      createCommand,
      updateCommand,
      deleteCommand,
      toggleCommand,
      muted,
      setMuted,
      toggleMute,
      masterVolume,
      setMasterVolume,
      globalCooldownSec,
      setGlobalCooldownSec,
      viewerCooldownSec,
      setViewerCooldownSec,
      overlayKey: profile?.overlay_key ?? null,
      regenerateOverlayKey,
      broadcastStatus,
      triggerManual,
      stopAll,
      testOverlay,
      listener,
      autoListen,
      setAutoListen,
      pointsVersion,
      updatePointsSettings,
      adjustViewerPoints,
      logsVersion,
      chatCommands,
      createChatCommand,
      updateChatCommand,
      deleteChatCommand,
      chatTimers,
      createChatTimer,
      updateChatTimer,
      deleteChatTimer,
      updateBotSettings,
      sendTestBotMessage,
      botLastError,
      clearBotLastError,
      signOut,
    }),
    [
      ready,
      fatalError,
      user,
      profile,
      ytSession,
      tokenState,
      linking,
      linkError,
      reconnectYouTube,
      refreshChannel,
      commands,
      createCommand,
      updateCommand,
      deleteCommand,
      toggleCommand,
      muted,
      setMuted,
      toggleMute,
      masterVolume,
      setMasterVolume,
      globalCooldownSec,
      setGlobalCooldownSec,
      viewerCooldownSec,
      setViewerCooldownSec,
      regenerateOverlayKey,
      broadcastStatus,
      triggerManual,
      stopAll,
      testOverlay,
      listener,
      autoListen,
      setAutoListen,
      pointsVersion,
      updatePointsSettings,
      adjustViewerPoints,
      logsVersion,
      chatCommands,
      createChatCommand,
      updateChatCommand,
      deleteChatCommand,
      chatTimers,
      createChatTimer,
      updateChatTimer,
      deleteChatTimer,
      updateBotSettings,
      sendTestBotMessage,
      botLastError,
      clearBotLastError,
      signOut,
    ],
  );

  const actionsValue = useMemo<DashboardActionsContextValue>(
    () => ({ triggerManual, updateCommand, preloadPad }),
    [triggerManual, updateCommand, preloadPad],
  );

  return (
    <DashboardContext.Provider value={value}>
      <DashboardActionsContext.Provider value={actionsValue}>
        <CooldownDeadlinesContext.Provider value={cooldownUntil}>
          <CooldownClockProvider
            ledger={cooldownLedger}
            cooldownUntil={cooldownUntil}
            globalCooldownUntil={globalCooldownUntil}
          >
            {children}
          </CooldownClockProvider>
        </CooldownDeadlinesContext.Provider>
      </DashboardActionsContext.Provider>
    </DashboardContext.Provider>
  );
}
