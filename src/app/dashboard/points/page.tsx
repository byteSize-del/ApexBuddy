"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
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
import { initialsOf } from "@/lib/avatar";
import {
  formatPoints,
  isMissingRpcError,
  parseViewerPointsStats,
  viewerSearchOrFilter,
} from "@/lib/points";
import { sanitizeSearch } from "@/lib/search";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { AdjustPointsResult, ViewerPoints, ViewerPointsStats } from "@/lib/types";
import { cn, formatClock } from "@/lib/utils";

const loadAdjustPointsModal = () => import("@/components/dashboard/AdjustPointsModal");
const AdjustPointsModal = dynamic(
  () => loadAdjustPointsModal().then((mod) => mod.AdjustPointsModal),
  { ssr: false },
);

function prefetchAdjustPointsModal(): void {
  void loadAdjustPointsModal().catch(() => {
    /* ignore preload error; click will retry */
  });
}

const PAGE_SIZE = 25;
const LEADERBOARD_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;
/** Coalesce bursts of pointsVersion bumps (chat earning/spending) into one refresh. */
const POINTS_REFRESH_DEBOUNCE_MS = 500;
const POINTS_PAGE_CACHE_LIMIT = 12;

interface PointsSummaryCacheEntry {
  stats: ViewerPointsStats | null;
  statsFallback: boolean;
  fallbackViewerCount: number | null;
  topViewers: ViewerPoints[];
}

// Stale-while-revalidate caches so switching back to Viewer Points renders instantaneously.
const pointsPageCache = new Map<string, PointsListData>();
const pointsSummaryCache = new Map<string, PointsSummaryCacheEntry>();

function pointsPageCacheKey(userId: string, page: number, sanitizedTerm: string): string {
  return `${userId}\u0000${page}\u0000${sanitizedTerm}`;
}

function writePointsPageCache(key: string, entry: PointsListData): void {
  pointsPageCache.delete(key);
  pointsPageCache.set(key, entry);
  if (pointsPageCache.size > POINTS_PAGE_CACHE_LIMIT) {
    const oldest = pointsPageCache.keys().next().value;
    if (oldest !== undefined) pointsPageCache.delete(oldest);
  }
}

interface PointsListData {
  rows: ViewerPoints[];
  /** Exact count for the query that produced `rows` (filtered when `query` is non-empty). */
  totalCount: number;
  page: number;
  query: string;
}

