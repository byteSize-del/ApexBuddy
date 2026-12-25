"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  ArrowUpRight,
  AudioLines,
  Coins,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardProvider";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Toggle } from "@/components/ui/Toggle";
import { categoryMeta } from "@/lib/constants";
import { formatPoints } from "@/lib/points";
import { resolveChannelSlug } from "@/lib/public-commands";
import type { Command } from "@/lib/types";
import { cn } from "@/lib/utils";

const loadCommandModal = () => import("@/components/dashboard/CommandModal");
const CommandModal = dynamic(() => loadCommandModal().then((mod) => mod.CommandModal), {
  ssr: false,
});

function prefetchCommandModal(): void {
  void loadCommandModal().catch(() => {
    /* ignore preload error; click will retry */
  });
}

function audioSourceLabel(url: string): string {
  if (url.includes("/storage/v1/object/public/sounds/")) return "Uploaded file";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Direct URL";
  }
}

export default function CommandsPage() {
  const {
    commands,
    profile,
    createCommand,
    updateCommand,
    deleteCommand,
    toggleCommand,
    triggerManual,
  } = useDashboard();

  const [modalOpen, setModalOpen] = useState(false);
  const [modalMounted, setModalMounted] = useState(false);
  const [editing, setEditing] = useState<Command | null>(null);
  const [deleting, setDeleting] = useState<Command | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");

  const enabledCount = useMemo(() => commands.filter((c) => c.enabled).length, [commands]);
  const totalPlays = useMemo(() => commands.reduce((sum, c) => sum + c.play_count, 0), [commands]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const cmd of commands) counts.set(cmd.category, (counts.get(cmd.category) ?? 0) + 1);
    return Array.from(counts.entries());
  }, [commands]);

  const activeCategory =
    categoryFilter === "All" || categoryCounts.some(([name]) => name === categoryFilter)
      ? categoryFilter
      : "All";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return commands.filter((cmd) => {
      const inCategory = activeCategory === "All" || cmd.category === activeCategory;
      const matches =
        !q ||
        cmd.trigger.includes(q) ||
        cmd.label.toLowerCase().includes(q) ||
        cmd.category.toLowerCase().includes(q);
      return inCategory && matches;
    });
  }, [commands, activeCategory, query]);

  const existingTriggers = useMemo(
    () => commands.map((cmd) => ({ id: cmd.id, trigger: cmd.trigger })),
    [commands],
  );
  const channelSlug = useMemo(() => (profile ? resolveChannelSlug(profile) : null), [profile]);

  function openCreate() {
    setEditing(null);
    setModalMounted(true);
    setModalOpen(true);
  }

  function openEdit(command: Command) {
    setEditing(command);
    setModalMounted(true);
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
  }

  async function handleToggle(command: Command, next: boolean) {
    setActionError(null);
    setTogglingId(command.id);
    try {
      await toggleCommand(command.id, next);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update the command.");
    } finally {
      setTogglingId(null);
    }
  }

  async function handlePlay(command: Command) {
    setPlayingId(command.id);
    await triggerManual(command);
    window.setTimeout(() => setPlayingId((current) => (current === command.id ? null : current)), 420);
  }

  async function handleDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await deleteCommand(deleting.id);
      setDeleting(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete the command.");
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-caps text-volt">Deck Builder</p>
          <h1 className="mt-2 text-2xl font-bold tracking-[-0.02em] sm:text-[28px]">Command Manager</h1>
          <p className="mt-1.5 text-[13px] text-muted">
            Map each <span className="font-mono text-ink/85">!trigger</span> to a sound, optional point cost, and cooldowns.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {channelSlug && (
            <a
              href={`/commands/${encodeURIComponent(channelSlug)}`}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-volt/60 hover:text-volt"
            >
              Public list
              <ArrowUpRight className="h-4 w-4" />
            </a>
          )}
          <button
            type="button"
            onClick={openCreate}
            onPointerEnter={prefetchCommandModal}
            onFocus={prefetchCommandModal}
            disabled={!profile}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-volt px-5 text-sm font-bold text-obsidian shadow-[0_12px_30px_-12px_rgba(255,176,0,0.8)] transition hover:bg-volt-soft active:translate-y-px disabled:opacity-50"
          >
            <Plus className="h-4 w-4" strokeWidth={2.6} />
            New Command
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        <StatTile label="Commands" value={String(commands.length)} accent="text-ink" />
        <StatTile label="Live on deck" value={`${enabledCount}`} accent="text-mint" />
        <StatTile label="Total plays" value={totalPlays.toLocaleString()} accent="text-volt" />
      </div>

      {actionError && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-crimson/40 bg-crimson/10 px-4 py-3 text-[13px] text-crimson">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} aria-label="Dismiss error" className="shrink-0 opacity-80 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* List */}
      <section className="panel overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1">
            <FilterChip label="All" count={commands.length} active={activeCategory === "All"} onClick={() => setCategoryFilter("All")} />
            {categoryCounts.map(([name, count]) => (
              <FilterChip
                key={name}
                label={name}
                count={count}
                dotClass={categoryMeta(name).dot}
                active={activeCategory === name}
                onClick={() => setCategoryFilter(name)}
              />
            ))}
          </div>
          <div className="relative w-full sm:w-60">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search trigger, label, category…"
              aria-label="Search commands"
              className="h-9 w-full rounded-xl border border-line bg-obsidian/60 pl-9 pr-8 text-[13px] text-ink placeholder:text-muted/80 focus:border-volt/60 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {commands.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-volt/30 bg-volt/10 text-volt shadow-[0_4px_0_0_#060708]">
              <AudioLines className="h-6 w-6" />
            </span>
            <h2 className="mt-5 text-lg font-bold tracking-tight">No commands yet</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
              Build your first pad. Give it a trigger like{" "}
              <span className="font-mono text-ink">!airhorn</span>, attach a sound, and it appears on your Live
              Deck instantly.
            </p>
            <button
              type="button"
              onClick={openCreate}
              onPointerEnter={prefetchCommandModal}
              onFocus={prefetchCommandModal}
              disabled={!profile}
              className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-volt px-5 text-sm font-bold text-obsidian transition hover:bg-volt-soft disabled:opacity-50"
            >
              <Plus className="h-4 w-4" strokeWidth={2.6} />
              Add your first command
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-semibold text-ink">No commands match those filters.</p>
            <p className="mt-1 text-sm text-muted">Try a different search or category.</p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setCategoryFilter("All");
              }}
              className="mt-4 inline-flex h-9 items-center rounded-xl border border-line-strong bg-raised px-4 text-xs font-semibold text-ink transition hover:border-volt/60 hover:text-volt"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {filtered.map((command) => {
              const meta = categoryMeta(command.category);
              const toggleBusy = togglingId === command.id;
              return (
                <li
                  key={command.id}
                  className={cn(
                    "flex flex-col gap-3 px-4 py-4 transition sm:flex-row sm:items-center sm:justify-between sm:px-5",
                    command.enabled ? "hover:bg-raised/40" : "bg-obsidian/30",
                  )}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className={cn(
                        "mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full",
                        meta.dot,
                        !command.enabled && "opacity-40",
                      )}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span
                          className={cn(
                            "font-mono text-[15px] font-bold tracking-tight",
                            command.enabled ? meta.text : "text-muted line-through decoration-muted/60",
                          )}
                        >
                          {command.trigger}
                        </span>
                        <span className="truncate text-sm font-medium text-ink/90">{command.label}</span>
                        {!command.enabled && (
                          <span className="rounded-full border border-line bg-raised px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
                            Paused
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 font-mono text-[10px] text-muted">
                        <span className={meta.text}>{command.category}</span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="inline-block h-1 w-10 overflow-hidden rounded-full bg-line align-middle">
                            <span
                              className="block h-full rounded-full bg-volt"
                              style={{ width: `${Math.min(100, Math.max(0, command.volume))}%` }}
                            />
                          </span>
                          vol {command.volume}%
                        </span>
                        <span title="Sound cooldown for everyone (chat only)">
                          sound cd {command.cooldown_sec}s
                        </span>
                        {(command.user_cooldown_sec ?? 0) > 0 && (
                          <span
                            title="Per-viewer cooldown for this sound (chat only)"
                            className="text-ink/75"
                          >
                            viewer cd {command.user_cooldown_sec}s
                          </span>
                        )}
                        {(command.point_cost ?? 0) > 0 ? (
                          <span className="inline-flex items-center gap-1 text-volt">
                            <Coins className="h-3 w-3" />
                            {formatPoints(command.point_cost)} pts
                          </span>
                        ) : (
                          <span>Free</span>
                        )}
                        <span>{command.play_count.toLocaleString()} plays</span>
                        <span className="hidden max-w-[220px] truncate sm:inline">
                          {audioSourceLabel(command.audio_url)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-[22px] sm:justify-end sm:pl-0">
                    <button
                      type="button"
                      onClick={() => void handlePlay(command)}
                      disabled={!command.enabled}
                      title={command.enabled ? `Play ${command.trigger} now` : "Enable the command to play it"}
                      aria-label={`Play ${command.trigger}`}
                      className={cn(
                        "inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line-strong bg-raised transition hover:border-volt/60 hover:text-volt disabled:cursor-not-allowed disabled:opacity-40",
                        playingId === command.id ? "border-volt/70 text-volt" : "text-ink",
                      )}
                    >
                      <Play className="h-3.5 w-3.5" fill="currentColor" />
                    </button>

                    <div className="mx-1 flex items-center gap-2">
                      <Toggle
                        checked={command.enabled}
                        onChange={(next) => void handleToggle(command, next)}
                        disabled={toggleBusy}
                        size="sm"
                        label={command.enabled ? `Pause ${command.trigger}` : `Enable ${command.trigger}`}
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => openEdit(command)}
                      onPointerEnter={prefetchCommandModal}
                      onFocus={prefetchCommandModal}
                      title={`Edit ${command.trigger}`}
                      aria-label={`Edit ${command.trigger}`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-raised px-3 text-xs font-semibold text-ink transition hover:border-volt/60 hover:text-volt"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleting(command);
                      }}
                      title={`Delete ${command.trigger}`}
                      aria-label={`Delete ${command.trigger}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line-strong bg-raised text-muted transition hover:border-crimson/60 hover:text-crimson"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {commands.length > 0 && (
        <p className="flex items-center gap-2 text-[11px] text-muted">
          <Pause className="h-3 w-3 shrink-0" />
          Paused commands stay saved but are hidden from the deck and chat. Deleting removes uploaded audio too.
        </p>
      )}

      {profile && modalMounted && (
        <CommandModal
          open={modalOpen}
          mode={editing ? "edit" : "create"}
          command={editing}
          userId={profile.id}
          existingTriggers={existingTriggers}
          onClose={closeModal}
          onCreate={createCommand}
          onUpdate={updateCommand}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title={deleting ? `Delete ${deleting.trigger}?` : "Delete command?"}
        message={
          deleting
            ? `“${deleting.label || deleting.trigger}” will disappear from your deck and be ignored in chat. Its uploaded audio file is removed from storage. Play history stays in the Activity Log.`
            : ""
        }
        confirmLabel="Delete command"
        busy={deleteBusy}
        onConfirm={() => void handleDelete()}
        onClose={() => {
          if (!deleteBusy) setDeleting(null);
        }}
      >
        {deleteError && (
          <p className="mt-3 rounded-xl border border-crimson/40 bg-crimson/10 px-3 py-2 text-xs text-crimson">
            {deleteError}
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}

function StatTile({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className="panel flex flex-col gap-1 px-4 py-3.5">
      <span className="label-caps">{label}</span>
      <span className={cn("font-mono text-2xl font-bold tracking-tight", accent)}>{value}</span>
    </div>
  );
}

function FilterChip({
  label,
  count,
  active,
  onClick,
  dotClass,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
  dotClass?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition",
        active
          ? "border-volt/60 bg-volt/15 text-volt"
          : "border-line bg-obsidian/50 text-muted hover:border-line-strong hover:text-ink",
      )}
    >
      {dotClass && <span className={cn("h-1.5 w-1.5 rounded-full", dotClass)} />}
      {label}
      <span className={cn("font-mono text-[10px]", active ? "text-volt/80" : "text-muted/80")}>{count}</span>
    </button>
  );
}
