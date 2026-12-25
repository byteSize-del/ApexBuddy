"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Clock,
  Coins,
  Loader2,
  RefreshCw,
  ScrollText,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardProvider";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { sanitizeSearch } from "@/lib/search";
import type { TriggerLog, TriggerSource, TriggerStatus } from "@/lib/types";
import { cn, formatClock } from "@/lib/utils";

const PAGE_SIZE = 25;
const LOGS_CACHE_LIMIT = 12;

interface LogsCacheEntry {
  rows: TriggerLog[];
  total: number;
}

// Stale-while-revalidate cache so switching back to Activity Log renders instantaneously.
const logsCache = new Map<string, LogsCacheEntry>();

function logsCacheKey(userId: string, filters: LogFilters): string {
  return `${userId}\u0000${filters.status}\u0000${filters.source}\u0000${filters.search}`;
}

function writeLogsCache(key: string, entry: LogsCacheEntry): void {
  logsCache.delete(key);
  logsCache.set(key, entry);
  if (logsCache.size > LOGS_CACHE_LIMIT) {
    const oldest = logsCache.keys().next().value;
    if (oldest !== undefined) logsCache.delete(oldest);
  }
}

function clearUserLogsCache(userId: string): void {
  const prefix = `${userId}\u0000`;
  for (const key of Array.from(logsCache.keys())) {
    if (key.startsWith(prefix)) logsCache.delete(key);
  }
}

type StatusFilter = "all" | TriggerStatus;
type SourceFilter = "all" | TriggerSource;

interface LogFilters {
  search: string;
  status: StatusFilter;
  source: SourceFilter;
}

function errorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : "";
  if (/does not exist|schema cache|relation/i.test(message)) {
    return "The trigger_logs table wasn’t found. Run supabase/migrations/0001_init.sql, then refresh.";
  }
  return message || "Could not load the activity log. Check your connection and try again.";
}

