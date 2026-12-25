"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Loader2 } from "lucide-react";
import { signInWithGoogle } from "@/lib/auth";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { GoogleIcon } from "./GoogleIcon";

type Variant = "hero" | "nav" | "cta";

const VARIANT_CLASSES: Record<Variant, string> = {
  hero: "h-12 rounded-xl px-6 text-[15px] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_14px_34px_-12px_rgba(255,176,0,0.65)]",
  nav: "h-10 rounded-xl px-4 text-sm shadow-none",
  cta: "h-12 rounded-xl px-6 text-[15px] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_14px_34px_-12px_rgba(255,176,0,0.65)]",
};

export function LoginButton({
  variant = "hero",
  label = "Continue with Google",
  authedLabel = "Open Dashboard",
  className,
}: {
  variant?: Variant;
  label?: string;
  authedLabel?: string;
  className?: string;
}) {
  const [configured] = useState(() => isSupabaseConfigured());
  const [authed, setAuthed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!configured) return;
    let cancelled = false;
    getSupabaseBrowserClient()
      .auth.getSession()
      .then(({ data }) => {
        if (!cancelled) setAuthed(Boolean(data.session));
      })
      .catch(() => {
        /* ignore */
      });
    return () => {
      cancelled = true;
    };
  }, [configured]);

  async function handleSignIn() {
    if (loading || !configured) return;
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLoading(false);
      setError(err instanceof Error ? err.message : "Could not start Google sign-in. Try again.");
    }
  }

  const isNav = variant === "nav";

  const baseButton = cn(
    "inline-flex select-none items-center justify-center gap-2.5 font-semibold transition duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50",
    VARIANT_CLASSES[variant],
    isNav
      ? "border border-line-strong bg-raised text-ink hover:border-volt/60 hover:bg-raised"
      : "bg-volt text-obsidian hover:bg-volt-soft",
  );

  if (authed) {
    return (
      <Link href="/dashboard" className={cn(baseButton, className)}>
        {authedLabel}
        <ArrowRight className={isNav ? "h-4 w-4" : "h-[18px] w-[18px]"} strokeWidth={2.4} />
      </Link>
    );
  }

  return (
    <span className={cn("inline-flex flex-col items-start", className)}>
      <button
        type="button"
        onClick={handleSignIn}
        disabled={loading || !configured}
        title={!configured ? "Add your Supabase env vars to enable sign-in" : undefined}
        className={baseButton}
      >
        {loading ? (
          <Loader2 className="h-[18px] w-[18px] animate-spin" strokeWidth={2.4} />
        ) : isNav ? (
          <GoogleIcon className="h-4 w-4" />
        ) : (
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white">
            <GoogleIcon className="h-[14px] w-[14px]" />
          </span>
        )}
        {loading ? "Connecting to Google…" : label}
      </button>
      {!configured && (
        <span className="mt-2 text-xs text-muted">Supabase env vars missing — see README setup.</span>
      )}
      {error && <span className="mt-2 max-w-xs text-xs leading-relaxed text-crimson">{error}</span>}
    </span>
  );
}
