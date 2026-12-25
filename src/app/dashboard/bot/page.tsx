"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Clock,
  Edit3,
  Loader2,
  MessageSquare,
  Plus,
  Radio,
  RotateCw,
  Send,
  Sparkles,
  Trash2,
  Tv,
  X,
} from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardProvider";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { Toggle } from "@/components/ui/Toggle";
import {
  BOT_DEFAULTS,
  BOT_LIMITS,
  composeBotMessage,
  REDEEM_TEMPLATE_PRESETS,
  renderBotTemplate,
  TEXT_COMMAND_PRESETS,
  TIMER_PRESETS,
} from "@/lib/chat-bot";
import type { ChatCommand, ChatTimer, TimerTriggerMode } from "@/lib/types";
import { cn, normalizeTrigger } from "@/lib/utils";

type BotTab = "templates" | "commands" | "timers";

const TEMPLATE_VARS = [
  { token: "{user}", hint: "Viewer name" },
  { token: "{trigger}", hint: "!command" },
  { token: "{label}", hint: "Pad label" },
  { token: "{points}", hint: "Cost / balance" },
  { token: "{balance}", hint: "Pts left" },
  { token: "{count}", hint: "Total uses" },
] as const;

const SAMPLE_REDEEM_VARS = {
  user: "NightOwl",
  trigger: "!airhorn",
  label: "Air Horn",
  sound: "Air Horn",
  points: 50,
  cost: 50,
  balance: 240,
  count: 18,
};

const INPUT_CLASS =
  "h-10 w-full rounded-xl border border-line bg-obsidian/70 px-3 text-sm text-ink placeholder:text-muted/75 focus:border-volt/60 focus:outline-none";

const NUMBER_INPUT_CLASS =
  "h-10 w-full rounded-xl border border-line bg-obsidian/70 pl-3 pr-12 font-mono text-sm font-semibold text-ink focus:border-volt/60 focus:outline-none";

