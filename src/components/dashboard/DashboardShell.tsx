"use client";

import { useState, type ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { StorageNotice } from "@/components/legal/StorageNotice";
import { SIDEBAR_HIDDEN_COOKIE } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { MobileNav } from "./MobileNav";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { useDashboard } from "./DashboardProvider";

const SIDEBAR_COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 365;

function persistSidebarHidden(hidden: boolean): void {
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${SIDEBAR_HIDDEN_COOKIE}=${hidden ? "1" : "0"}; Path=/; Max-Age=${SIDEBAR_COOKIE_MAX_AGE_SEC}; SameSite=Lax${secure}`;
  } catch {
    /* cookies blocked — the preference lasts for this tab only */
  }
}

export function DashboardShell({
  children,
  initialSidebarHidden = false,
}: {
  children: ReactNode;
  initialSidebarHidden?: boolean;
}) {
  const { ready, fatalError, signOut } = useDashboard();
  const [sidebarHidden, setSidebarHidden] = useState(initialSidebarHidden);

  function toggleSidebar() {
    const next = !sidebarHidden;
    setSidebarHidden(next);
    persistSidebarHidden(next);
  }

  if (ready && fatalError) {
    return (
      <div className="studio-bg flex min-h-screen items-center justify-center px-5 py-10">
        <div className="panel w-full max-w-md p-6 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-crimson/30 bg-crimson/10 text-crimson">
            <AlertTriangle className="h-6 w-6" />
          </span>
          <h1 className="mt-4 text-xl font-bold tracking-tight">The deck didn’t boot.</h1>
          <p className="mt-2 break-words text-sm leading-relaxed text-muted">{fatalError}</p>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-volt px-4 text-sm font-bold text-obsidian transition hover:bg-volt-soft"
            >
              <RefreshCw className="h-4 w-4" />
              Try again
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex h-10 items-center justify-center rounded-xl border border-line-strong bg-raised px-4 text-sm font-semibold text-ink transition hover:border-muted/60"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // The chrome (sidebar, top bar, mobile nav) renders from the very first paint;
  // only the main region swaps from a page-shaped skeleton to real content once
  // the boot request finishes. That keeps layout stable (no full-screen splash
  // being replaced by a differently shaped shell, which caused large CLS).
  return (
    <div className="studio-bg-subtle min-h-screen bg-obsidian text-ink">
      <Sidebar hidden={sidebarHidden} />
      <div
        className={cn(
          "flex min-h-screen min-w-0 flex-col",
          sidebarHidden ? "lg:pl-0" : "lg:pl-[252px]",
        )}
      >
        <TopBar sidebarHidden={sidebarHidden} onToggleSidebar={toggleSidebar} />
        <main className="mx-auto w-full min-w-0 max-w-[1280px] flex-1 px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-14">
          {ready ? children : <DashboardBootSkeleton />}
        </main>
      </div>
      <MobileNav />
      <StorageNotice />
    </div>
  );
}

/** Lightweight boot indicator shown inside the real shell while the studio syncs. */
function DashboardBootSkeleton() {
  return (
    <div className="flex min-h-[380px] items-center justify-center" role="status" aria-live="polite">
      <span className="sr-only">Powering up your deck — syncing profile, commands and overlay key.</span>
      <div className="flex items-center gap-2.5 text-muted" aria-hidden="true">
        <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-line-strong border-t-volt" />
        <span className="font-mono text-[11px] uppercase tracking-[0.16em]">Loading studio…</span>
      </div>
    </div>
  );
}
