"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import { Check, Coins, Info, Loader2, Music2, Play, Plus, Square, Upload, X } from "lucide-react";
import { Fader } from "@/components/ui/Fader";
import { Modal } from "@/components/ui/Modal";
import { Toggle } from "@/components/ui/Toggle";
import {
  ACCEPTED_AUDIO_TYPES,
  DEFAULT_CATEGORIES,
  MAX_UPLOAD_BYTES,
  SOUNDS_BUCKET,
  soundStoragePath,
} from "@/lib/constants";
import { BOT_LIMITS } from "@/lib/chat-bot";
import { POINTS_LIMITS } from "@/lib/points";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Command, CommandDraft } from "@/lib/types";
import { cn, isAudioLikeUrl, isHttpUrl, isValidTrigger, normalizeCategory, normalizeTrigger } from "@/lib/utils";
import { useDashboard } from "./DashboardProvider";

const INPUT_CLASS =
  "h-10 w-full rounded-xl border border-line bg-obsidian/70 px-3 text-sm text-ink placeholder:text-muted/70 transition focus:border-volt/60 focus:outline-none focus:ring-1 focus:ring-volt/30";

const ALLOWED_EXTENSIONS = ["mp3", "wav", "ogg", "m4a", "aac", "flac"];
const MIME_BY_EXT: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
};

function resolveAudioMime(file: File): string {
  if (file.type && file.type.startsWith("audio/")) {
    return file.type === "audio/mp3" ? "audio/mpeg" : file.type;
  }
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXT[ext] ?? "audio/mpeg";
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function validateAudioFile(file: File): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const mimeOk = file.type.startsWith("audio/") || Boolean(MIME_BY_EXT[ext]);
  if (!ALLOWED_EXTENSIONS.includes(ext) && !file.type.startsWith("audio/")) {
    return "That file type isn’t supported. Use MP3, WAV, OGG, M4A, AAC or FLAC.";
  }
  if (!mimeOk) {
    return "That doesn’t look like an audio file. Use MP3, WAV, OGG, M4A, AAC or FLAC.";
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return `That file is ${formatBytes(file.size)}. The limit is 5 MB per sound.`;
  }
  if (file.size === 0) return "That file is empty.";
  return null;
}

export interface CommandModalProps {
  open: boolean;
  mode: "create" | "edit";
  command: Command | null;
  userId: string;
  existingTriggers: Array<{ id: string; trigger: string }>;
  onClose: () => void;
  onCreate: (draft: CommandDraft) => Promise<Command>;
  onUpdate: (id: string, patch: Partial<CommandDraft>) => Promise<Command>;
}