export default function ChatBotPage() {
  const {
    profile,
    tokenState,
    reconnectYouTube,
    listener,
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
  } = useDashboard();

  const [tab, setTab] = useState<BotTab>("templates");

  /* ── Bot master & redemption template state ───────────────────────────── */
  const savedChatEnabled = profile?.bot_chat_enabled ?? BOT_DEFAULTS.bot_chat_enabled;
  const savedPrefix = profile?.bot_prefix ?? BOT_DEFAULTS.bot_prefix;
  const savedTemplate = profile?.bot_redeem_template ?? BOT_DEFAULTS.bot_redeem_template;
  const savedAnnounceOverlay = profile?.bot_redeem_announce_overlay ?? BOT_DEFAULTS.bot_redeem_announce_overlay;
  const savedAnnounceChat = profile?.bot_redeem_announce_chat ?? BOT_DEFAULTS.bot_redeem_announce_chat;

  const [prefix, setPrefix] = useState(savedPrefix);
  const [template, setTemplate] = useState(savedTemplate);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [savingToggle, setSavingToggle] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);
  const noticeTimer = useRef<number | null>(null);
  const templateInputRef = useRef<HTMLInputElement | null>(null);

  const [testText, setTestText] = useState("Chat bot is live — try !discord or sound commands!");
  const [testPostToChat, setTestPostToChat] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setPrefix(savedPrefix);
    setTemplate(savedTemplate);
  }, [savedPrefix, savedTemplate]);

  useEffect(() => {
    return () => {
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    };
  }, []);

  const flashNotice = (msg: string) => {
    setSettingsNotice(msg);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setSettingsNotice(null), 4000);
  };

  const tokenFresh = tokenState === "fresh";
  const listenerLive = listener.status === "live";
  const canSendLiveChat = savedChatEnabled && listenerLive && tokenFresh;

  const templateDirty = prefix.trim() !== savedPrefix.trim() || template.trim() !== savedTemplate.trim();

  const previewText = useMemo(() => {
    const rendered = renderBotTemplate(template || BOT_DEFAULTS.bot_redeem_template, SAMPLE_REDEEM_VARS);
    return composeBotMessage(prefix, rendered);
  }, [prefix, template]);

  async function saveSettingToggle(
    key: "bot_chat_enabled" | "bot_redeem_announce_overlay" | "bot_redeem_announce_chat",
    next: boolean,
  ) {
    setSavingToggle(key);
    setSettingsError(null);
    try {
      await updateBotSettings({ [key]: next });
      flashNotice("Setting saved.");
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : "Could not save setting.");
    } finally {
      setSavingToggle(null);
    }
  }

  async function handleSaveTemplate(event: FormEvent) {
    event.preventDefault();
    if (savingTemplate) return;
    setSavingTemplate(true);
    setSettingsError(null);
    try {
      await updateBotSettings({
        bot_prefix: prefix.trim(),
        bot_redeem_template: template.trim() || BOT_DEFAULTS.bot_redeem_template,
      });
      flashNotice("Redemption template saved.");
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : "Could not save template.");
    } finally {
      setSavingTemplate(false);
    }
  }

  function insertVar(token: string) {
    const input = templateInputRef.current;
    if (!input) {
      setTemplate((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}${token}`.slice(0, BOT_LIMITS.MAX_TEMPLATE));
      return;
    }
    const start = input.selectionStart ?? template.length;
    const end = input.selectionEnd ?? template.length;
    const next = `${template.slice(0, start)}${token}${template.slice(end)}`.slice(0, BOT_LIMITS.MAX_TEMPLATE);
    setTemplate(next);
    requestAnimationFrame(() => {
      input.focus();
      const pos = Math.min(start + token.length, next.length);
      input.setSelectionRange(pos, pos);
    });
  }

  async function handleSendTest() {
    const clean = testText.trim();
    if (!clean || testing) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await sendTestBotMessage(clean, { postToChat: testPostToChat && canSendLiveChat });
      if (res.error) {
        setTestResult({ ok: false, text: `Shown on overlay; chat send failed: ${res.error}` });
      } else if (res.sentChat) {
        setTestResult({ ok: true, text: "Sent to OBS overlay and live YouTube chat." });
      } else {
        setTestResult({ ok: true, text: "Sent to OBS overlay (0 YouTube quota used)." });
      }
    } finally {
      setTesting(false);
    }
  }

  /* ── Custom text commands modal state ─────────────────────────────────── */
  const [cmdModalOpen, setCmdModalOpen] = useState(false);
  const [editingCmd, setEditingCmd] = useState<ChatCommand | null>(null);
  const [cmdDraft, setCmdDraft] = useState({
    trigger: "!",
    response: "",
    cooldown_sec: 10,
    user_cooldown_sec: 30,
    post_to_overlay: true,
    post_to_chat: false,
    enabled: true,
  });
  const [cmdBusy, setCmdBusy] = useState(false);
  const [cmdError, setCmdError] = useState<string | null>(null);
  const [deleteCmdTarget, setDeleteCmdTarget] = useState<ChatCommand | null>(null);
  const [deletingCmd, setDeletingCmd] = useState(false);

  const existingCmdTriggers = useMemo(
    () => new Set(chatCommands.map((c) => c.trigger.toLowerCase())),
    [chatCommands],
  );

  function openNewCommand(preset?: (typeof TEXT_COMMAND_PRESETS)[number]) {
    setEditingCmd(null);
    setCmdError(null);
    setCmdDraft({
      trigger: preset?.trigger ?? "!",
      response: preset?.response ?? "",
      cooldown_sec: preset?.cooldown_sec ?? 10,
      user_cooldown_sec: preset?.user_cooldown_sec ?? 30,
      post_to_overlay: true,
      post_to_chat: false,
      enabled: true,
    });
    setCmdModalOpen(true);
  }

  function openEditCommand(cmd: ChatCommand) {
    setEditingCmd(cmd);
    setCmdError(null);
    setCmdDraft({
      trigger: cmd.trigger,
      response: cmd.response,
      cooldown_sec: cmd.cooldown_sec,
      user_cooldown_sec: cmd.user_cooldown_sec,
      post_to_overlay: cmd.post_to_overlay,
      post_to_chat: cmd.post_to_chat,
      enabled: cmd.enabled,
    });
    setCmdModalOpen(true);
  }

  async function handleSaveCommand(event: FormEvent) {
    event.preventDefault();
    if (cmdBusy) return;
    setCmdError(null);
    const normalized = normalizeTrigger(cmdDraft.trigger);
    if (!/^![a-z0-9_]{1,23}$/.test(normalized)) {
      setCmdError("Trigger must look like !discord (letters, numbers, underscores; max 24 chars).");
      return;
    }
    if (!cmdDraft.response.trim()) {
      setCmdError("Enter a reply message.");
      return;
    }
    setCmdBusy(true);
    try {
      const payload = { ...cmdDraft, trigger: normalized, response: cmdDraft.response.trim() };
      if (editingCmd) {
        await updateChatCommand(editingCmd.id, payload);
      } else {
        await createChatCommand(payload);
      }
      setCmdModalOpen(false);
    } catch (err) {
      setCmdError(err instanceof Error ? err.message : "Could not save text command.");
    } finally {
      setCmdBusy(false);
    }
  }

  async function handleDeleteCommand() {
    if (!deleteCmdTarget || deletingCmd) return;
    setDeletingCmd(true);
    try {
      await deleteChatCommand(deleteCmdTarget.id);
      setDeleteCmdTarget(null);
    } finally {
      setDeletingCmd(false);
    }
  }

  /* ── Timed messages modal state ───────────────────────────────────────── */
  const [timerModalOpen, setTimerModalOpen] = useState(false);
  const [editingTimer, setEditingTimer] = useState<ChatTimer | null>(null);
  const [timerDraft, setTimerDraft] = useState({
    name: "",
    message: "",
    interval_minutes: 10,
    min_chat_messages: 5,
    trigger_mode: "and" as TimerTriggerMode,
    post_to_overlay: true,
    post_to_chat: false,
    enabled: true,
  });
  const [timerBusy, setTimerBusy] = useState(false);
  const [timerError, setTimerError] = useState<string | null>(null);
  const [deleteTimerTarget, setDeleteTimerTarget] = useState<ChatTimer | null>(null);
  const [deletingTimer, setDeletingTimer] = useState(false);

  function openNewTimer(preset?: (typeof TIMER_PRESETS)[number]) {
    setEditingTimer(null);
    setTimerError(null);
    setTimerDraft({
      name: preset?.name ?? "",
      message: preset?.message ?? "",
      interval_minutes: preset?.interval_minutes ?? 10,
      min_chat_messages: preset?.min_chat_messages ?? 5,
      trigger_mode: preset?.trigger_mode ?? "and",
      post_to_overlay: true,
      post_to_chat: false,
      enabled: true,
    });
    setTimerModalOpen(true);
  }

  function openEditTimer(timer: ChatTimer) {
    setEditingTimer(timer);
    setTimerError(null);
    setTimerDraft({
      name: timer.name,
      message: timer.message,
      interval_minutes: timer.interval_minutes,
      min_chat_messages: timer.min_chat_messages,
      trigger_mode: timer.trigger_mode,
      post_to_overlay: timer.post_to_overlay,
      post_to_chat: timer.post_to_chat,
      enabled: timer.enabled,
    });
    setTimerModalOpen(true);
  }

  async function handleSaveTimer(event: FormEvent) {
    event.preventDefault();
    if (timerBusy) return;
    setTimerError(null);
    if (!timerDraft.message.trim()) {
      setTimerError("Enter a timer message.");
      return;
    }
    setTimerBusy(true);
    try {
      const payload = {
        ...timerDraft,
        name: timerDraft.name.trim() || "Timed message",
        message: timerDraft.message.trim(),
      };
      if (editingTimer) {
        await updateChatTimer(editingTimer.id, payload);
      } else {
        await createChatTimer(payload);
      }
      setTimerModalOpen(false);
    } catch (err) {
      setTimerError(err instanceof Error ? err.message : "Could not save timer.");
    } finally {
      setTimerBusy(false);
    }
  }

  async function handleDeleteTimer() {
    if (!deleteTimerTarget || deletingTimer) return;
    setDeletingTimer(true);
    try {
      await deleteChatTimer(deleteTimerTarget.id);
      setDeleteTimerTarget(null);
    } finally {
      setDeletingTimer(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="label-caps text-volt">Chat Bot</p>
          <h1 className="mt-2 text-2xl font-bold tracking-[-0.02em] sm:text-[28px]">Messages &amp; Timers</h1>
          <p className="mt-1.5 text-[13px] text-muted">
            Plain-text redemption notices, custom <span className="font-mono text-ink/85">!commands</span>, and timed auto-messages — no AI needed.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.12em]",
              listenerLive ? "border-mint/35 bg-mint/10 text-mint" : "border-line bg-surface text-muted",
            )}
          >
            <Radio className="h-3 w-3" />
            {listenerLive ? "Listener live" : "Listener off"}
          </span>
          <span
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.12em]",
              savedChatEnabled ? "border-volt/40 bg-volt/10 text-volt" : "border-line bg-surface text-muted",
            )}
          >
            <MessageSquare className="h-3 w-3" />
            {savedChatEnabled ? "YT chat on" : "YT chat off"}
          </span>
          {!tokenFresh && (
            <button
              type="button"
              onClick={reconnectYouTube}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-volt px-3 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-obsidian transition hover:bg-volt-soft"
            >
              <RotateCw className="h-3 w-3" />
              Reconnect YouTube
            </button>
          )}
        </div>
      </div>

      {/* Runtime send error banner */}
      {botLastError && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-crimson/35 bg-crimson/[0.06] px-4 py-3 text-[13px] text-crimson">
          <div className="flex min-w-0 items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="break-words leading-relaxed">{botLastError}</p>
          </div>
          <button
            type="button"
            onClick={clearBotLastError}
            aria-label="Dismiss chat bot error"
            className="shrink-0 rounded-lg p-1 text-crimson/80 transition hover:bg-crimson/10 hover:text-crimson"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Account & quota note */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface/70 px-4 py-3 text-[12px] text-muted">
        <p className="min-w-0 leading-relaxed">
          YouTube chat replies post from <span className="font-medium text-ink">your main channel account</span> for now
          (reconnect once to grant send permission, <span className="font-mono text-ink/85">20 units/msg</span>).
          OBS overlay replies are instant and use <span className="font-mono text-mint">0 units</span>.
        </p>
        <Link
          href="/dashboard/overlay"
          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-ink transition hover:text-volt"
        >
          Overlay setup
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Chat bot sections"
        className="flex flex-wrap gap-1.5 rounded-2xl border border-line bg-surface/60 p-1.5"
      >
        {(
          [
            { id: "templates", label: "Templates & Redeems", icon: Sparkles },
            { id: "commands", label: `Text Commands (${chatCommands.length})`, icon: MessageSquare },
            { id: "timers", label: `Timed Messages (${chatTimers.length})`, icon: Clock },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={cn(
                "inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-[13px] font-semibold transition sm:flex-none",
                active
                  ? "bg-raised text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                  : "text-muted hover:text-ink",
              )}
            >
              <Icon className={cn("h-4 w-4 shrink-0", active ? "text-volt" : "text-muted")} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* ── TAB 1: Templates & Redeems ──────────────────────────────────── */}
      {tab === "templates" && (
        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <section className="panel space-y-5 p-5 sm:p-6">
            <div>
              <h2 className="text-base font-semibold tracking-tight">Delivery switches</h2>
              <p className="mt-1 text-[12px] text-muted">
                Keep YouTube chat off if you only want on-screen OBS notices (0 API quota).
              </p>
            </div>

            <div className="space-y-2.5">
              <SwitchRow
                title="Post replies in YouTube chat"
                description="Master toggle allowing enabled redemptions, commands, and timers to post to live chat."
                checked={savedChatEnabled}
                disabled={savingToggle !== null}
                onChange={(next) => void saveSettingToggle("bot_chat_enabled", next)}
              />
              <SwitchRow
                title="Announce sound redemptions on OBS overlay"
                description="Shows a mint toast in your OBS Browser Source whenever chat redeems a sound."
                checked={savedAnnounceOverlay}
                disabled={savingToggle !== null}
                onChange={(next) => void saveSettingToggle("bot_redeem_announce_overlay", next)}
              />
              <SwitchRow
                title="Announce sound redemptions in YouTube chat"
                description="Also posts the message into YouTube chat (requires the master toggle above)."
                checked={savedAnnounceChat}
                disabled={savingToggle !== null}
                onChange={(next) => void saveSettingToggle("bot_redeem_announce_chat", next)}
              />
            </div>

            <form onSubmit={(e) => void handleSaveTemplate(e)} className="space-y-4 border-t border-line pt-5">
              <div className="grid gap-4 sm:grid-cols-[0.38fr_0.62fr]">
                <div>
                  <label htmlFor="bot-prefix" className="label-caps mb-1.5 block">
                    Message prefix
                  </label>
                  <input
                    id="bot-prefix"
                    value={prefix}
                    onChange={(e) => setPrefix(e.target.value)}
                    maxLength={BOT_LIMITS.MAX_PREFIX}
                    placeholder="[ApexBuddy]"
                    className={cn(INPUT_CLASS, "font-mono text-[13px]")}
                  />
                  <p className="mt-1 text-[11px] text-muted">Optional tag before every reply.</p>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label htmlFor="bot-redeem-template" className="label-caps">
                      Default redemption template
                    </label>
                    <span className="font-mono text-[10px] text-muted">
                      {template.length}/{BOT_LIMITS.MAX_TEMPLATE}
                    </span>
                  </div>
                  <input
                    ref={templateInputRef}
                    id="bot-redeem-template"
                    value={template}
                    onChange={(e) => setTemplate(e.target.value)}
                    maxLength={BOT_LIMITS.MAX_TEMPLATE}
                    placeholder={BOT_DEFAULTS.bot_redeem_template}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              {/* Variables */}
              <div>
                <p className="label-caps mb-2">Insert variable</p>
                <div className="flex flex-wrap gap-1.5">
                  {TEMPLATE_VARS.map((v) => (
                    <button
                      key={v.token}
                      type="button"
                      onClick={() => insertVar(v.token)}
                      title={v.hint}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-obsidian/60 px-2.5 py-1 text-[11px] transition hover:border-volt/50 hover:text-volt"
                    >
                      <span className="font-mono font-semibold text-volt">{v.token}</span>
                      <span className="text-muted">{v.hint}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Pre-filled template presets */}
              <div>
                <p className="label-caps mb-2">Pre-filled starter templates</p>
                <div className="flex flex-wrap gap-2">
                  {REDEEM_TEMPLATE_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => setTemplate(preset.template)}
                      className={cn(
                        "rounded-lg border px-2.5 py-1.5 text-xs font-medium transition",
                        template === preset.template
                          ? "border-volt/50 bg-volt/10 text-volt"
                          : "border-line bg-raised text-ink/85 hover:border-line-strong hover:text-ink",
                      )}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              {settingsError && (
                <p className="rounded-lg border border-crimson/35 bg-crimson/10 px-3 py-2 text-[12px] text-crimson">
                  {settingsError}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={!templateDirty || savingTemplate}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-volt px-4 text-sm font-bold text-obsidian transition hover:bg-volt-soft active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {savingTemplate ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" strokeWidth={2.8} />}
                  {savingTemplate ? "Saving…" : "Save template"}
                </button>
                {settingsNotice && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-mint" role="status">
                    <Check className="h-3.5 w-3.5" strokeWidth={2.8} />
                    {settingsNotice}
                  </span>
                )}
                <span className="text-[11px] text-muted">
                  Tip: override per sound inside <Link href="/dashboard/commands" className="text-ink underline decoration-line-strong underline-offset-2 hover:text-volt">Commands</Link>.
                </span>
              </div>
            </form>
          </section>

          <div className="space-y-6">
            {/* Live preview */}
            <section className="panel p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold tracking-tight">Live preview</h2>
                <span className="font-mono text-[10px] text-muted">
                  {previewText.length}/{BOT_LIMITS.MAX_MESSAGE} chars
                </span>
              </div>
              <p className="mt-1 text-[12px] text-muted">
                Example when <span className="text-ink/85">NightOwl</span> redeems{" "}
                <span className="font-mono text-volt">!airhorn</span> (50 pts, 240 left).
              </p>

              <div className="mt-4 rounded-xl border border-mint/30 bg-mint/[0.05] px-4 py-3.5">
                <p className="font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-mint">
                  OBS overlay / YouTube chat
                </p>
                <p className="mt-1.5 break-words text-[13px] leading-relaxed text-ink">
                  {previewText || "—"}
                </p>
              </div>
            </section>

            {/* Quick test */}
            <section className="panel space-y-3.5 p-5 sm:p-6">
              <div>
                <h2 className="text-base font-semibold tracking-tight">Send test message</h2>
                <p className="mt-1 text-[12px] text-muted">
                  Preview a message on your OBS overlay right now, or test YouTube chat while live.
                </p>
              </div>
              <input
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
                maxLength={BOT_LIMITS.MAX_MESSAGE}
                aria-label="Test bot message"
                className={INPUT_CLASS}
              />
              <label className="flex items-center gap-2.5 text-[12px] text-muted">
                <input
                  type="checkbox"
                  checked={testPostToChat}
                  disabled={!canSendLiveChat}
                  onChange={(e) => setTestPostToChat(e.target.checked)}
                  className="h-4 w-4 rounded border-line-strong bg-obsidian accent-volt disabled:opacity-40"
                />
                <span>
                  Also post to live YouTube chat{" "}
                  {!canSendLiveChat && "(enable YT chat + start listener first)"}
                </span>
              </label>
              <button
                type="button"
                onClick={() => void handleSendTest()}
                disabled={!testText.trim() || testing}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-volt/60 hover:text-volt active:translate-y-px disabled:opacity-45"
              >
                {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {testing ? "Sending…" : "Send test"}
              </button>
              {testResult && (
                <p
                  className={cn(
                    "text-[12px] leading-relaxed",
                    testResult.ok ? "text-mint" : "text-crimson",
                  )}
                  role="status"
                >
                  {testResult.text}
                </p>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ── TAB 2: Text Commands ────────────────────────────────────────── */}
      {tab === "commands" && (
        <section className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-base font-semibold tracking-tight">Custom text commands</h2>
              <p className="mt-0.5 text-[12px] text-muted">
                Instant text replies for <span className="font-mono text-ink/85">!discord</span>,{" "}
                <span className="font-mono text-ink/85">!points</span>, links &amp; FAQs. Sound pads take priority if triggers match.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openNewCommand()}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-volt px-4 text-sm font-bold text-obsidian transition hover:bg-volt-soft active:translate-y-px"
            >
              <Plus className="h-4 w-4" strokeWidth={2.5} />
              New command
            </button>
          </div>

          {/* Pre-filled starter chips */}
          <div className="border-b border-line bg-obsidian/40 px-5 py-3.5 sm:px-6">
            <p className="label-caps mb-2">Quick-add pre-filled templates</p>
            <div className="flex flex-wrap gap-2">
              {TEXT_COMMAND_PRESETS.map((preset) => {
                const exists = existingCmdTriggers.has(preset.trigger.toLowerCase());
                return (
                  <button
                    key={preset.trigger}
                    type="button"
                    disabled={exists}
                    onClick={() => openNewCommand(preset)}
                    title={exists ? "Already added" : preset.response}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition",
                      exists
                        ? "cursor-default border-line/60 bg-surface/40 text-muted/60"
                        : "border-line bg-surface text-ink hover:border-volt/50 hover:text-volt",
                    )}
                  >
                    {exists ? <Check className="h-3 w-3 text-mint" /> : <Plus className="h-3 w-3 text-volt" />}
                    {preset.trigger}
                  </button>
                );
              })}
            </div>
          </div>

          {chatCommands.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-raised text-muted">
                <MessageSquare className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-ink">No text commands yet</p>
              <p className="mx-auto mt-1 max-w-sm text-[12px] text-muted">
                Pick any pre-filled starter above (like <span className="font-mono text-volt">!discord</span> or{" "}
                <span className="font-mono text-volt">!points</span>) or create your own.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line/80">
              {chatCommands.map((cmd) => (
                <li
                  key={cmd.id}
                  className={cn(
                    "flex flex-col gap-3 px-5 py-4 transition sm:flex-row sm:items-center sm:justify-between sm:px-6",
                    !cmd.enabled && "opacity-60",
                  )}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-volt">{cmd.trigger}</span>
                      <DestinationBadges overlay={cmd.post_to_overlay} chat={cmd.post_to_chat} />
                      <span className="font-mono text-[10px] text-muted">
                        cd {cmd.cooldown_sec}s{cmd.user_cooldown_sec > 0 ? ` · user ${cmd.user_cooldown_sec}s` : ""}
                      </span>
                      <span className="font-mono text-[10px] text-muted">{cmd.use_count} uses</span>
                    </div>
                    <p className="break-words text-[13px] text-ink/85">{cmd.response}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                    <Toggle
                      size="sm"
                      checked={cmd.enabled}
                      label={`Toggle ${cmd.trigger}`}
                      onChange={(next) => void updateChatCommand(cmd.id, { enabled: next })}
                    />
                    <button
                      type="button"
                      onClick={() => openEditCommand(cmd)}
                      aria-label={`Edit ${cmd.trigger}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-raised text-muted transition hover:border-line-strong hover:text-ink"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteCmdTarget(cmd)}
                      aria-label={`Delete ${cmd.trigger}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-raised text-muted transition hover:border-crimson/50 hover:text-crimson"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* ── TAB 3: Timed Messages ───────────────────────────────────────── */}
      {tab === "timers" && (
        <section className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-base font-semibold tracking-tight">Timed &amp; chat-count messages</h2>
              <p className="mt-0.5 text-[12px] text-muted">
                Posts automatically while the listener is live — e.g. every 10 min <span className="font-mono text-ink/85">AND</span> after 5+ chat messages.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openNewTimer()}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-volt px-4 text-sm font-bold text-obsidian transition hover:bg-volt-soft active:translate-y-px"
            >
              <Plus className="h-4 w-4" strokeWidth={2.5} />
              New timer
            </button>
          </div>

          {/* Pre-filled starter chips */}
          <div className="border-b border-line bg-obsidian/40 px-5 py-3.5 sm:px-6">
            <p className="label-caps mb-2">Quick-add pre-filled timers</p>
            <div className="flex flex-wrap gap-2">
              {TIMER_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => openNewTimer(preset)}
                  title={preset.message}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition hover:border-volt/50 hover:text-volt"
                >
                  <Plus className="h-3 w-3 text-volt" />
                  {preset.name}
                </button>
              ))}
            </div>
          </div>

          {chatTimers.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-raised text-muted">
                <Clock className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-ink">No timed messages yet</p>
              <p className="mx-auto mt-1 max-w-sm text-[12px] text-muted">
                Add a reminder from the starters above. Timers wait one full interval after going live before firing.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-line/80">
              {chatTimers.map((timer) => (
                <li
                  key={timer.id}
                  className={cn(
                    "flex flex-col gap-3 px-5 py-4 transition sm:flex-row sm:items-center sm:justify-between sm:px-6",
                    !timer.enabled && "opacity-60",
                  )}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{timer.name || "Timed message"}</span>
                      <span className="rounded-md border border-line bg-obsidian/70 px-1.5 py-0.5 font-mono text-[10px] text-ink/85">
                        {timer.interval_minutes}m
                        {timer.min_chat_messages > 0
                          ? ` ${timer.trigger_mode.toUpperCase()} ${timer.min_chat_messages} chats`
                          : ""}
                      </span>
                      <DestinationBadges overlay={timer.post_to_overlay} chat={timer.post_to_chat} />
                      <span className="font-mono text-[10px] text-muted">{timer.send_count} sent</span>
                    </div>
                    <p className="break-words text-[13px] text-ink/85">{timer.message}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                    <Toggle
                      size="sm"
                      checked={timer.enabled}
                      label={`Toggle ${timer.name || "timer"}`}
                      onChange={(next) => void updateChatTimer(timer.id, { enabled: next })}
                    />
                    <button
                      type="button"
                      onClick={() => openEditTimer(timer)}
                      aria-label={`Edit ${timer.name || "timer"}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-raised text-muted transition hover:border-line-strong hover:text-ink"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTimerTarget(timer)}
                      aria-label={`Delete ${timer.name || "timer"}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-raised text-muted transition hover:border-crimson/50 hover:text-crimson"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* ── Text Command Modal ──────────────────────────────────────────── */}
      <Modal
        open={cmdModalOpen}
        onClose={() => !cmdBusy && setCmdModalOpen(false)}
        title={editingCmd ? `Edit ${editingCmd.trigger}` : "New text command"}
        description="Use {user}, {trigger}, {points}, {balance}, or {count} inside the reply."
        busy={cmdBusy}
        footer={
          <>
            <button
              type="button"
              onClick={() => setCmdModalOpen(false)}
              disabled={cmdBusy}
              className="inline-flex h-10 items-center justify-center rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-muted/60 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="chat-command-form"
              disabled={cmdBusy}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-volt px-4 text-sm font-bold text-obsidian transition hover:bg-volt-soft disabled:opacity-50"
            >
              {cmdBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingCmd ? "Save changes" : "Create command"}
            </button>
          </>
        }
      >
        <form id="chat-command-form" onSubmit={(e) => void handleSaveCommand(e)} className="space-y-4">
          <div>
            <label htmlFor="cc-trigger" className="label-caps mb-1.5 block">
              Trigger
            </label>
            <input
              id="cc-trigger"
              value={cmdDraft.trigger}
              onChange={(e) => setCmdDraft((d) => ({ ...d, trigger: e.target.value }))}
              placeholder="!discord"
              autoComplete="off"
              className={cn(INPUT_CLASS, "font-mono")}
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="cc-response" className="label-caps">
                Reply message
              </label>
              <span className="font-mono text-[10px] text-muted">
                {cmdDraft.response.length}/{BOT_LIMITS.MAX_MESSAGE}
              </span>
            </div>
            <textarea
              id="cc-response"
              rows={3}
              value={cmdDraft.response}
              onChange={(e) => setCmdDraft((d) => ({ ...d, response: e.target.value }))}
              maxLength={BOT_LIMITS.MAX_MESSAGE}
              placeholder="Join our Discord: https://discord.gg/..."
              className="w-full rounded-xl border border-line bg-obsidian/70 px-3 py-2.5 text-sm text-ink placeholder:text-muted/75 focus:border-volt/60 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cc-cd" className="label-caps mb-1.5 block">
                Global cooldown
              </label>
              <div className="relative">
                <input
                  id="cc-cd"
                  type="number"
                  min={0}
                  max={BOT_LIMITS.MAX_COOLDOWN_SEC}
                  value={cmdDraft.cooldown_sec}
                  onChange={(e) => setCmdDraft((d) => ({ ...d, cooldown_sec: Number(e.target.value) || 0 }))}
                  className={NUMBER_INPUT_CLASS}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-muted">
                  sec
                </span>
              </div>
            </div>
            <div>
              <label htmlFor="cc-user-cd" className="label-caps mb-1.5 block">
                Per-user cooldown
              </label>
              <div className="relative">
                <input
                  id="cc-user-cd"
                  type="number"
                  min={0}
                  max={BOT_LIMITS.MAX_COOLDOWN_SEC}
                  value={cmdDraft.user_cooldown_sec}
                  onChange={(e) => setCmdDraft((d) => ({ ...d, user_cooldown_sec: Number(e.target.value) || 0 }))}
                  className={NUMBER_INPUT_CLASS}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-muted">
                  sec
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <SwitchRow
              title="Show on OBS overlay"
              description="Free (0 YouTube API units)."
              checked={cmdDraft.post_to_overlay}
              onChange={(next) => setCmdDraft((d) => ({ ...d, post_to_overlay: next }))}
            />
            <SwitchRow
              title="Post in YouTube chat"
              description="Uses 20 YouTube units/msg when master YT chat is on."
              checked={cmdDraft.post_to_chat}
              onChange={(next) => setCmdDraft((d) => ({ ...d, post_to_chat: next }))}
            />
          </div>

          {cmdError && (
            <p className="rounded-lg border border-crimson/35 bg-crimson/10 px-3 py-2 text-[12px] text-crimson">
              {cmdError}
            </p>
          )}
        </form>
      </Modal>

      {/* ── Timer Modal ─────────────────────────────────────────────────── */}
      <Modal
        open={timerModalOpen}
        onClose={() => !timerBusy && setTimerModalOpen(false)}
        title={editingTimer ? `Edit ${editingTimer.name || "timer"}` : "New timed message"}
        description="Runs only while the YouTube Live Listener is active."
        busy={timerBusy}
        footer={
          <>
            <button
              type="button"
              onClick={() => setTimerModalOpen(false)}
              disabled={timerBusy}
              className="inline-flex h-10 items-center justify-center rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-muted/60 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="chat-timer-form"
              disabled={timerBusy}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-volt px-4 text-sm font-bold text-obsidian transition hover:bg-volt-soft disabled:opacity-50"
            >
              {timerBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingTimer ? "Save changes" : "Create timer"}
            </button>
          </>
        }
      >
        <form id="chat-timer-form" onSubmit={(e) => void handleSaveTimer(e)} className="space-y-4">
          <div>
            <label htmlFor="ct-name" className="label-caps mb-1.5 block">
              Name
            </label>
            <input
              id="ct-name"
              value={timerDraft.name}
              onChange={(e) => setTimerDraft((d) => ({ ...d, name: e.target.value }))}
              maxLength={BOT_LIMITS.MAX_TIMER_NAME}
              placeholder="Discord reminder"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="ct-message" className="label-caps">
                Message
              </label>
              <span className="font-mono text-[10px] text-muted">
                {timerDraft.message.length}/{BOT_LIMITS.MAX_MESSAGE}
              </span>
            </div>
            <textarea
              id="ct-message"
              rows={3}
              value={timerDraft.message}
              onChange={(e) => setTimerDraft((d) => ({ ...d, message: e.target.value }))}
              maxLength={BOT_LIMITS.MAX_MESSAGE}
              placeholder="Hanging out? Join our Discord!"
              className="w-full rounded-xl border border-line bg-obsidian/70 px-3 py-2.5 text-sm text-ink placeholder:text-muted/75 focus:border-volt/60 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ct-interval" className="label-caps mb-1.5 block">
                Every
              </label>
              <div className="relative">
                <input
                  id="ct-interval"
                  type="number"
                  min={BOT_LIMITS.MIN_INTERVAL_MINUTES}
                  max={BOT_LIMITS.MAX_INTERVAL_MINUTES}
                  value={timerDraft.interval_minutes}
                  onChange={(e) => setTimerDraft((d) => ({ ...d, interval_minutes: Number(e.target.value) || 1 }))}
                  className={NUMBER_INPUT_CLASS}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-muted">
                  min
                </span>
              </div>
            </div>
            <div>
              <label htmlFor="ct-chats" className="label-caps mb-1.5 block">
                Min chat lines
              </label>
              <div className="relative">
                <input
                  id="ct-chats"
                  type="number"
                  min={0}
                  max={BOT_LIMITS.MAX_MIN_CHATS}
                  value={timerDraft.min_chat_messages}
                  onChange={(e) => setTimerDraft((d) => ({ ...d, min_chat_messages: Number(e.target.value) || 0 }))}
                  className={NUMBER_INPUT_CLASS}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-muted">
                  msg
                </span>
              </div>
            </div>
          </div>

          <div>
            <p className="label-caps mb-1.5">Trigger mode</p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "and", title: "AND (recommended)", desc: "Both time & chat count met" },
                  { id: "or", title: "OR", desc: "Whichever comes first" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTimerDraft((d) => ({ ...d, trigger_mode: opt.id }))}
                  className={cn(
                    "rounded-xl border px-3 py-2.5 text-left transition",
                    timerDraft.trigger_mode === opt.id
                      ? "border-volt/50 bg-volt/10"
                      : "border-line bg-obsidian/50 hover:border-line-strong",
                  )}
                >
                  <p className={cn("font-mono text-[11px] font-bold", timerDraft.trigger_mode === opt.id ? "text-volt" : "text-ink")}>
                    {opt.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <SwitchRow
              title="Show on OBS overlay"
              description="Free (0 YouTube API units)."
              checked={timerDraft.post_to_overlay}
              onChange={(next) => setTimerDraft((d) => ({ ...d, post_to_overlay: next }))}
            />
            <SwitchRow
              title="Post in YouTube chat"
              description="Uses 20 YouTube units/msg when master YT chat is on."
              checked={timerDraft.post_to_chat}
              onChange={(next) => setTimerDraft((d) => ({ ...d, post_to_chat: next }))}
            />
          </div>

          {timerError && (
            <p className="rounded-lg border border-crimson/35 bg-crimson/10 px-3 py-2 text-[12px] text-crimson">
              {timerError}
            </p>
          )}
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteCmdTarget !== null}
        title={`Delete ${deleteCmdTarget?.trigger ?? "command"}?`}
        message="This removes the custom text command immediately. Your soundboard pads are untouched."
        confirmLabel="Delete"
        busy={deletingCmd}
        onConfirm={() => void handleDeleteCommand()}
        onClose={() => !deletingCmd && setDeleteCmdTarget(null)}
      />

      <ConfirmDialog
        open={deleteTimerTarget !== null}
        title={`Delete ${deleteTimerTarget?.name || "timer"}?`}
        message="This stops and removes the timed message immediately."
        confirmLabel="Delete"
        busy={deletingTimer}
        onConfirm={() => void handleDeleteTimer()}
        onClose={() => !deletingTimer && setDeleteTimerTarget(null)}
      />
    </div>
  );
}

function SwitchRow({
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-obsidian/50 px-3.5 py-3">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{description}</p>
      </div>
      <Toggle checked={checked} onChange={onChange} label={title} disabled={disabled} />
    </div>
  );
}

function DestinationBadges({ overlay, chat }: { overlay: boolean; chat: boolean }) {
  return (
    <>
      {overlay && (
        <span className="inline-flex items-center gap-1 rounded border border-mint/30 bg-mint/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.08em] text-mint">
          <Tv className="h-2.5 w-2.5" />
          OBS
        </span>
      )}
      {chat && (
        <span className="inline-flex items-center gap-1 rounded border border-volt/35 bg-volt/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.08em] text-volt">
          <MessageSquare className="h-2.5 w-2.5" />
          YT Chat
        </span>
      )}
      {!overlay && !chat && (
        <span className="rounded border border-line bg-obsidian px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-muted">
          No output
        </span>
      )}
    </>
  );
}