function pointsErrorMessage(err: unknown): string {
  const raw = err as { code?: string; message?: string } | null;
  const message = raw?.message ?? (err instanceof Error ? err.message : "");
  const code = raw?.code ?? "";
  if (code === "42P01" || code === "PGRST205" || /viewer_points|does not exist|schema cache/i.test(message)) {
    return "The viewer_points table wasn’t found. Run supabase/migrations/0002_points.sql in the Supabase SQL Editor, then refresh.";
  }
  return message || "Could not load viewer points. Check your connection and try again.";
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

  const initialPageData = userId ? pointsPageCache.get(pointsPageCacheKey(userId, 0, "")) : undefined;
  const initialSummary = userId ? pointsSummaryCache.get(userId) : undefined;
  const [data, setData] = useState<PointsListData>(
    () => initialPageData ?? { rows: [], totalCount: 0, page: 0, query: "" },
  );
  const [stats, setStats] = useState<ViewerPointsStats | null>(() => initialSummary?.stats ?? null);
  const [summaryLoaded, setSummaryLoaded] = useState(() => Boolean(initialSummary));
  const [statsFallback, setStatsFallback] = useState(() => initialSummary?.statsFallback ?? false);
  const [fallbackViewerCount, setFallbackViewerCount] = useState<number | null>(
    () => initialSummary?.fallbackViewerCount ?? null,
  );
  const [topViewers, setTopViewers] = useState<ViewerPoints[]>(() => initialSummary?.topViewers ?? []);
  const [loading, setLoading] = useState(() => Boolean(userId) && !initialPageData);
  const [hasLoaded, setHasLoaded] = useState(() => Boolean(initialPageData));
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  /* Search input updates instantly; appliedQuery (and page reset) follow after a short debounce. */
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [page, setPage] = useState(0);
  const [debouncedPointsVersion, setDebouncedPointsVersion] = useState(pointsVersion);

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustMounted, setAdjustMounted] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<ViewerPoints | null>(null);
  const [adjustMode, setAdjustMode] = useState<"add" | "deduct">("add");

  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<number | null>(null);
  const pageRequestSeq = useRef(0);
  const summaryRequestSeq = useRef(0);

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

  /* Paginated/filtered viewer list: runs on search, page change, refresh or points updates. */
  useEffect(() => {
    if (!userId) {
      setLoading(false);
      return;
    }
    const seq = ++pageRequestSeq.current;
    const controller = new AbortController();
    const { signal } = controller;
    const pageIndex = page;
    const sanitizedTerm = sanitizeSearch(appliedQuery);
    const cacheKey = pointsPageCacheKey(userId, pageIndex, sanitizedTerm);
    const cachedPage = pointsPageCache.get(cacheKey);
    const filter = viewerSearchOrFilter(sanitizedTerm);
    if (cachedPage) {
      setData(cachedPage);
      setHasLoaded(true);
    }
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

        const pageRes = await pageQuery.range(from, from + PAGE_SIZE - 1).abortSignal(signal);
        if (signal.aborted || seq !== pageRequestSeq.current) return;
        if (pageRes.error) throw pageRes.error;

        const pageRows = (pageRes.data ?? []) as ViewerPoints[];
        const totalCount = pageRes.count ?? pageRows.length;
        const nextData: PointsListData = { rows: pageRows, totalCount, page: pageIndex, query: appliedQuery.trim() };

        writePointsPageCache(cacheKey, nextData);
        setData(nextData);
        setHasLoaded(true);
        setLoading(false);
      } catch (err) {
        if (signal.aborted || seq !== pageRequestSeq.current) return;
        console.error("[ApexBuddy] viewer points load failed:", err);
        setError(pointsErrorMessage(err));
        setLoading(false);
      }
    })();

    return () => controller.abort();
  }, [userId, debouncedPointsVersion, reloadTick, appliedQuery, page]);

  /* Whole-table stats RPC + top-10 leaderboard: skipped during search and pagination. */
  useEffect(() => {
    if (!userId) return;
    const seq = ++summaryRequestSeq.current;
    const controller = new AbortController();
    const { signal } = controller;

    void (async () => {
      try {
        const supabase = getSupabaseBrowserClient();
        const [statsRes, boardRes] = await Promise.all([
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
        if (signal.aborted || seq !== summaryRequestSeq.current) return;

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
          if (signal.aborted || seq !== summaryRequestSeq.current) return;
        }

        let nextTopViewers = pointsSummaryCache.get(userId)?.topViewers ?? [];
        if (boardRes.error) {
          console.warn("[ApexBuddy] viewer leaderboard failed:", boardRes.error.message);
        } else {
          nextTopViewers = (boardRes.data ?? []) as ViewerPoints[];
          setTopViewers(nextTopViewers);
        }

        const nextFallbackViewerCount = fallback ? nextFallbackCount : null;
        pointsSummaryCache.set(userId, {
          stats: nextStats,
          statsFallback: fallback,
          fallbackViewerCount: nextFallbackViewerCount,
          topViewers: nextTopViewers,
        });
        setStats(nextStats);
        setStatsFallback(fallback);
        setFallbackViewerCount(nextFallbackViewerCount);
        setSummaryLoaded(true);
      } catch (err) {
        if (signal.aborted || seq !== summaryRequestSeq.current) return;
        console.warn("[ApexBuddy] viewer points summary load failed:", err);
        setSummaryLoaded(true);
      }
    })();

    return () => controller.abort();
  }, [userId, debouncedPointsVersion, reloadTick]);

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

  const statValues: ViewerPointsStats | null =
    initialLoading || !summaryLoaded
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
    : data.totalCount > 0 || topViewers.length > 0;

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
    setAdjustMounted(true);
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
            onPointerEnter={prefetchAdjustPointsModal}
            onFocus={prefetchAdjustPointsModal}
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
        <PointsLoader />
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
                  onPointerEnter={prefetchAdjustPointsModal}
                  onFocus={prefetchAdjustPointsModal}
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
                                  onPointerEnter={prefetchAdjustPointsModal}
                                  onFocus={prefetchAdjustPointsModal}
                                  title={`Add points to ${row.display_name}`}
                                  aria-label={`Add points to ${row.display_name}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line-strong bg-raised text-mint transition hover:border-mint/60 hover:bg-mint/10"
                                >
                                  <Plus className="h-3.5 w-3.5" strokeWidth={2.6} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openAdjust(row, "deduct")}
                                  onPointerEnter={prefetchAdjustPointsModal}
                                  onFocus={prefetchAdjustPointsModal}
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
      {adjustMounted && (
        <AdjustPointsModal
          open={adjustOpen}
          target={adjustTarget}
          initialMode={adjustMode}
          existing={knownViewers}
          onClose={() => setAdjustOpen(false)}
          onApply={handleApplyPoints}
        />
      )}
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

function PointsLoader() {
  return (
    <section
      className="panel flex min-h-[240px] items-center justify-center gap-2.5 px-6 py-12 text-xs text-muted"
      role="status"
    >
      <span
        className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-line-strong border-t-volt"
        aria-hidden="true"
      />
      <span className="font-mono text-[11px] uppercase tracking-[0.14em]">Loading viewer points…</span>
    </section>
  );
}
