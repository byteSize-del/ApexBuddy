/**
 * Ultra-lightweight loading boundary for /dashboard/* transitions.
 * Also enables Next.js App Router partial prefetching for dynamic segments.
 */
export default function DashboardLoading() {
  return (
    <div className="min-h-[320px]" role="status" aria-live="polite">
      <span className="sr-only">Loading page…</span>
      <div className="flex items-center gap-2.5 py-2 text-xs text-muted">
        <span
          className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-line-strong border-t-volt"
          aria-hidden="true"
        />
        <span className="font-mono text-[11px] uppercase tracking-[0.14em]">Loading…</span>
      </div>
    </div>
  );
}