export default function LogsPage() {
  const { profile, commands, logsVersion } = useDashboard();
  const userId = profile?.id ?? null;

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");

  const initialEntry = userId
    ? logsCache.get(logsCacheKey(userId, { search: "", status: "all", source: "all" }))
    : undefined;
  const [rows, setRows] = useState<TriggerLog[]>(() => initialEntry?.rows ?? []);
  const [total, setTotal] = useState(() => initialEntry?.total ?? 0);
  const [loading, setLoading] = useState(() => Boolean(userId) && !initialEntry);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [clearOpen, setClearOpen] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);

  const requestSeq = useRef(0);
  const loadMoreController = useRef<AbortController | null>(null);

  /* Debounce the search box so we don't query on every keystroke. */
  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQuery(query), 260);
    return () => window.clearTimeout(id);
  }, [query]);

  const searchPending = query !== debouncedQuery;

  const filters = useMemo<LogFilters>(
    () => ({
      search: sanitizeSearch(debouncedQuery),
      status: statusFilter,
      source: sourceFilter,
    }),
    [debouncedQuery, statusFilter, sourceFilter],
  );

  const hasActiveFilters = filters.search.length > 0 || filters.status !== "all" || filters.source !== "all";

  /* Label lookup so log rows can show the pad's friendly name alongside !trigger. */
  const labelByTrigger = useMemo(() => {
    const map = new Map<string, string>();
    for (const command of commands) map.set(command.trigger, command.label);
    return map;
  }, [commands]);

  const fetchPage = useCallback(
    async (offset: number, signal?: AbortSignal): Promise<{ rows: TriggerLog[]; total: number }> => {
      const supabase = getSupabaseBrowserClient();
      let request = supabase
        .from("trigger_logs")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);

      if (filters.search) {
        request = request.or(
          `command_trigger.ilike.%${filters.search}%,triggered_by.ilike.%${filters.search}%`,
        );
      }
      if (filters.status !== "all") request = request.eq("status", filters.status);
      if (filters.source !== "all") request = request.eq("source", filters.source);
      // Abort superseded searches / filter changes so stale pages never overwrite newer ones.
      if (signal) request = request.abortSignal(signal);

      const { data, error: fetchError, count } = await request;
      if (fetchError) throw fetchError;
      return { rows: (data ?? []) as TriggerLog[], total: count ?? 0 };
    },
    [filters],
  );

  /* Reset to page 1 whenever filters, live log count or manual refresh changes. */
  useEffect(() => {
    if (!userId) {
      setLoading(false);
      return;
    }
    const seq = ++requestSeq.current;
    const controller = new AbortController();
    const cacheKey = logsCacheKey(userId, filters);
    const cached = logsCache.get(cacheKey);
    loadMoreController.current?.abort();
    loadMoreController.current = null;
    if (cached) {
      setRows(cached.rows);
      setTotal(cached.total);
      setLoading(false);
      setRefreshing(true);
    } else {
      setLoading(true);
      setRefreshing(false);
    }
    setError(null);
    setLoadingMore(false);

    fetchPage(0, controller.signal)
      .then(({ rows: nextRows, total: nextTotal }) => {
        if (controller.signal.aborted || seq !== requestSeq.current) return;
        writeLogsCache(cacheKey, { rows: nextRows, total: nextTotal });
        setRows(nextRows);
        setTotal(nextTotal);
        setLoading(false);
        setRefreshing(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || seq !== requestSeq.current) return;
        console.error("[ApexBuddy] logs load failed:", err);
        if (!cached) {
          setRows([]);
          setTotal(0);
        }
        setError(errorMessage(err));
        setLoading(false);
        setRefreshing(false);
      });

    return () => controller.abort();
  }, [fetchPage, logsVersion, reloadTick, userId, filters]);

  async function loadMore() {
    if (loading || loadingMore || rows.length >= total) return;
    const seq = requestSeq.current;
    const controller = new AbortController();
    loadMoreController.current?.abort();
    loadMoreController.current = controller;
    setLoadingMore(true);
    setError(null);
    try {
      const { rows: nextRows, total: nextTotal } = await fetchPage(rows.length, controller.signal);
      if (controller.signal.aborted || seq !== requestSeq.current) return;
      setRows((prev) => {
        const seen = new Set(prev.map((row) => row.id));
        return [...prev, ...nextRows.filter((row) => !seen.has(row.id))];
      });
      setTotal(nextTotal);
    } catch (err) {
      if (controller.signal.aborted || seq !== requestSeq.current) return;
      setError(errorMessage(err));
    } finally {
      if (loadMoreController.current === controller) loadMoreController.current = null;
      if (!controller.signal.aborted && seq === requestSeq.current) setLoadingMore(false);
    }
  }

  function resetFilters() {
    setQuery("");
    setDebouncedQuery("");
    setStatusFilter("all");
    setSourceFilter("all");
  }

  async function handleClearAll() {
    if (!userId || clearBusy) return;
    setClearBusy(true);
    setClearError(null);
    try {
      const supabase = getSupabaseBrowserClient();
      const { error: deleteError } = await supabase.from("trigger_logs").delete().eq("user_id", userId);
      if (deleteError) throw deleteError;
      requestSeq.current += 1; // invalidate any in-flight page fetch
      loadMoreController.current?.abort();
      loadMoreController.current = null;
      clearUserLogsCache(userId);
      setRows([]);
      setTotal(0);
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
      setClearOpen(false);
    } catch (err) {
      console.error("[ApexBuddy] logs clear failed:", err);
      setClearError(errorMessage(err));
    } finally {
      setClearBusy(false);
    }
  }

  const showEmpty = !loading && !error && rows.length === 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-caps text-volt">Activity Log</p>
          <h1 className="mt-2 text-2xl font-bold tracking-[-0.02em] sm:text-[28px]">Trigger history</h1>
          <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
            Every chat command and pad press — played, blocked by cooldown or short on points — lands here.
            Search by <span className="font-mono text-ink/80">!trigger</span> or viewer name.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setClearError(null);
            setClearOpen(true);
          }}
          disabled={!userId || loading || (rows.length === 0 && total === 0 && !error)}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-crimson/60 hover:text-crimson active:translate-y-px disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Trash2 className="h-4 w-4" />
          Clear log
        </button>
      </div>

      {/* Filter + table panel */}
      <section className="panel overflow-hidden">
        {/* Filter bar */}
        <div className="space-y-3 border-b border-line px-4 py-4 sm:px-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search trigger or viewer…"
                aria-label="Search trigger log"
                autoComplete="off"
                spellCheck={false}
                maxLength={60}
                className="h-10 w-full rounded-xl border border-line bg-obsidian/60 pl-9 pr-9 text-[13px] text-ink placeholder:text-muted/80 focus:border-volt/60 focus:outline-none"
              />
              {searchPending ? (
                <Loader2
                  className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted"
                  aria-hidden="true"
                />
              ) : query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted transition hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
              <ChipGroup
                label="Result"
                value={statusFilter}
                onChange={(value) => setStatusFilter(value as StatusFilter)}
                options={[
                  { value: "all", label: "All" },
                  { value: "played", label: "Played" },
                  { value: "cooldown", label: "Cooldown" },
                  { value: "insufficient_points", label: "No pts" },
                ]}
              />
              <ChipGroup
                label="Source"
                value={sourceFilter}
                onChange={(value) => setSourceFilter(value as SourceFilter)}
                options={[
                  { value: "all", label: "All" },
                  { value: "youtube_chat", label: "Live chat" },
                  { value: "dashboard", label: "Deck" },
                ]}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
              {loading ? (
                "Loading…"
              ) : (
                <>
                  Showing <span className="text-ink">{rows.length}</span> of{" "}
                  <span className="text-ink">{total.toLocaleString()}</span>{" "}
                  {hasActiveFilters ? "matching entries" : "entries"}
                </>
              )}
            </p>
            <div className="flex items-center gap-3">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-[11px] font-semibold text-volt underline-offset-4 transition hover:underline"
                >
                  Reset filters
                </button>
              )}
              <button
                type="button"
                onClick={() => setReloadTick((tick) => tick + 1)}
                disabled={loading}
                title="Refresh log"
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-obsidian/60 px-2.5 py-1 text-[11px] font-semibold text-muted transition hover:border-line-strong hover:text-ink disabled:opacity-50"
              >
                <RefreshCw className={cn("h-3 w-3", (loading || refreshing) && "animate-spin")} />
                Refresh
              </button>
            </div>
          </div>
        </div>

        {/* Non-blocking error (rows already on screen) */}
        {error && rows.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-b border-crimson/25 bg-crimson/[0.06] px-4 py-2.5 text-[12px] text-crimson sm:px-5">
            <span className="break-words">{error}</span>
            <button
              type="button"
              onClick={() => setReloadTick((tick) => tick + 1)}
              className="shrink-0 font-semibold underline underline-offset-4"
            >
              Retry
            </button>
          </div>
        )}

        {/* Body */}
        {loading ? (
          <LogsLoader />
        ) : error && rows.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-crimson/30 bg-crimson/10 text-crimson">
              <ScrollText className="h-6 w-6" />
            </span>
            <h2 className="mt-4 text-lg font-bold tracking-tight">Couldn’t load the log</h2>
            <p className="mx-auto mt-2 max-w-md break-words text-sm leading-relaxed text-muted">{error}</p>
            <button
              type="button"
              onClick={() => setReloadTick((tick) => tick + 1)}
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-volt px-4 text-sm font-bold text-obsidian transition hover:bg-volt-soft"
            >
              <RefreshCw className="h-4 w-4" />
              Try again
            </button>
          </div>
        ) : showEmpty ? (
          hasActiveFilters ? (
            <div className="px-6 py-16 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-raised text-muted">
                <Search className="h-6 w-6" />
              </span>
              <h2 className="mt-4 text-lg font-bold tracking-tight">No entries match those filters</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
                Try a different trigger, viewer name, result or source.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-5 inline-flex h-10 items-center rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-volt/60 hover:text-volt"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="px-6 py-16 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-volt/25 bg-volt/10 text-volt shadow-[0_4px_0_0_#060708]">
                <ScrollText className="h-6 w-6" />
              </span>
              <h2 className="mt-5 text-lg font-bold tracking-tight">No triggers yet</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
                Fire a pad on the Live Deck or type{" "}
                <span className="font-mono text-ink">!trigger</span> in your live chat and it&apos;ll show
                up here with who triggered it and whether it played.
              </p>
            </div>
          )
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block">
              <table className="w-full table-fixed text-left text-[13px]">
                <thead>
                  <tr className="border-b border-line bg-obsidian/40">
                    <th scope="col" className="w-[30%] px-5 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                      Trigger
                    </th>
                    <th scope="col" className="w-[24%] px-4 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                      Viewer
                    </th>
                    <th scope="col" className="w-[13%] px-4 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                      Source
                    </th>
                    <th scope="col" className="w-[14%] px-4 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                      Result
                    </th>
                    <th scope="col" className="w-[19%] px-5 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                      When
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const label = labelByTrigger.get(row.command_trigger);
                    return (
                      <tr key={row.id} className="border-b border-line/60 transition last:border-0 hover:bg-raised/40">
                        <td className="px-5 py-3">
                          <span className="block truncate font-mono text-[13px] font-bold text-volt">
                            {row.command_trigger}
                          </span>
                          {label && label !== row.command_trigger && (
                            <span className="mt-0.5 block truncate text-[11px] text-muted">{label}</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="block truncate text-ink/90" title={row.triggered_by}>
                            {row.triggered_by}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <SourcePill source={row.source} />
                        </td>
                        <td className="px-4 py-3">
                          <StatusPill status={row.status} />
                        </td>
                        <td className="px-5 py-3">
                          <span className="block truncate font-mono text-[11px] text-muted" title={new Date(row.created_at).toLocaleString()}>
                            {formatClock(row.created_at)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="divide-y divide-line/70 md:hidden">
              {rows.map((row) => {
                const label = labelByTrigger.get(row.command_trigger);
                return (
                  <li key={row.id} className="px-4 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[14px] font-bold text-volt">{row.command_trigger}</p>
                        {label && label !== row.command_trigger && (
                          <p className="mt-0.5 truncate text-[12px] text-muted">{label}</p>
                        )}
                      </div>
                      <StatusPill status={row.status} />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[11px] text-muted">
                      <span className="inline-flex min-w-0 max-w-[55%] items-center gap-1">
                        <span className="truncate text-ink/85">{row.triggered_by}</span>
                      </span>
                      <span className="text-line-strong">·</span>
                      <SourcePill source={row.source} />
                      <span className="ml-auto font-mono text-[10px]">{formatClock(row.created_at)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Load more footer */}
            <div className="flex flex-col items-center gap-2 border-t border-line bg-obsidian/30 px-4 py-4">
              {rows.length < total ? (
                <>
                  <button
                    type="button"
                    onClick={() => void loadMore()}
                    disabled={loadingMore}
                    className="inline-flex h-10 min-w-[168px] items-center justify-center gap-2 rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-volt/60 hover:text-volt active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loadingMore ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ScrollText className="h-4 w-4" />
                    )}
                    {loadingMore ? "Loading…" : "Load more"}
                  </button>
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                    {(total - rows.length).toLocaleString()} more {total - rows.length === 1 ? "entry" : "entries"} in the log
                  </p>
                </>
              ) : (
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
                  End of log · {total.toLocaleString()} {total === 1 ? "entry" : "entries"}
                </p>
              )}
            </div>
          </>
        )}
      </section>

      <p className="text-[11px] leading-relaxed text-muted">
        Logs are stored in your own Supabase project and protected by row-level security — only your signed-in
        account can read or delete them. New entries appear automatically as triggers happen.
      </p>

      <ConfirmDialog
        open={clearOpen}
        title="Clear the entire activity log?"
        message="This permanently deletes every trigger log entry on your account — played, cooldown and needs-points rows alike. Your commands, sounds, play counts, viewer balances and overlay settings are not affected. This can’t be undone."
        confirmLabel="Delete all logs"
        busy={clearBusy}
        onConfirm={() => void handleClearAll()}
        onClose={() => {
          if (!clearBusy) setClearOpen(false);
        }}
      >
        {clearError && (
          <p className="mt-3 rounded-xl border border-crimson/40 bg-crimson/10 px-3 py-2 text-xs leading-relaxed text-crimson">
            {clearError}
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}

function ChipGroup({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="label-caps">{label}</span>
      <div className="inline-flex rounded-lg border border-line bg-obsidian/60 p-0.5" role="group" aria-label={`Filter by ${label}`}>
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onChange(option.value)}
              aria-pressed={active}
              className={cn(
                "inline-flex h-7 items-center rounded-md px-2.5 text-[11px] font-semibold transition",
                active ? "bg-raised text-volt shadow-[0_1px_0_rgba(0,0,0,0.5)]" : "text-muted hover:text-ink",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SourcePill({ source }: { source: TriggerSource }) {
  const isChat = source === "youtube_chat";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.12em]",
        isChat ? "border-volt/30 bg-volt/10 text-volt" : "border-line-strong bg-raised text-muted",
      )}
    >
      {isChat ? "Live chat" : "Deck"}
    </span>
  );
}

function StatusPill({ status }: { status: TriggerStatus }) {
  if (status === "played") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-mint/35 bg-mint/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-mint">
        <Check className="h-3 w-3" strokeWidth={3} />
        Played
      </span>
    );
  }
  if (status === "insufficient_points") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-volt/35 bg-volt/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-volt">
        <Coins className="h-3 w-3" strokeWidth={2.4} />
        Needs points
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-crimson/35 bg-crimson/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-crimson">
      <Clock className="h-3 w-3" strokeWidth={2.6} />
      Cooldown
    </span>
  );
}

function LogsLoader() {
  return (
    <div className="flex min-h-[220px] items-center justify-center gap-2.5 px-5 py-12 text-xs text-muted" role="status">
      <span
        className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-line-strong border-t-volt"
        aria-hidden="true"
      />
      <span className="font-mono text-[11px] uppercase tracking-[0.14em]">Loading activity log…</span>
    </div>
  );
}
