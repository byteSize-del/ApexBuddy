"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Gift,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardProvider";
import { Modal } from "@/components/ui/Modal";
import {
  POINTS_LIMITS,
  formatPoints,
  isMissingRpcError,
  parseViewerPointsStats,
  viewerKeyForName,
  viewerSearchOrFilter,
} from "@/lib/points";
import { sanitizeSearch } from "@/lib/search";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { AdjustPointsResult, ViewerPoints, ViewerPointsStats } from "@/lib/types";
import { cn, formatClock } from "@/lib/utils";

const PAGE_SIZE = 25;
const LEADERBOARD_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;
/** Coalesce bursts of pointsVersion bumps (chat earning/spending) into one refresh. */
const POINTS_REFRESH_DEBOUNCE_MS = 500;

interface PointsListData {
  rows: ViewerPoints[];
  /** Exact count for the query that produced `rows` (filtered when `query` is non-empty). */
  totalCount: number;
  page: number;
  query: string;
}

const INPUT_CLASS =
  "h-10 w-full rounded-xl border border-line bg-obsidian/70 px-3 text-sm text-ink placeholder:text-muted/70 transition focus:border-volt/60 focus:outline-none focus:ring-1 focus:ring-volt/30";

function pointsErrorMessage(err: unknown): string {
  const raw = err as { code?: string; message?: string } | null;
  const message = raw?.message ?? (err instanceof Error ? err.message : "");
  const code = raw?.code ?? "";
  if (code === "42P01" || code === "PGRST205" || /viewer_points|does not exist|schema cache/i.test(message)) {
    return "The viewer_points table wasn’t found. Run supabase/migrations/0002_points.sql in the Supabase SQL Editor, then refresh.";
  }
  return message || "Could not load viewer points. Check your connection and try again.";
}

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

function rankBadgeClass(index: number): string {
  if (index === 0) return "bg-volt text-obsidian shadow-[0_0_18px_-4px_rgba(255,176,0,0.8)]";
  if (index === 1) return "bg-[#d7dce3] text-obsidian";
  if (index === 2) return "bg-[#c98a4b] text-obsidian";
  return "bg-raised text-muted";
}

