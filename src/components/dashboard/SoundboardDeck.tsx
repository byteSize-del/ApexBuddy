"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, AudioLines, Plus, Search, X } from "lucide-react";
import { categoryMeta } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { useDashboard } from "./DashboardProvider";
import { PadButton } from "./PadButton";

export function SoundboardDeck() {
  const { commands, broadcastStatus } = useDashboard();
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");

  const enabled = useMemo(() => commands.filter((c) => c.enabled), [commands]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const cmd of enabled) counts.set(cmd.category, (counts.get(cmd.category) ?? 0) + 1);
    return Array.from(counts.entries());
  }, [enabled]);

  // If the selected category disappears (deleted/hidden), fall back to "All".
  const activeCategory = categoryCounts.some(([name]) => name === category) ? category : "All";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enabled.filter((cmd) => {
      const inCategory = activeCategory === "All" || cmd.category === activeCategory;
      const matches = !q || cmd.trigger.includes(q) || cmd.label.toLowerCase().includes(q);
      return inCategory && matches;
    });
  }, [enabled, activeCategory, query]);

  const totalPlays = useMemo(() => commands.reduce((sum, c) => sum + c.play_count, 0), [commands]);

  return (
    <section className="panel overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-line-strong bg-raised text-volt">
              <AudioLines className="h-[18px] w-[18px]" />
            </span>
            <div>
              <h2 className="text-base font-semibold tracking-tight">Tactile Soundboard Deck</h2>
              <p className="text-[12px] text-muted">
                Click any pad to fire it instantly — locally and in OBS. Manual clicks ignore cooldowns and
                point costs.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-obsidian/60 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
            <span className="text-ink">{enabled.length}</span> live pad{enabled.length === 1 ? "" : "s"}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-obsidian/60 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
            <span className="text-ink">{totalPlays.toLocaleString()}</span> total plays
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em]",
              broadcastStatus === "live"
                ? "border-mint/30 bg-mint/[0.07] text-mint"
                : broadcastStatus === "connecting"
                  ? "border-volt/30 bg-volt/[0.07] text-volt"
                  : "border-crimson/30 bg-crimson/[0.07] text-crimson",
            )}
          >
            <span className="led bg-current" />
            OBS relay {broadcastStatus === "live" ? "live" : broadcastStatus === "connecting" ? "linking" : "offline"}
          </span>
        </div>
      </div>

      {commands.length === 0 ? (
        <EmptyDeck />
      ) : enabled.length === 0 ? (
        <div className="px-6 py-16 text-center">
          <p className="text-base font-semibold">Every command is paused.</p>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
            Re-enable a pad in the Command Manager to bring it back to the deck.
          </p>
          <Link
            href="/dashboard/commands"
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-volt px-4 text-sm font-bold text-obsidian transition hover:bg-volt-soft"
          >
            Open Command Manager
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <>
          {/* Filters */}
          <div className="flex flex-col gap-3 border-b border-line/70 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="no-scrollbar -mx-1 flex items-center gap-1.5 overflow-x-auto px-1">
              <FilterChip label="All" count={enabled.length} active={activeCategory === "All"} onClick={() => setCategory("All")} />
              {categoryCounts.map(([name, count]) => (
                <FilterChip
                  key={name}
                  label={name}
                  count={count}
                  dotClass={categoryMeta(name).dot}
                  active={activeCategory === name}
                  onClick={() => setCategory(name)}
                />
              ))}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find a pad…"
                aria-label="Search pads"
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

          {/* Pads */}
          <div className="p-4 sm:p-6">
            {filtered.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line-strong px-6 py-14 text-center">
                <p className="text-sm font-semibold text-ink">No pads match that filter.</p>
                <p className="mt-1 text-sm text-muted">Try another category or clear the search.</p>
                <button
                  type="button"
                  onClick={() => {
                    setCategory("All");
                    setQuery("");
                  }}
                  className="mt-4 inline-flex h-9 items-center rounded-xl border border-line-strong bg-raised px-4 text-xs font-semibold text-ink transition hover:border-volt/60 hover:text-volt"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                {filtered.map((command) => (
                  <PadButton key={command.id} command={command} />
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </section>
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

function EmptyDeck() {
  return (
    <div className="px-6 py-14 text-center sm:py-16">
      <div className="relative mx-auto flex h-16 w-16 items-center justify-center">
        <span className="absolute inset-0 rounded-2xl bg-volt/10 blur-xl" />
        <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-volt/30 bg-surface text-volt shadow-[0_4px_0_0_#060708]">
          <Plus className="h-6 w-6" strokeWidth={2.4} />
        </span>
      </div>
      <h3 className="mt-5 text-xl font-bold tracking-tight">Your deck is silent.</h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
        Add your first command — pick a trigger like{" "}
        <span className="font-mono text-ink">!airhorn</span>, drop in an MP3 or paste a direct audio URL, and
        it&apos;s instantly playable from chat and this deck.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/dashboard/commands"
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-volt px-5 text-sm font-bold text-obsidian shadow-[0_12px_30px_-12px_rgba(255,176,0,0.7)] transition hover:bg-volt-soft"
        >
          <Plus className="h-4 w-4" strokeWidth={2.6} />
          Add your first command
        </Link>
        <Link
          href="/dashboard/overlay"
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-line-strong bg-raised px-5 text-sm font-semibold text-ink transition hover:border-muted/60"
        >
          Set up OBS overlay
        </Link>
      </div>
      <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
        Popular triggers: !airhorn · !scream · !bruh · !clutch
      </p>
    </div>
  );
}
