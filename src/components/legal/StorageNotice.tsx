"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Cookie } from "lucide-react";
import { STORAGE_NOTICE_KEY } from "@/lib/legal";

/**
 * Small, non-blocking first-visit notice about cookies & browser storage.
 * ApexBuddy only uses essential storage (sign-in + preferences), so this informs
 * rather than gates anything. Never mount this on /overlay (it must stay invisible).
 */
export function StorageNotice() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(STORAGE_NOTICE_KEY);
    } catch {
      // Storage blocked — without a way to remember "Got it", stay quiet.
      return;
    }
    if (stored === "1") return;
    const timer = window.setTimeout(() => setVisible(true), 600);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible) return null;

  function dismiss() {
    try {
      window.localStorage.setItem(STORAGE_NOTICE_KEY, "1");
    } catch {
      /* ignore */
    }
    setVisible(false);
  }

  return (
    <div
      role="region"
      aria-label="Cookie and storage notice"
      className="animate-fade-up fixed bottom-20 right-3 z-[70] w-[min(364px,calc(100vw-1.5rem))] rounded-2xl border border-line-strong bg-[#101216]/95 p-4 shadow-[0_24px_60px_-18px_rgba(0,0,0,0.95),0_0_40px_-18px_rgba(255,176,0,0.45)] backdrop-blur-md lg:bottom-5 lg:right-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-volt/30 bg-volt/10 text-volt">
          <Cookie className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold tracking-tight text-ink">Essential storage only</p>
          <p className="mt-1 text-[12px] leading-relaxed text-muted">
            ApexBuddy uses a few cookies and browser-storage keys to keep you signed in and remember
            preferences. No ads, no analytics, no cross-site tracking.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={dismiss}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-volt px-3 text-[12px] font-bold text-obsidian transition hover:bg-volt-soft active:translate-y-px"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={2.8} />
              Got it
            </button>
            <Link
              href="/cookies"
              className="inline-flex h-8 items-center rounded-lg border border-line-strong bg-raised px-3 text-[12px] font-semibold text-ink transition hover:border-volt/60 hover:text-volt"
            >
              Cookie Policy
            </Link>
            <Link
              href="/privacy"
              className="px-1 text-[12px] font-medium text-muted underline-offset-4 transition hover:text-ink hover:underline"
            >
              Privacy
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
