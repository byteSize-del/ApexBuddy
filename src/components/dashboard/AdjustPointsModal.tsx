"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Loader2, Minus, Plus } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { initialsOf } from "@/lib/avatar";
import { POINTS_LIMITS, formatPoints, viewerKeyForName } from "@/lib/points";
import type { AdjustPointsResult, ViewerPoints } from "@/lib/types";
import { cn } from "@/lib/utils";

const INPUT_CLASS =
  "h-10 w-full rounded-xl border border-line bg-obsidian/70 px-3 text-sm text-ink placeholder:text-muted/70 transition focus:border-volt/60 focus:outline-none focus:ring-1 focus:ring-volt/30";
const WHOLE_NUMBER_RE = /^\d+$/;

export interface AdjustPointsModalProps {
  open: boolean;
  target: ViewerPoints | null;
  initialMode: "add" | "deduct";
  existing: ViewerPoints[];
  onClose: () => void;
  onApply: (input: { viewerKey: string; displayName: string; delta: number }) => Promise<AdjustPointsResult>;
}

export function AdjustPointsModal({
  open,
  target,
  initialMode,
  existing,
  onClose,
  onApply,
}: AdjustPointsModalProps) {
  const [mode, setMode] = useState<"add" | "deduct">(initialMode);
  const [nameInput, setNameInput] = useState("");
  const [amount, setAmount] = useState("25");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setNameInput("");
    setAmount(initialMode === "deduct" ? "25" : "50");
    setBusy(false);
    setError(null);
  }, [open, initialMode, target?.viewer_key]);

  const typedName = nameInput.trim().slice(0, 80);
  const matched = target
    ? target
    : typedName
      ? existing.find((row) => row.display_name.trim().toLowerCase() === typedName.toLowerCase()) ?? null
      : null;
  const resolvedName = target ? target.display_name : typedName || matched?.display_name || "";
  const resolvedKey = target
    ? target.viewer_key
    : matched
      ? matched.viewer_key
      : typedName
        ? viewerKeyForName(typedName)
        : "";
  const balancedViewer = target ?? matched;

  const rawAmount = amount.trim();
  const amountNumber = WHOLE_NUMBER_RE.test(rawAmount) ? Number(rawAmount) : NaN;
  const validAmount =
    Number.isInteger(amountNumber) && amountNumber >= 1 && amountNumber <= POINTS_LIMITS.MAX_ADJUST;
  const currentBalance = balancedViewer ? balancedViewer.points : null;
  const preview = validAmount
    ? mode === "add"
      ? Math.min(POINTS_LIMITS.MAX_BALANCE, (currentBalance ?? 0) + amountNumber)
      : Math.max(0, (currentBalance ?? 0) - amountNumber)
    : null;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (!resolvedName || !resolvedKey) {
      setError("Enter the viewer’s display name.");
      return;
    }
    if (!validAmount) {
      setError("Enter a whole number of points between 1 and 1,000,000.");
      return;
    }
    setBusy(true);
    try {
      await onApply({
        viewerKey: resolvedKey,
        displayName: resolvedName,
        delta: mode === "add" ? amountNumber : -amountNumber,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not adjust points. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      title={target ? `${mode === "add" ? "Add points" : "Deduct points"} · ${target.display_name}` : "Adjust viewer points"}
      description={
        target
          ? "Changes apply instantly and refresh the overlay leaderboard."
          : "Grant or deduct points for any viewer. Type a name that already exists to update that viewer."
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
            form="points-adjust-form"
            disabled={busy}
            className="inline-flex h-10 min-w-[140px] items-center justify-center gap-2 rounded-xl bg-volt px-5 text-sm font-bold text-obsidian shadow-[0_10px_26px_-12px_rgba(255,176,0,0.8)] transition hover:bg-volt-soft disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : mode === "add" ? (
              <Plus className="h-4 w-4" strokeWidth={2.6} />
            ) : (
              <Minus className="h-4 w-4" strokeWidth={2.6} />
            )}
            {busy ? "Saving…" : mode === "add" ? "Add points" : "Deduct points"}
          </button>
        </>
      }
    >
      <form id="points-adjust-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div className="rounded-xl border border-crimson/40 bg-crimson/10 px-3.5 py-2.5 text-[13px] leading-relaxed text-crimson">
            {error}
          </div>
        )}

        {target ? (
          <div className="flex items-center gap-3 rounded-xl border border-line bg-obsidian/60 p-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line-strong bg-raised text-[11px] font-bold text-volt">
              {initialsOf(target.display_name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">{target.display_name}</p>
              <p className="mt-0.5 truncate font-mono text-[11px] text-muted">
                balance {formatPoints(target.points)} pts · earned {formatPoints(target.total_earned)} · spent{" "}
                {formatPoints(target.total_spent)}
              </p>
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor="points-adjust-name" className="label-caps mb-1.5 block">
              Viewer display name
            </label>
            <input
              id="points-adjust-name"
              value={nameInput}
              onChange={(event) => {
                setNameInput(event.target.value);
                setError(null);
              }}
              placeholder="e.g. NightOwl"
              maxLength={80}
              autoComplete="off"
              spellCheck={false}
              className={INPUT_CLASS}
            />
            {typedName && matched && (
              <p className="mt-1.5 text-[11px] leading-relaxed text-mint">
                Matches existing viewer{" "}
                <span className="font-semibold">{matched.display_name}</span> ({formatPoints(matched.points)}{" "}
                pts).
              </p>
            )}
            {typedName && !matched && (
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                New viewer row — starts at 0 pts. YouTube chatters are tracked by channel ID, so a name-based
                row may stay separate from their chat balance.
              </p>
            )}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <span className="label-caps mb-1.5 block">Action</span>
            <div
              className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-obsidian/70 p-1"
              role="group"
              aria-label="Adjustment direction"
            >
              <button
                type="button"
                onClick={() => {
                  setMode("add");
                  setError(null);
                }}
                aria-pressed={mode === "add"}
                className={cn(
                  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition",
                  mode === "add"
                    ? "bg-mint/15 text-mint shadow-[0_1px_0_rgba(0,0,0,0.5)]"
                    : "text-muted hover:text-ink",
                )}
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.6} />
                Add
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("deduct");
                  setError(null);
                }}
                aria-pressed={mode === "deduct"}
                className={cn(
                  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition",
                  mode === "deduct"
                    ? "bg-crimson/15 text-crimson shadow-[0_1px_0_rgba(0,0,0,0.5)]"
                    : "text-muted hover:text-ink",
                )}
              >
                <Minus className="h-3.5 w-3.5" strokeWidth={2.6} />
                Deduct
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="points-adjust-amount" className="label-caps mb-1.5 block">
              Points
            </label>
            <div className="relative">
              <input
                id="points-adjust-amount"
                type="number"
                min={1}
                max={POINTS_LIMITS.MAX_ADJUST}
                step={1}
                inputMode="numeric"
                value={amount}
                onChange={(event) => {
                  setAmount(event.target.value);
                  setError(null);
                }}
                className={cn(INPUT_CLASS, "pr-12 font-mono font-semibold")}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[11px] text-muted">
                pts
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
            Quick amount
          </span>
          {[10, 25, 50, 100, 250].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setAmount(String(preset));
                setError(null);
              }}
              className={cn(
                "rounded-md border px-2 py-1 font-mono text-[10px] font-semibold transition",
                rawAmount === String(preset)
                  ? "border-volt/60 bg-volt/15 text-volt"
                  : "border-line bg-obsidian/60 text-muted hover:text-ink",
              )}
            >
              {preset}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-obsidian/50 px-3.5 py-3">
          <div className="min-w-0">
            <p className="label-caps">Balance preview</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              {balancedViewer
                ? mode === "add"
                  ? "Adds to their spendable balance and lifetime earned total."
                  : "Deducts from their balance (never below 0) and adds to lifetime spent."
                : "New viewers start at 0 pts; adding creates the row."}
            </p>
          </div>
          <p className="shrink-0 text-right font-mono text-sm font-bold text-ink">
            {preview !== null ? (
              <>
                <span className="text-muted">{formatPoints(currentBalance ?? 0)}</span>{" "}
                <span className="text-muted">→</span>{" "}
                <span className={mode === "add" ? "text-mint" : "text-crimson"}>{formatPoints(preview)}</span>{" "}
                <span className="text-[10px] font-medium text-muted">pts</span>
              </>
            ) : (
              <span className="text-muted">—</span>
            )}
          </p>
        </div>
      </form>
    </Modal>
  );
}