export default function PointsPage() {
  const { profile, pointsVersion, adjustViewerPoints } = useDashboard();
  const userId = profile?.id ?? null;

  const [data, setData] = useState<PointsListData>({ rows: [], totalCount: 0, page: 0, query: "" });
  const [stats, setStats] = useState<ViewerPointsStats | null>(null);
  const [statsFallback, setStatsFallback] = useState(false);
  const [fallbackViewerCount, setFallbackViewerCount] = useState<number | null>(null);
  const [topViewers, setTopViewers] = useState<ViewerPoints[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  /* Search input updates instantly; appliedQuery (and page reset) follow after a short debounce. */
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [page, setPage] = useState(0);
  const [debouncedPointsVersion, setDebouncedPointsVersion] = useState(pointsVersion);

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<ViewerPoints | null>(null);
  const [adjustMode, setAdjustMode] = useState<"add" | "deduct">("add");

  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<number | null>(null);
  const requestSeq = useRef(0);

  useEffect(() => {
    return () => {
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    };
  }, []);

  /* Debounce the search term; changing it always returns to the first page. */
  useEffect(() => {
    const next = query.trim();
    if (next === appliedQuery) return;
    const timer = window.setTimeout(() => {
      setAppliedQuery(next);
      setPage(0);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query, appliedQuery]);

  /* Coalesce bursts of pointsVersion bumps (chat earning/spending) into one refresh. */
  useEffect(() => {
    if (debouncedPointsVersion === pointsVersion) return;
    const timer = window.setTimeout(() => setDebouncedPointsVersion(pointsVersion), POINTS_REFRESH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [pointsVersion, debouncedPointsVersion]);

  /* Server-side page + whole-table stats RPC + top-10 leaderboard, fetched in parallel. */
  useEffect(() => {
    if (!userId) {
      setLoading(false);
      return;
    }
    const seq = ++requestSeq.current;
    const controller = new AbortController();
    const { signal } = controller;
    const pageIndex = page;
    const filter = viewerSearchOrFilter(sanitizeSearch(appliedQuery));
    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const supabase = getSupabaseBrowserClient();
        let pageQuery = supabase
          .from("viewer_points")
          .select("*", { count: "exact" })
          .order("points", { ascending: false })
          .order("display_name", { ascending: true });
        if (filter) pageQuery = pageQuery.or(filter);
        const from = pageIndex * PAGE_SIZE;

        const [pageRes, statsRes, boardRes] = await Promise.all([
          pageQuery.range(from, from + PAGE_SIZE - 1).abortSignal(signal),
          supabase.rpc("viewer_points_stats").abortSignal(signal),
          supabase
            .from("viewer_points")
            .select("*")
            .gt("points", 0)
            .order("points", { ascending: false })
            .order("display_name", { ascending: true })
            .limit(LEADERBOARD_SIZE)
            .abortSignal(signal),
        ]);
        if (signal.aborted || seq !== requestSeq.current) return;
        if (pageRes.error) throw pageRes.error;

        const pageRows = (pageRes.data ?? []) as ViewerPoints[];
        const totalCount = pageRes.count ?? pageRows.length;

        // Whole-table totals come from viewer_points_stats() (migration 0004). If the
        // RPC isn't deployed yet, degrade to page totals + an exact viewer count.
        let nextStats: ViewerPointsStats | null = null;
        if (statsRes.error) {
          if (!isMissingRpcError(statsRes.error)) {
            console.warn("[ApexBuddy] viewer_points_stats failed:", statsRes.error.message);
          }
        } else {
          nextStats = parseViewerPointsStats(statsRes.data);
        }
        const fallback = nextStats === null;

        let nextFallbackCount: number | null = null;
        if (fallback) {
          try {
            const countRes = await supabase
              .from("viewer_points")
              .select("viewer_key", { count: "exact", head: true })
              .abortSignal(signal);
            if (countRes.error) {
              console.warn("[ApexBuddy] viewer count fallback failed:", countRes.error.message);
            } else {
              nextFallbackCount = countRes.count ?? null;
            }
          } catch (countErr) {
            if (signal.aborted) return;
            console.warn("[ApexBuddy] viewer count fallback failed:", countErr);
          }
          if (signal.aborted || seq !== requestSeq.current) return;
        }

        if (boardRes.error) {
          console.warn("[ApexBuddy] viewer leaderboard failed:", boardRes.error.message);
        } else {
          setTopViewers((boardRes.data ?? []) as ViewerPoints[]);
        }

        setData({ rows: pageRows, totalCount, page: pageIndex, query: appliedQuery.trim() });
        setStats(nextStats);
        setStatsFallback(fallback);
        setFallbackViewerCount(fallback ? nextFallbackCount : null);
        setHasLoaded(true);
        setLoading(false);
      } catch (err) {
        if (signal.aborted || seq !== requestSeq.current) return;
        console.error("[ApexBuddy] viewer points load failed:", err);
        setError(pointsErrorMessage(err));
        setLoading(false);
      }
    })();

    return () => controller.abort();
  }, [userId, debouncedPointsVersion, reloadTick, appliedQuery, page]);

  const rows = data.rows;
  const displayedQuery = data.query;
  const searching = displayedQuery.length > 0;
  const searchPending = query.trim() !== appliedQuery;
  const hasRows = rows.length > 0;
  const initialLoading = loading && !hasLoaded;

  const pageTotals = useMemo(() => {
    return rows.reduce(
      (acc, row) => {
        acc.balance += Number(row.points) || 0;
        acc.earned += Number(row.total_earned) || 0;
        acc.spent += Number(row.total_spent) || 0;
        return acc;
      },
      { balance: 0, earned: 0, spent: 0 },
    );
  }, [rows]);

  const statValues: ViewerPointsStats | null = initialLoading
    ? null
    : stats ?? {
        viewer_count: fallbackViewerCount ?? data.totalCount,
        with_points_count: 0,
        total_points: pageTotals.balance,
        total_earned: pageTotals.earned,
        total_spent: pageTotals.spent,
      };

  const hasAnyViewers = statValues
    ? statValues.viewer_count > 0 || data.totalCount > 0 || topViewers.length > 0
    : false;

  const topPoints = topViewers[0]?.points ?? 1;
  const totalPages = Math.max(1, Math.ceil(data.totalCount / PAGE_SIZE));
  const firstIndex = hasRows ? data.page * PAGE_SIZE + 1 : 0;
  const lastIndex = data.page * PAGE_SIZE + rows.length;
  const canPrev = data.page > 0 && !loading;
  const canNext = data.page + 1 < totalPages && !loading;

  /* If rows disappear (search resolved / balances changed), pull an out-of-range page back. */
  useEffect(() => {
    if (!hasLoaded || loading) return;
    const maxPage = Math.max(0, Math.ceil(data.totalCount / PAGE_SIZE) - 1);
    if (page > maxPage) setPage(maxPage);
  }, [hasLoaded, loading, data.totalCount, page]);

  /* Rows for the Adjust modal's "matches existing viewer" hint (current page + top list). */
  const knownViewers = useMemo(() => {
    const byKey = new Map<string, ViewerPoints>();
    for (const row of rows) byKey.set(row.viewer_key, row);
    for (const row of topViewers) if (!byKey.has(row.viewer_key)) byKey.set(row.viewer_key, row);
    return Array.from(byKey.values());
  }, [rows, topViewers]);

  function clearSearch() {
    setQuery("");
    setAppliedQuery("");
    setPage(0);
  }

  function showNotice(message: string) {
    setNotice(message);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 6500);
  }

  function openAdjust(target: ViewerPoints | null, mode: "add" | "deduct") {
    setAdjustTarget(target);
    setAdjustMode(mode);
    setAdjustOpen(true);
  }

  async function handleApplyPoints(input: {
    viewerKey: string;
    displayName: string;
    delta: number;
  }): Promise<AdjustPointsResult> {
    const result = await adjustViewerPoints(input);
    const name = result.display_name || input.displayName || "Viewer";
    const applied = Number(result.applied) || 0;
    const adding = (Number(result.delta) || input.delta) > 0;
    if (applied === 0) {
      showNotice(`No change for ${name} — balance stays at ${formatPoints(result.points)} pts.`);
    } else {
      showNotice(
        `${adding ? "Added" : "Removed"} ${formatPoints(Math.abs(applied))} pts ${adding ? "to" : "from"} ${name} — new balance ${formatPoints(result.points)} pts.`,
      );
    }
    return result;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label-caps text-volt">Viewer Points</p>
          <h1 className="mt-2 text-2xl font-bold tracking-[-0.02em] sm:text-[28px]">Loyalty &amp; leaderboard</h1>
          <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-muted">
            Chat regulars earn loyalty points automatically, and paid pads spend them when a sound plays.
            Give your viewers a starting balance, tune earn rules in{" "}
            <span className="font-mono text-ink/80">Settings</span>, and grant or deduct points by hand here.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setReloadTick((tick) => tick + 1)}
            disabled={loading || !userId}
            title="Refresh viewer balances"
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-volt/60 hover:text-volt active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => openAdjust(null, "add")}
            disabled={!userId}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-volt px-5 text-sm font-bold text-obsidian shadow-[0_12px_30px_-12px_rgba(255,176,0,0.8)] transition hover:bg-volt-soft active:translate-y-px disabled:opacity-50"
          >
            <Coins className="h-4 w-4" />
            Adjust points
          </button>
        </div>
      </div>

      {/* Stats (whole-table totals via viewer_points_stats RPC) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          icon={Users}
          label="Viewers tracked"
          value={statValues ? formatPoints(statValues.viewer_count) : "—"}
          tone="text-ink"
        />
        <StatTile
          icon={Coins}
          label="Points in circulation"
          value={statValues ? formatPoints(statValues.total_points) : "—"}
          tone="text-volt"
        />
        <StatTile
          icon={TrendingUp}
          label="Total earned"
          value={statValues ? formatPoints(statValues.total_earned) : "—"}
          tone="text-mint"
        />
        <StatTile
          icon={TrendingDown}
          label="Total spent"
          value={statValues ? formatPoints(statValues.total_spent) : "—"}
          tone="text-ink/80"
        />
      </div>

      {statsFallback && !initialLoading && (
        <p className="text-[11px] leading-relaxed text-muted">
          Totals cover this page only — run{" "}
          <code className="font-mono text-ink/80">supabase/migrations/0004_production_hardening.sql</code> in the
          Supabase SQL Editor to enable whole-table stats.
        </p>
      )}

      {/* Manual adjustment notice */}
      {notice && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-xl border border-mint/35 bg-mint/[0.06] px-4 py-3 text-[13px] leading-relaxed text-ink"
        >
          <span className="flex items-start gap-2">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-mint" strokeWidth={2.8} />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="shrink-0 text-muted transition hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Non-blocking refresh error while rows are still on screen */}
      {error && hasRows && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-crimson/35 bg-crimson/[0.06] px-4 py-3 text-[13px] text-crimson">
          <span className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words">{error}</span>
          </span>
          <button
            type="button"
            onClick={() => setReloadTick((tick) => tick + 1)}
            className="shrink-0 font-semibold underline underline-offset-4"
          >
            Retry
          </button>
        </div>
      )}

      {initialLoading ? (
        <PointsSkeleton />
      ) : error && !hasRows ? (
        <section className="panel px-6 py-16 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-crimson/30 bg-crimson/10 text-crimson">
            <Coins className="h-6 w-6" />
          </span>
          <h2 className="mt-4 text-lg font-bold tracking-tight">Couldn’t load viewer points</h2>
          <p className="mx-auto mt-2 max-w-lg break-words text-sm leading-relaxed text-muted">{error}</p>
          <button
            type="button"
            onClick={() => setReloadTick((tick) => tick + 1)}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-volt px-4 text-sm font-bold text-obsidian transition hover:bg-volt-soft"
          >
            <RefreshCw className="h-4 w-3.5" />
            Try again
          </button>
        </section>
      ) : (
        <>
          {/* Leaderboard (independent of the current page/search) */}
          {hasAnyViewers && (
            <section className="panel overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-volt/25 bg-volt/10 text-volt">
                    <Trophy className="h-[18px] w-[18px]" />
                  </span>
                  <div>
                    <h2 className="text-base font-semibold tracking-tight">Top viewers</h2>
                    <p className="text-[12px] text-muted">
                      Ranked by current balance. The same top list can appear on your OBS overlay.
                    </p>
                  </div>
                </div>
                <span className="rounded-full border border-line bg-obsidian/60 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                  Top {Math.min(LEADERBOARD_SIZE, topViewers.length || LEADERBOARD_SIZE)}
                </span>
              </div>

              {topViewers.length === 0 ? (
                <div className="px-6 py-10 text-center">
                  <p className="text-sm font-semibold text-ink">Nobody on the board yet</p>
                  <p className="mx-auto mt-1 max-w-md text-[12px] leading-relaxed text-muted">
                    As soon as viewers earn or receive points they’ll climb this leaderboard.
                  </p>
                </div>
              ) : (
                <ol className="divide-y divide-line/60">
                  {topViewers.map((row, index) => {
                    const pct = Math.max(4, Math.round((row.points / topPoints) * 100));
                    return (
                      <li key={row.viewer_key} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                        <span
                          className={cn(
                            "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-[12px] font-bold",
                            rankBadgeClass(index),
                          )}
                        >
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-3">
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate text-sm font-semibold text-ink">{row.display_name}</span>
                              {index === 0 && (
                                <span className="hidden shrink-0 rounded-full border border-volt/35 bg-volt/10 px-1.5 py-px font-mono text-[8px] font-semibold uppercase tracking-[0.14em] text-volt sm:inline">
                                  #1
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 font-mono text-sm font-bold text-volt">
                              {formatPoints(row.points)}{" "}
                              <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-muted">pts</span>
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-obsidian/80">
                            <div
                              className={cn(
                                "h-full rounded-full",
                                index === 0
                                  ? "bg-volt"
                                  : index === 1
                                    ? "bg-[#d7dce3]"
                                    : index === 2
                                      ? "bg-[#c98a4b]"
                                      : "bg-line-strong",
                              )}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          )}

          {/* Viewer balances */}
          <section className="panel overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div>
                <h2 className="text-base font-semibold tracking-tight">Viewer balances</h2>
                <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
                  Grant or deduct points manually — changes save instantly and refresh the overlay
                  leaderboard.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search viewers…"
                  aria-label="Search viewers"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={60}
                  className="h-9 w-full rounded-xl border border-line bg-obsidian/60 pl-9 pr-8 text-[13px] text-ink placeholder:text-muted/80 focus:border-volt/60 focus:outline-none"
                />
                {searchPending ? (
                  <Loader2
                    className="absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-muted"
                    aria-hidden="true"
                  />
                ) : query ? (
                  <button
                    type="button"
                    onClick={clearSearch}
                    aria-label="Clear viewer search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted transition hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            </div>

            {!hasAnyViewers ? (
              <div className="px-6 py-16 text-center">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-volt/25 bg-volt/10 text-volt shadow-[0_4px_0_0_#060708]">
                  <Coins className="h-6 w-6" />
                </span>
                <h2 className="mt-5 text-lg font-bold tracking-tight">No viewers tracked yet</h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
                  Keep your chat listener running while you’re live. Every chat message registers the
                  viewer, pays your starting balance and starts earning points. You can also grant points
                  to someone right now.
                </p>
                <button
                  type="button"
                  onClick={() => openAdjust(null, "add")}
                  className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-volt px-5 text-sm font-bold text-obsidian transition hover:bg-volt-soft"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.6} />
                  Grant points manually
                </button>
              </div>
            ) : !hasRows ? (
              loading ? (
                <div className="flex items-center justify-center gap-2 px-6 py-16 text-sm text-muted">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading viewers…
                </div>
              ) : (
                <div className="px-6 py-14 text-center">
                  <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-raised text-muted">
                    <Search className="h-5 w-5" />
                  </span>
                  <p className="mt-4 text-sm font-semibold text-ink">
                    {searching ? `No viewers match “${displayedQuery}”` : "No viewers on this page"}
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    {searching
                      ? "Try a different name, or clear the search."
                      : "Head back to the first page to see your viewers."}
                  </p>
                  {searching ? (
                    <button
                      type="button"
                      onClick={clearSearch}
                      className="mt-4 inline-flex h-9 items-center rounded-xl border border-line-strong bg-raised px-4 text-xs font-semibold text-ink transition hover:border-volt/60 hover:text-volt"
                    >
                      Clear search
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPage(0)}
                      className="mt-4 inline-flex h-9 items-center rounded-xl border border-line-strong bg-raised px-4 text-xs font-semibold text-ink transition hover:border-volt/60 hover:text-volt"
                    >
                      Back to first page
                    </button>
                  )}
                </div>
              )
            ) : (
              <div aria-busy={loading} className={cn("transition-opacity duration-150", loading && "opacity-60")}>
                {/* Desktop table */}
                <div className="hidden md:block">
                  <table className="w-full table-fixed text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-line bg-obsidian/40">
                        <th scope="col" className="w-[52px] px-4 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                          #
                        </th>
                        <th scope="col" className="px-4 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                          Viewer
                        </th>
                        <th scope="col" className="w-[110px] px-4 py-2.5 text-right font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                          Balance
                        </th>
                        <th scope="col" className="hidden w-[110px] px-4 py-2.5 text-right font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted xl:table-cell">
                          Earned
                        </th>
                        <th scope="col" className="hidden w-[110px] px-4 py-2.5 text-right font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted xl:table-cell">
                          Spent
                        </th>
                        <th scope="col" className="hidden w-[170px] px-4 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted lg:table-cell">
                          Last active
                        </th>
                        <th scope="col" className="w-[108px] px-4 py-2.5 text-right font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-muted">
                          Adjust
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, index) => {
                        const isYt = row.viewer_key.startsWith("yt:");
                        return (
                          <tr key={row.viewer_key} className="border-b border-line/60 transition last:border-0 hover:bg-raised/40">
                            <td
                              className="px-4 py-3 font-mono text-[12px] text-muted"
                              title={searching ? "Clear the search to see overall rank" : undefined}
                            >
                              {searching ? "—" : data.page * PAGE_SIZE + index + 1}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line-strong bg-raised text-[10px] font-bold text-volt">
                                  {initialsOf(row.display_name)}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-[13px] font-semibold text-ink" title={row.display_name}>
                                    {row.display_name}
                                  </p>
                                  <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-muted">
                                    <span
                                      className={cn(
                                        "shrink-0 rounded border px-1 py-px text-[8px] font-semibold uppercase tracking-[0.12em]",
                                        isYt
                                          ? "border-volt/25 bg-volt/10 text-volt"
                                          : "border-line-strong bg-raised text-muted",
                                      )}
                                    >
                                      {isYt ? "YouTube" : "Name"}
                                    </span>
                                    <span className="truncate" title={`First seen ${formatClock(row.first_seen_at)}`}>
                                      first seen {formatClock(row.first_seen_at)}
                                    </span>
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-[14px] font-bold text-volt">
                              {formatPoints(row.points)}
                            </td>
                            <td className="hidden px-4 py-3 text-right font-mono text-[12px] text-mint xl:table-cell">
                              {formatPoints(row.total_earned)}
                            </td>
                            <td className="hidden px-4 py-3 text-right font-mono text-[12px] text-ink/70 xl:table-cell">
                              {formatPoints(row.total_spent)}
                            </td>
                            <td className="hidden px-4 py-3 lg:table-cell">
                              <span
                                className="block truncate font-mono text-[11px] text-muted"
                                title={new Date(row.last_seen_at).toLocaleString()}
                              >
                                {formatClock(row.last_seen_at)}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openAdjust(row, "add")}
                                  title={`Add points to ${row.display_name}`}
                                  aria-label={`Add points to ${row.display_name}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line-strong bg-raised text-mint transition hover:border-mint/60 hover:bg-mint/10"
                                >
                                  <Plus className="h-3.5 w-3.5" strokeWidth={2.6} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openAdjust(row, "deduct")}
                                  title={`Deduct points from ${row.display_name}`}
                                  aria-label={`Deduct points from ${row.display_name}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line-strong bg-raised text-crimson transition hover:border-crimson/60 hover:bg-crimson/10"
                                >
                                  <Minus className="h-3.5 w-3.5" strokeWidth={2.6} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <ul className="divide-y divide-line/70 md:hidden">
                  {rows.map((row, index) => {
                    const isYt = row.viewer_key.startsWith("yt:");
                    return (
                      <li key={row.viewer_key} className="px-4 py-3.5">
                        <div className="flex items-start gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line-strong bg-raised text-[11px] font-bold text-volt">
                            {initialsOf(row.display_name)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-ink">{row.display_name}</p>
                            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 font-mono text-[10px] text-muted">
                              <span
                                className={cn(
                                  "rounded border px-1 py-px text-[8px] font-semibold uppercase tracking-[0.12em]",
                                  isYt
                                    ? "border-volt/25 bg-volt/10 text-volt"
                                    : "border-line-strong bg-raised text-muted",
                                )}
                              >
                                {isYt ? "YouTube" : "Name"}
                              </span>
                              {!searching && (
                                <>
                                  <span>#{data.page * PAGE_SIZE + index + 1}</span>
                                  <span>·</span>
                                </>
                              )}
                              <span>last active {formatClock(row.last_seen_at)}</span>
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="font-mono text-[15px] font-bold text-volt">{formatPoints(row.points)}</p>
                            <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted">pts</p>
                          </div>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between gap-3 pl-12">
                          <p className="truncate font-mono text-[10px] text-muted">
                            earned {formatPoints(row.total_earned)} · spent {formatPoints(row.total_spent)}
                          </p>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openAdjust(row, "add")}
                              aria-label={`Add points to ${row.display_name}`}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-line-strong bg-raised px-2.5 text-[11px] font-semibold text-mint transition hover:border-mint/60"
                            >
                              <Plus className="h-3 w-3" strokeWidth={2.6} /> Add
                            </button>
                            <button
                              type="button"
                              onClick={() => openAdjust(row, "deduct")}
                              aria-label={`Deduct points from ${row.display_name}`}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-line-strong bg-raised px-2.5 text-[11px] font-semibold text-crimson transition hover:border-crimson/60"
                            >
                              <Minus className="h-3 w-3" strokeWidth={2.6} /> Deduct
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {/* Footer / server-side pagination */}
                <div className="flex flex-col items-center gap-3 border-t border-line bg-obsidian/30 px-4 py-4">
                  <div className="flex w-full flex-col items-center justify-between gap-3 sm:flex-row">
                    <p className="text-center font-mono text-[10px] uppercase tracking-[0.14em] text-muted sm:text-left">
                      Showing {formatPoints(firstIndex)}–{formatPoints(lastIndex)} of{" "}
                      {formatPoints(data.totalCount)}{" "}
                      {searching ? `matching “${displayedQuery}”` : data.totalCount === 1 ? "viewer" : "viewers"}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPage(Math.max(0, data.page - 1))}
                        disabled={!canPrev}
                        aria-label="Previous page of viewers"
                        className="inline-flex h-9 items-center gap-1 rounded-xl border border-line-strong bg-raised px-3 text-xs font-semibold text-ink transition hover:border-volt/60 hover:text-volt active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line-strong disabled:hover:text-ink"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Prev
                      </button>
                      <span className="min-w-[92px] text-center font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
                        Page {formatPoints(data.page + 1)} / {formatPoints(totalPages)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPage(data.page + 1)}
                        disabled={!canNext}
                        aria-label="Next page of viewers"
                        className="inline-flex h-9 items-center gap-1 rounded-xl border border-line-strong bg-raised px-3 text-xs font-semibold text-ink transition hover:border-volt/60 hover:text-volt active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-line-strong disabled:hover:text-ink"
                      >
                        Next
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* How points work */}
          <div className="grid gap-3 sm:grid-cols-3">
            <InfoTile
              icon={Gift}
              title="Earn"
              text="Every chat message can earn points, rate-limited per viewer by your earn cooldown. New viewers get your starting balance the first time they’re seen."
              tone="text-mint"
            />
            <InfoTile
              icon={Coins}
              title="Spend"
              text="Give pads a point cost and viewer cooldown in Commands. Points are deducted only when the sound actually plays — any cooldown block and manual pad clicks from your deck are free."
              tone="text-volt"
            />
            <InfoTile
              icon={Trophy}
              title="Show off"
              text="Turn on the overlay leaderboard in Settings to show your top viewers in OBS. Balances and ranks refresh live as chat earns and spends."
              tone="text-ink"
            />
          </div>
        </>
      )}

      {/* Manual adjust modal */}
      <AdjustPointsModal
        open={adjustOpen}
        target={adjustTarget}
        initialMode={adjustMode}
        existing={knownViewers}
        onClose={() => setAdjustOpen(false)}
        onApply={handleApplyPoints}
      />
    </div>
  );
}

function StatTile({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: typeof Coins;
  label: string;
  value: string;
  tone: string;
}) {
  return (
    <div className="panel flex flex-col gap-1 px-4 py-3.5">
      <span className="label-caps flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </span>
      <span className={cn("font-mono text-2xl font-bold tracking-tight", tone)}>{value}</span>
    </div>
  );
}

function InfoTile({
  icon: Icon,
  title,
  text,
  tone,
}: {
  icon: typeof Coins;
  title: string;
  text: string;
  tone: string;
}) {
  return (
    <div className="panel flex items-start gap-3 p-4">
      <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-raised", tone)}>
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-ink">{title}</p>
        <p className="mt-1 text-[12px] leading-relaxed text-muted">{text}</p>
      </div>
    </div>
  );
}

function PointsSkeleton() {
  return (
    <div className="space-y-6" aria-hidden="true">
      <section className="panel overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <div className="h-4 w-32 animate-pulse rounded-full bg-raised" />
          <div className="mt-2 h-3 w-64 animate-pulse rounded-full bg-raised/70" />
        </div>
        <div className="divide-y divide-line/60">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="flex items-center gap-3 px-5 py-3.5">
              <div className="h-7 w-7 animate-pulse rounded-lg bg-raised" />
              <div className="flex-1">
                <div className="h-3.5 w-36 animate-pulse rounded-full bg-raised" />
                <div className="mt-2 h-1.5 w-full animate-pulse rounded-full bg-raised/60" />
              </div>
              <div className="h-4 w-16 animate-pulse rounded-full bg-raised/80" />
            </div>
          ))}
        </div>
      </section>
      <section className="panel overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <div className="h-4 w-36 animate-pulse rounded-full bg-raised" />
          <div className="mt-2 h-3 w-72 animate-pulse rounded-full bg-raised/70" />
        </div>
        <div className="divide-y divide-line/60">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="flex items-center gap-4 px-5 py-4">
              <div className="h-8 w-8 animate-pulse rounded-full bg-raised" />
              <div className="h-3.5 w-40 animate-pulse rounded-full bg-raised" />
              <div className="ml-auto h-4 w-16 animate-pulse rounded-full bg-raised/80" />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function AdjustPointsModal({
  open,
  target,
  initialMode,
  existing,
  onClose,
  onApply,
}: {
  open: boolean;
  target: ViewerPoints | null;
  initialMode: "add" | "deduct";
  existing: ViewerPoints[];
  onClose: () => void;
  onApply: (input: { viewerKey: string; displayName: string; delta: number }) => Promise<AdjustPointsResult>;
}) {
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
  const amountNumber = /^\d+$/.test(rawAmount) ? Number(rawAmount) : NaN;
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
