"use client";

import type { Dispatch, FormEvent, SetStateAction } from "react";
import { Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Toggle } from "@/components/ui/Toggle";
import { BOT_LIMITS } from "@/lib/chat-bot";
import type { ChatCommand, ChatTimer, TimerTriggerMode } from "@/lib/types";
import { cn } from "@/lib/utils";

const INPUT_CLASS =
  "h-10 w-full rounded-xl border border-line bg-obsidian/70 px-3 text-sm text-ink placeholder:text-muted/75 focus:border-volt/60 focus:outline-none";

const NUMBER_INPUT_CLASS =
  "h-10 w-full rounded-xl border border-line bg-obsidian/70 pl-3 pr-12 font-mono text-sm font-semibold text-ink focus:border-volt/60 focus:outline-none";

export interface CommandDraftState {
  trigger: string;
  response: string;
  cooldown_sec: number;
  user_cooldown_sec: number;
  post_to_overlay: boolean;
  post_to_chat: boolean;
  enabled: boolean;
}

export interface TimerDraftState {
  name: string;
  message: string;
  interval_minutes: number;
  min_chat_messages: number;
  trigger_mode: TimerTriggerMode;
  post_to_overlay: boolean;
  post_to_chat: boolean;
  enabled: boolean;
}

function ModalSwitchRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-obsidian/50 px-3.5 py-3">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{description}</p>
      </div>
      <Toggle checked={checked} onChange={onChange} label={title} />
    </div>
  );
}

export function ChatCommandModal({
  open,
  editingCmd,
  draft,
  setDraft,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  open: boolean;
  editingCmd: ChatCommand | null;
  draft: CommandDraftState;
  setDraft: Dispatch<SetStateAction<CommandDraftState>>;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingCmd ? `Edit ${editingCmd.trigger}` : "New text command"}
      description="Use {user}, {trigger}, {points}, {balance}, {count}, or {url} inside the reply."
      busy={busy}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="inline-flex h-10 items-center justify-center rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-muted/60 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="chat-command-form"
            disabled={busy}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-volt px-4 text-sm font-bold text-obsidian transition hover:bg-volt-soft disabled:opacity-50"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {editingCmd ? "Save changes" : "Create command"}
          </button>
        </>
      }
    >
      <form id="chat-command-form" onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="cc-trigger" className="label-caps mb-1.5 block">
            Trigger
          </label>
          <input
            id="cc-trigger"
            value={draft.trigger}
            onChange={(e) => setDraft((d) => ({ ...d, trigger: e.target.value }))}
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
              {draft.response.length}/{BOT_LIMITS.MAX_MESSAGE}
            </span>
          </div>
          <textarea
            id="cc-response"
            rows={3}
            value={draft.response}
            onChange={(e) => setDraft((d) => ({ ...d, response: e.target.value }))}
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
                value={draft.cooldown_sec}
                onChange={(e) => setDraft((d) => ({ ...d, cooldown_sec: Number(e.target.value) || 0 }))}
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
                value={draft.user_cooldown_sec}
                onChange={(e) => setDraft((d) => ({ ...d, user_cooldown_sec: Number(e.target.value) || 0 }))}
                className={NUMBER_INPUT_CLASS}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-muted">
                sec
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-2.5 pt-1">
          <ModalSwitchRow
            title="Show on OBS overlay"
            description="Free (0 YouTube API units)."
            checked={draft.post_to_overlay}
            onChange={(next) => setDraft((d) => ({ ...d, post_to_overlay: next }))}
          />
          <ModalSwitchRow
            title="Post in YouTube chat"
            description="Uses 20 YouTube units/msg when master YT chat is on."
            checked={draft.post_to_chat}
            onChange={(next) => setDraft((d) => ({ ...d, post_to_chat: next }))}
          />
        </div>

        {error && (
          <p className="rounded-lg border border-crimson/35 bg-crimson/10 px-3 py-2 text-[12px] text-crimson">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

export function ChatTimerModal({
  open,
  editingTimer,
  draft,
  setDraft,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  open: boolean;
  editingTimer: ChatTimer | null;
  draft: TimerDraftState;
  setDraft: Dispatch<SetStateAction<TimerDraftState>>;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingTimer ? `Edit ${editingTimer.name || "timer"}` : "New timed message"}
      description="Runs only while the YouTube Live Listener is active."
      busy={busy}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="inline-flex h-10 items-center justify-center rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-muted/60 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="chat-timer-form"
            disabled={busy}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-volt px-4 text-sm font-bold text-obsidian transition hover:bg-volt-soft disabled:opacity-50"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {editingTimer ? "Save changes" : "Create timer"}
          </button>
        </>
      }
    >
      <form id="chat-timer-form" onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="ct-name" className="label-caps mb-1.5 block">
            Name
          </label>
          <input
            id="ct-name"
            value={draft.name}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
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
              {draft.message.length}/{BOT_LIMITS.MAX_MESSAGE}
            </span>
          </div>
          <textarea
            id="ct-message"
            rows={3}
            value={draft.message}
            onChange={(e) => setDraft((d) => ({ ...d, message: e.target.value }))}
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
                value={draft.interval_minutes}
                onChange={(e) => setDraft((d) => ({ ...d, interval_minutes: Number(e.target.value) || 1 }))}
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
                value={draft.min_chat_messages}
                onChange={(e) => setDraft((d) => ({ ...d, min_chat_messages: Number(e.target.value) || 0 }))}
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
                onClick={() => setDraft((d) => ({ ...d, trigger_mode: opt.id }))}
                className={cn(
                  "rounded-xl border px-3 py-2.5 text-left transition",
                  draft.trigger_mode === opt.id
                    ? "border-volt/50 bg-volt/10"
                    : "border-line bg-obsidian/50 hover:border-line-strong",
                )}
              >
                <p className={cn("font-mono text-[11px] font-bold", draft.trigger_mode === opt.id ? "text-volt" : "text-ink")}>
                  {opt.title}
                </p>
                <p className="mt-0.5 text-[11px] text-muted">{opt.desc}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5 pt-1">
          <ModalSwitchRow
            title="Show on OBS overlay"
            description="Free (0 YouTube API units)."
            checked={draft.post_to_overlay}
            onChange={(next) => setDraft((d) => ({ ...d, post_to_overlay: next }))}
          />
          <ModalSwitchRow
            title="Post in YouTube chat"
            description="Uses 20 YouTube units/msg when master YT chat is on."
            checked={draft.post_to_chat}
            onChange={(next) => setDraft((d) => ({ ...d, post_to_chat: next }))}
          />
        </div>

        {error && (
          <p className="rounded-lg border border-crimson/35 bg-crimson/10 px-3 py-2 text-[12px] text-crimson">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