export function CommandModal({
  open,
  mode,
  command,
  userId,
  existingTriggers,
  onClose,
  onCreate,
  onUpdate,
}: CommandModalProps) {
  const { globalCooldownSec, viewerCooldownSec } = useDashboard();
  const [triggerBody, setTriggerBody] = useState("");
  const [label, setLabel] = useState("");
  const [category, setCategory] = useState<string>("Hype");
  const [volume, setVolume] = useState(80);
  const [cooldown, setCooldown] = useState("5");
  const [userCooldown, setUserCooldown] = useState("0");
  const [pointCost, setPointCost] = useState("0");
  const [replyTemplate, setReplyTemplate] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [sourceTab, setSourceTab] = useState<"upload" | "url">("upload");
  const [audioUrl, setAudioUrl] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [objectUrl, setObjectUrl] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<"uploading" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Reset the form whenever the modal opens or switches target.
  useEffect(() => {
    if (!open) return;
    setError(null);
    setPendingFile(null);
    setDragOver(false);
    setBusy(false);
    setStage(null);

    if (mode === "edit" && command) {
      setTriggerBody(command.trigger.replace(/^!/, ""));
      setLabel(command.label);
      setCategory(command.category);
      setVolume(command.volume);
      setCooldown(String(command.cooldown_sec));
      setUserCooldown(String(command.user_cooldown_sec ?? 0));
      setPointCost(String(command.point_cost ?? 0));
      setReplyTemplate(command.reply_template ?? "");
      setEnabled(command.enabled);
      setAudioUrl(command.audio_url);
      const isStored = command.audio_url.includes(`/storage/v1/object/public/${SOUNDS_BUCKET}/`);
      setSourceTab(isStored ? "upload" : "url");
      setUrlInput(isStored ? "" : command.audio_url);
    } else {
      setTriggerBody("");
      setLabel("");
      setCategory("Hype");
      setVolume(80);
      setCooldown("5");
      setUserCooldown("0");
      setPointCost("0");
      setReplyTemplate("");
      setEnabled(true);
      setAudioUrl("");
      setSourceTab("upload");
      setUrlInput("");
    }
  }, [open, mode, command]);

  // Local preview URL for a chosen-but-not-yet-uploaded file.
  useEffect(() => {
    if (!pendingFile) {
      setObjectUrl("");
      return;
    }
    const url = URL.createObjectURL(pendingFile);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingFile]);

  const normalizedTrigger = normalizeTrigger(triggerBody);
  const previewableUrl = useMemo(() => {
    if (sourceTab === "url") {
      const value = urlInput.trim();
      return isHttpUrl(value) ? value : "";
    }
    if (pendingFile && objectUrl) return objectUrl;
    return audioUrl;
  }, [sourceTab, urlInput, pendingFile, objectUrl, audioUrl]);

  const categoryOptions = useMemo(() => {
    const options = [...DEFAULT_CATEGORIES] as string[];
    if (command?.category && !options.includes(command.category)) options.push(command.category);
    if (category && !options.includes(category)) options.push(category);
    return options;
  }, [command?.category, category]);

  function handleFile(file: File | null) {
    if (!file) return;
    const problem = validateAudioFile(file);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setPendingFile(file);
  }

  function handleDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer.files?.[0] ?? null;
    handleFile(file);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);

    if (!isValidTrigger(normalizedTrigger)) {
      setError("Trigger must be 1–23 characters using letters, numbers or underscores (example: !airhorn).");
      return;
    }
    const duplicate = existingTriggers.some(
      (item) => item.trigger === normalizedTrigger && item.id !== (command?.id ?? ""),
    );
    if (duplicate) {
      setError(`You already have a pad for ${normalizedTrigger}. Pick a different trigger.`);
      return;
    }

    const cooldownNumber = Number(cooldown);
    if (!Number.isInteger(cooldownNumber) || cooldownNumber < 0 || cooldownNumber > 3600) {
      setError("Sound cooldown must be a whole number of seconds between 0 and 3600.");
      return;
    }

    const userCooldownNumber = Number(userCooldown);
    if (!Number.isInteger(userCooldownNumber) || userCooldownNumber < 0 || userCooldownNumber > 3600) {
      setError("Viewer cooldown must be a whole number of seconds between 0 and 3600.");
      return;
    }

    const costRaw = pointCost.trim();
    const costNumber = costRaw === "" ? NaN : Number(costRaw);
    if (!Number.isInteger(costNumber) || costNumber < 0 || costNumber > POINTS_LIMITS.MAX_COST) {
      setError("Point cost must be a whole number between 0 and 1,000,000 (0 = free).");
      return;
    }

    let finalAudioUrl = "";
    let uploadedPath: string | null = null;

    try {
      if (sourceTab === "upload") {
        if (pendingFile) {
          const problem = validateAudioFile(pendingFile);
          if (problem) throw new Error(problem);

          setBusy(true);
          setStage("uploading");
          const supabase = getSupabaseBrowserClient();
          const path = soundStoragePath(userId, pendingFile.name);
          const { error: uploadError } = await supabase.storage.from(SOUNDS_BUCKET).upload(path, pendingFile, {
            cacheControl: "31536000",
            upsert: false,
            contentType: resolveAudioMime(pendingFile),
          });
          if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);
          uploadedPath = path;
          const { data: publicUrlData } = supabase.storage.from(SOUNDS_BUCKET).getPublicUrl(path);
          finalAudioUrl = publicUrlData.publicUrl;
        } else if (audioUrl) {
          finalAudioUrl = audioUrl;
        } else {
          throw new Error("Choose an audio file to upload, or switch to Direct URL.");
        }
      } else {
        const cleaned = urlInput.trim();
        if (!isHttpUrl(cleaned)) {
          throw new Error("Paste a direct audio URL starting with http:// or https://");
        }
        finalAudioUrl = cleaned;
      }

      setBusy(true);
      setStage("saving");

      const draft: CommandDraft = {
        trigger: normalizedTrigger,
        label: label.trim() || normalizedTrigger,
        category: normalizeCategory(category),
        audio_url: finalAudioUrl,
        volume: Math.round(volume),
        cooldown_sec: cooldownNumber,
        user_cooldown_sec: userCooldownNumber,
        point_cost: costNumber,
        reply_template: replyTemplate.trim() || null,
        enabled,
      };

      if (mode === "edit" && command) {
        await onUpdate(command.id, draft);
      } else {
        await onCreate(draft);
      }
      setBusy(false);
      setStage(null);
      onClose();
    } catch (err) {
      // If the DB write failed after an upload, remove the orphaned file.
      if (uploadedPath) {
        try {
          await getSupabaseBrowserClient().storage.from(SOUNDS_BUCKET).remove([uploadedPath]);
        } catch {
          /* best-effort cleanup */
        }
      }
      setBusy(false);
      setStage(null);
      setError(err instanceof Error ? err.message : "Could not save the command. Try again.");
    }
  }

  const urlLooksValid = isHttpUrl(urlInput.trim());
  const urlHasAudioExt = isAudioLikeUrl(urlInput.trim());

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={mode === "edit" ? `Edit ${command?.trigger ?? "command"}` : "Add a command"}
      description={
        mode === "edit"
          ? "Updates apply to your deck, overlay preload, and next chat redemption."
          : "Link a chat !trigger to a sound, optional point cost, and cooldowns."
      }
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
            form="command-form"
            disabled={busy}
            className="inline-flex h-10 min-w-[132px] items-center justify-center gap-2 rounded-xl bg-volt px-5 text-sm font-bold text-obsidian shadow-[0_10px_26px_-12px_rgba(255,176,0,0.8)] transition hover:bg-volt-soft disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : mode === "edit" ? (
              <Check className="h-4 w-4" strokeWidth={2.6} />
            ) : (
              <Plus className="h-4 w-4" strokeWidth={2.6} />
            )}
            {busy
              ? stage === "uploading"
                ? "Uploading audio…"
                : "Saving…"
              : mode === "edit"
                ? "Save changes"
                : "Add command"}
          </button>
        </>
      }
    >
      <form id="command-form" onSubmit={handleSubmit} className="space-y-5" noValidate>
        {error && (
          <div className="rounded-xl border border-crimson/40 bg-crimson/10 px-3.5 py-2.5 text-[13px] leading-relaxed text-crimson">
            {error}
          </div>
        )}

        {/* Trigger + label */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="cmd-trigger" className="label-caps mb-1.5 block">
              Chat trigger
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm font-bold text-volt">
                !
              </span>
              <input
                id="cmd-trigger"
                value={triggerBody}
                onChange={(event) =>
                  setTriggerBody(
                    event.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9_]/g, "")
                      .slice(0, 23),
                  )
                }
                placeholder="airhorn"
                autoComplete="off"
                spellCheck={false}
                className={cn(INPUT_CLASS, "pl-7 font-mono font-semibold")}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-muted">
              Chat trigger: <span className="font-mono text-ink/85">{normalizedTrigger || "!trigger"}</span>
            </p>
          </div>

          <div>
            <label htmlFor="cmd-label" className="label-caps mb-1.5 block">
              Pad label
            </label>
            <input
              id="cmd-label"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="Airhorn blast"
              maxLength={60}
              className={INPUT_CLASS}
            />
            <p className="mt-1.5 text-[11px] text-muted">Shown on the sound pad and overlay toast.</p>
          </div>
        </div>

        {/* Audio source */}
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="label-caps">Audio source</span>
            <div className="inline-flex rounded-lg border border-line bg-obsidian/70 p-0.5">
              {(["upload", "url"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setSourceTab(tab)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition",
                    sourceTab === tab ? "bg-raised text-volt" : "text-muted hover:text-ink",
                  )}
                >
                  {tab === "upload" ? <Upload className="h-3 w-3" /> : <Music2 className="h-3 w-3" />}
                  {tab === "upload" ? "Upload file" : "Direct URL"}
                </button>
              ))}
            </div>
          </div>

          {sourceTab === "upload" ? (
            <div key="audio-upload" className="space-y-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPTED_AUDIO_TYPES}
                className="hidden"
                onChange={(event) => {
                  handleFile(event.target.files?.[0] ?? null);
                  event.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                className={cn(
                  "flex w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-4 py-5 text-center transition",
                  dragOver
                    ? "border-volt bg-volt/10"
                    : "border-line-strong bg-obsidian/50 hover:border-volt/50 hover:bg-obsidian/80",
                )}
              >
                <Upload className="h-5 w-5 text-volt" />
                <span className="text-sm font-medium text-ink">
                  {pendingFile ? "Choose a different file" : "Click or drop an audio file here"}
                </span>
                <span className="text-[11px] text-muted">
                  MP3, WAV, OGG, M4A, AAC or FLAC · stored in your private folder · max 5 MB
                </span>
              </button>

              {pendingFile && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-mint/30 bg-mint/[0.05] px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Music2 className="h-4 w-4 shrink-0 text-mint" />
                    <span className="truncate text-xs text-ink">{pendingFile.name}</span>
                    <span className="shrink-0 font-mono text-[10px] text-muted">
                      {formatBytes(pendingFile.size)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingFile(null)}
                    aria-label="Remove selected file"
                    className="shrink-0 text-muted transition hover:text-crimson"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {mode === "edit" && audioUrl && !pendingFile && (
                <p className="text-[11px] text-muted">
                  Current audio is saved. Choose a new file to replace it, or leave it as is.
                </p>
              )}
            </div>
          ) : (
            <div key="audio-url" className="space-y-2">
              <input
                value={urlInput}
                onChange={(event) => setUrlInput(event.target.value)}
                placeholder="https://example.com/sounds/airhorn.mp3"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                aria-label="Direct audio URL"
                className={cn(INPUT_CLASS, "font-mono text-[12px]")}
              />
              {urlInput.trim() && !urlLooksValid && (
                <p className="text-[11px] leading-relaxed text-crimson">
                  Enter a full URL starting with http:// or https://
                </p>
              )}
              <p className="text-[11px] leading-relaxed text-muted">
                Paste a public, direct link to an <span className="font-mono text-ink/80">.mp3</span> /{" "}
                <span className="font-mono text-ink/80">.wav</span> file (the host must allow hotlinking).
                {urlInput.trim() && urlLooksValid && !urlHasAudioExt && (
                  <span className="text-volt">
                    {" "}
                    Heads-up: that URL doesn’t end in an audio extension — make sure it points straight to
                    the file.
                  </span>
                )}
              </p>
            </div>
          )}

          {previewableUrl && (
            <div className="mt-2.5">
              <AudioPreview url={previewableUrl} />
            </div>
          )}
        </div>

        {/* Category */}
        <div>
          <label htmlFor="cmd-category" className="label-caps mb-1.5 block">
            Category
          </label>
          <select
            id="cmd-category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className={cn(INPUT_CLASS, "appearance-none pr-8 sm:max-w-xs")}
            style={{
              backgroundImage:
                "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238A92A0' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'><polyline points='6 9 12 15 18 9'/></svg>\")",
              backgroundRepeat: "no-repeat",
              backgroundPosition: "right 12px center",
            }}
          >
            {categoryOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-[11px] text-muted">Groups pads on the deck and colors their LED.</p>
        </div>

        {/* Redeem cost + cooldowns */}
        <div className="space-y-4 rounded-2xl border border-line bg-obsidian/40 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="label-caps text-volt">Chat redemption</p>
              <p className="mt-1 text-[12px] text-muted">
                Optional point cost and chat cooldown limits.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-muted">
              <span
                className="rounded-md border border-line bg-obsidian/70 px-2 py-1"
                title="Global chat cooldown for every sound — change it in Settings"
              >
                global {globalCooldownSec > 0 ? `${globalCooldownSec}s` : "off"}
              </span>
              <span
                className="rounded-md border border-line bg-obsidian/70 px-2 py-1"
                title="Board-wide per-viewer cooldown across all sounds — change it in Settings"
              >
                viewer-wide {viewerCooldownSec > 0 ? `${viewerCooldownSec}s` : "off"}
              </span>
            </div>
          </div>

          {/* Point cost */}
          <div>
            <label htmlFor="cmd-point-cost" className="label-caps mb-1.5 block">
              Point cost to redeem
            </label>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="relative w-full sm:w-44">
                <Coins className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-volt" />
                <input
                  id="cmd-point-cost"
                  type="number"
                  min={0}
                  max={POINTS_LIMITS.MAX_COST}
                  step={1}
                  inputMode="numeric"
                  value={pointCost}
                  onChange={(event) => setPointCost(event.target.value)}
                  className={cn(INPUT_CLASS, "pl-9 pr-11 font-mono font-semibold")}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-muted">
                  pts
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[0, 10, 25, 50, 100].map((preset) => {
                  const active = Number(pointCost) === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setPointCost(String(preset))}
                      aria-pressed={active}
                      className={cn(
                        "rounded-md border px-2 py-1 font-mono text-[10px] font-semibold transition",
                        active
                          ? "border-volt/60 bg-volt/15 text-volt"
                          : "border-line bg-obsidian/60 text-muted hover:text-ink",
                      )}
                    >
                      {preset === 0 ? "Free" : `${preset} pts`}
                    </button>
                  );
                })}
              </div>
            </div>
            <p className="mt-1.5 text-[11px] text-muted">
              <span className="text-ink/80">0 = free.</span> Charged only when played from chat. Earn rates live in Settings.
            </p>
          </div>

          {/* Per-viewer + per-sound cooldowns */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cmd-user-cooldown" className="label-caps mb-1.5 block">
                Viewer cooldown (seconds)
              </label>
              <input
                id="cmd-user-cooldown"
                type="number"
                min={0}
                max={3600}
                step={1}
                inputMode="numeric"
                value={userCooldown}
                onChange={(event) => setUserCooldown(event.target.value)}
                className={cn(INPUT_CLASS, "font-mono")}
              />
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {[0, 15, 30, 60].map((preset) => {
                  const active = Number(userCooldown) === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setUserCooldown(String(preset))}
                      aria-pressed={active}
                      className={cn(
                        "rounded-md border px-2 py-0.5 font-mono text-[10px] transition",
                        active
                          ? "border-volt/60 bg-volt/15 text-volt"
                          : "border-line bg-obsidian/60 text-muted hover:text-ink",
                      )}
                    >
                      {preset === 0 ? "Off" : `${preset}s`}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-muted">
                Same viewer, this pad. <span className="text-ink/80">0 = off.</span>
              </p>
            </div>

            <div>
              <label htmlFor="cmd-cooldown" className="label-caps mb-1.5 block">
                Sound cooldown (seconds)
              </label>
              <input
                id="cmd-cooldown"
                type="number"
                min={0}
                max={3600}
                step={1}
                inputMode="numeric"
                value={cooldown}
                onChange={(event) => setCooldown(event.target.value)}
                className={cn(INPUT_CLASS, "font-mono")}
              />
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {[0, 5, 15, 30].map((preset) => {
                  const active = Number(cooldown) === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCooldown(String(preset))}
                      aria-pressed={active}
                      className={cn(
                        "rounded-md border px-2 py-0.5 font-mono text-[10px] transition",
                        active
                          ? "border-volt/60 bg-volt/15 text-volt"
                          : "border-line bg-obsidian/60 text-muted hover:text-ink",
                      )}
                    >
                      {preset === 0 ? "Off" : `${preset}s`}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-muted">
                Everyone, this pad. <span className="text-ink/80">0 = off.</span>
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="cmd-reply-template" className="label-caps mb-1.5 block">
              Custom redemption message (optional)
            </label>
            <input
              id="cmd-reply-template"
              value={replyTemplate}
              onChange={(event) => setReplyTemplate(event.target.value)}
              placeholder="Leave blank to use your default template from Chat Bot"
              maxLength={BOT_LIMITS.MAX_TEMPLATE}
              className={INPUT_CLASS}
            />
            <p className="mt-1.5 text-[11px] text-muted">
              Variables: <span className="font-mono text-ink/80">{"{user} {trigger} {label} {points} {balance}"}</span>
            </p>
          </div>

          <p className="flex items-center gap-2 text-[11px] text-muted">
            <Info className="h-3.5 w-3.5 shrink-0 text-muted" />
            <span>Longest active cooldown wins. Manual deck clicks are always instant and free.</span>
          </p>
        </div>

        {/* Volume + enabled */}
        <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="label-caps">Pad volume</label>
              <span className="font-mono text-xs font-semibold text-volt">{Math.round(volume)}%</span>
            </div>
            <div className="rounded-xl border border-line bg-obsidian/60 px-3 py-2">
              <Fader value={volume} onChange={setVolume} ariaLabel="Pad volume" />
            </div>
            <p className="mt-1.5 text-[11px] text-muted">
              Final loudness = pad volume × master volume. Set master volume in the top bar.
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-obsidian/60 px-3.5 py-3 sm:justify-start">
            <div>
              <p className="text-sm font-semibold text-ink">Enabled</p>
              <p className="text-[11px] text-muted">Live on deck &amp; chat</p>
            </div>
            <Toggle checked={enabled} onChange={setEnabled} label="Enabled on deck and chat" />
          </div>
        </div>
      </form>
    </Modal>
  );
}

/** Small preview player that works with uploadedStorage URLs, remote URLs and blob URLs. */
function AudioPreview({ url }: { url: string }) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setPlaying(false);
    setFailed(false);
    const audio = audioRef.current;
    audioRef.current = null;
    if (audio) {
      try {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      } catch {
        /* ignore */
      }
    }
  }, [url]);

  useEffect(() => {
    return () => {
      const audio = audioRef.current;
      audioRef.current = null;
      if (audio) {
        try {
          audio.pause();
          audio.removeAttribute("src");
          audio.load();
        } catch {
          /* ignore */
        }
      }
    };
  }, []);

  function toggle() {
    if (!url) return;
    setFailed(false);
    if (playing) {
      audioRef.current?.pause();
      setPlaying(false);
      return;
    }
    let audio = audioRef.current;
    if (!audio) {
      audio = new Audio(url);
      audio.preload = "auto";
      audio.volume = 0.85;
      audio.addEventListener("ended", () => setPlaying(false));
      audio.addEventListener("error", () => {
        setPlaying(false);
        setFailed(true);
      });
      audioRef.current = audio;
    }
    audio
      .play()
      .then(() => setPlaying(true))
      .catch(() => {
        setPlaying(false);
        setFailed(true);
      });
  }

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <button
        type="button"
        onClick={toggle}
        className={cn(
          "inline-flex h-9 items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition active:translate-y-px",
          playing
            ? "border-mint/50 bg-mint/10 text-mint"
            : "border-line-strong bg-raised text-ink hover:border-volt/60 hover:text-volt",
        )}
      >
        {playing ? (
          <>
            <Square className="h-3 w-3" fill="currentColor" /> Stop preview
          </>
        ) : (
          <>
            <Play className="h-3 w-3" fill="currentColor" /> Preview sound
          </>
        )}
      </button>
      {playing && (
        <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.14em] text-mint">
          <span className="eq-bar h-3 w-[3px] rounded-full bg-mint" />
          <span className="eq-bar h-3 w-[3px] rounded-full bg-mint" style={{ animationDelay: "0.2s" }} />
          <span className="eq-bar h-3 w-[3px] rounded-full bg-mint" style={{ animationDelay: "0.4s" }} />
          Playing preview
        </span>
      )}
      {failed && <span className="text-xs text-crimson">Couldn’t load that audio — check the file or URL.</span>}
    </div>
  );
}
