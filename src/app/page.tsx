import { cookies } from "next/headers";
import Link from "next/link";
import {
  ArrowRight,
  AudioLines,
  Check,
  Link2,
  MonitorPlay,
  Radio,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Upload,
  Wifi,
  Zap,
} from "lucide-react";
import { LoginButton } from "@/components/auth/LoginButton";
import { Logo } from "@/components/brand/Logo";
import { ConsentNotice } from "@/components/legal/ConsentNotice";
import { StorageNotice } from "@/components/legal/StorageNotice";
import { DeckPreview } from "@/components/landing/DeckPreview";
import { EXTERNAL_LINKS, LEGAL_CONTACT_EMAIL, LEGAL_DOCS } from "@/lib/legal";
import { getSupabaseEnv } from "@/lib/supabase/env";

const SUPABASE_SESSION_COOKIE_RE = /^sb-.+-auth-token(?:\.\d+)?$/;

type LandingProps = {
  searchParams: Promise<{ auth?: string; error?: string; error_description?: string }>;
};

const STEPS = [
  {
    n: "01",
    icon: Link2,
    title: "Link YouTube",
    body: "Hit Continue with Google. YouTube access lets ApexBuddy auto-link your channel, find your active livestream, read live chat, and post optional chat bot replies or timers when you enable them.",
    chips: ["youtube.force-ssl", "auto-detect live"],
  },
  {
    n: "02",
    icon: Upload,
    title: "Add Sounds",
    body: "Build your deck in the Command Manager: trigger, label, category, volume, redeem point cost and cooldowns. Upload an MP3 into your own Supabase Storage folder, or paste any direct audio URL.",
    chips: ["!trigger", "MP3 upload or URL"],
  },
  {
    n: "03",
    icon: MonitorPlay,
    title: "Drop 1 URL in OBS",
    body: "Paste your private overlay URL into a single OBS Browser Source, tick “Control audio via OBS”, and leave the dashboard tab listening in the background. Every trigger beams straight into your stream mix.",
    chips: ["1920 × 1080", "transparent background"],
  },
] as const;

const TRIGGER_ROWS = [
  { user: "NightOwl", trigger: "!airhorn", result: "played", note: "0.0s" },
  { user: "ByteSize", trigger: "!airhorn", result: "cooldown", note: "global 2s" },
  { user: "MiraCode", trigger: "!scream", result: "played", note: "0.3s" },
] as const;

export default async function LandingPage({ searchParams }: LandingProps) {
  const [params, cookieStore] = await Promise.all([searchParams, cookies()]);
  const supabaseConfigured = getSupabaseEnv() !== null;
  const hasSessionCookie =
    supabaseConfigured &&
    cookieStore.getAll().some((cookie) => SUPABASE_SESSION_COOKIE_RE.test(cookie.name) && Boolean(cookie.value));
  const authNotice =
    params.auth === "required"
      ? { tone: "info" as const, text: "Sign in with Google to open your studio dashboard." }
      : params.auth === "failed" || params.error
        ? { tone: "error" as const, text: "Google sign-in didn’t finish. Please try again — no data was changed." }
        : params.auth === "unconfigured"
          ? { tone: "warn" as const, text: "Supabase isn’t configured yet. Add your env vars (see README) to enable sign-in." }
          : null;

  return (
    <main className="studio-bg min-h-screen overflow-x-clip text-ink">
      {/* ── NAV ─────────────────────────────────────────────────────────── */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
        <a href="#top" className="rounded-lg" aria-label="ApexBuddy home">
          <Logo />
        </a>
        <nav className="hidden items-center gap-8 text-sm text-muted md:flex">
          <a href="#how-it-works" className="transition hover:text-ink">
            How it works
          </a>
          <a href="#features" className="transition hover:text-ink">
            Features
          </a>
          <a href="#start" className="transition hover:text-ink">
            Get started
          </a>
          <Link href="/privacy" className="transition hover:text-ink">
            Privacy
          </Link>
          <Link href="/terms" className="transition hover:text-ink">
            Terms
          </Link>
        </nav>
        <LoginButton
          variant="nav"
          label="Sign in with Google"
          authedLabel="Open Dashboard"
          configured={supabaseConfigured}
          checkSession={hasSessionCookie}
        />
      </header>

      {/* ── HERO ────────────────────────────────────────────────────────── */}
      <section
        id="top"
        className="relative mx-auto grid w-full max-w-6xl items-center gap-16 px-5 pb-24 pt-10 sm:px-8 lg:grid-cols-[1.04fr_0.96fr] lg:gap-8 lg:pb-32 lg:pt-16"
      >
        <div className="animate-fade-up">
          <div className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 px-3 py-1.5">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-live-ping absolute inline-flex h-full w-full rounded-full bg-mint" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-mint" />
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted">
              YouTube Live × OBS Studio
            </span>
          </div>

          <h1 className="mt-7 text-[44px] font-bold leading-[0.96] tracking-[-0.04em] sm:text-6xl lg:text-[70px]">
            Your YouTube chat.
            <br />
            Your{" "}
            <span className="relative inline-block text-volt">
              sound deck.
              <svg
                viewBox="0 0 240 14"
                className="absolute -bottom-2 left-0 h-3 w-full text-volt/70"
                fill="none"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  d="M3 10.5C44 4 118 2.5 237 7.5"
                  stroke="currentColor"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <br />
            Zero installs.
          </h1>

          <p className="mt-7 max-w-xl text-[17px] leading-relaxed text-muted">
            ApexBuddy turns <span className="font-mono text-[15px] font-semibold text-ink">!commands</span> in
            your live chat into tactile sound pads and instant audio inside OBS Studio.{" "}
            <span className="text-ink/90">No desktop app. No bot to babysit. No server bill.</span>
          </p>

          {authNotice && (
            <div
              className={
                authNotice.tone === "error"
                  ? "mt-6 flex max-w-lg items-center gap-2.5 rounded-xl border border-crimson/40 bg-crimson/10 px-3.5 py-2.5 text-sm text-crimson"
                  : authNotice.tone === "warn"
                    ? "mt-6 flex max-w-lg items-center gap-2.5 rounded-xl border border-volt/40 bg-volt/10 px-3.5 py-2.5 text-sm text-volt"
                    : "mt-6 flex max-w-lg items-center gap-2.5 rounded-xl border border-mint/30 bg-mint/10 px-3.5 py-2.5 text-sm text-mint"
              }
            >
              <Zap className="h-4 w-4 shrink-0" />
              <span>{authNotice.text}</span>
            </div>
          )}

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <LoginButton
              variant="hero"
              configured={supabaseConfigured}
              checkSession={hasSessionCookie}
            />
            <a
              href="#how-it-works"
              className="inline-flex h-12 items-center gap-2 rounded-xl border border-line-strong bg-surface px-5 text-sm font-semibold text-ink transition hover:border-muted/60 hover:bg-raised"
            >
              See the 3-step setup
              <ArrowRight className="h-4 w-4 text-volt" />
            </a>
          </div>
          <ConsentNotice className="mt-3.5 max-w-lg" />

          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2.5 text-[13px] text-muted">
            <li className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-mint" />
              YouTube chat read + optional replies
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-mint" />
              Free tiers only — no credit card
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-mint" />
              Nothing to download
            </li>
          </ul>
        </div>

        <div className="pb-8 lg:pb-0">
          <DeckPreview />
        </div>
      </section>

      {/* ── SIGNAL STRIP ────────────────────────────────────────────────── */}
      <div className="border-y border-line bg-surface/45">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-2.5 px-5 py-4 font-mono text-[10px] uppercase tracking-[0.2em] text-muted sm:px-8 lg:justify-between">
          <span className="flex items-center gap-2">
            <span className="h-1 w-1 rounded-full bg-volt" /> One transparent OBS source
          </span>
          <span className="flex items-center gap-2">
            <span className="h-1 w-1 rounded-full bg-mint" /> Realtime delivery to your stream
          </span>
          <span className="flex items-center gap-2">
            <span className="h-1 w-1 rounded-full bg-volt" /> Per-sound + per-viewer + global cooldowns
          </span>
          <span className="flex items-center gap-2">
            <span className="h-1 w-1 rounded-full bg-mint" /> $0 infrastructure
          </span>
        </div>
      </div>

      {/* ── HOW IT WORKS ────────────────────────────────────────────────── */}
      <section id="how-it-works" className="mx-auto w-full max-w-6xl scroll-mt-8 px-5 py-20 sm:px-8 lg:py-28">
        <div className="max-w-2xl">
          <p className="label-caps text-volt">How it works</p>
          <h2 className="mt-4 text-3xl font-bold tracking-[-0.03em] sm:text-[44px] sm:leading-[1.05]">
            From chat to chaos in three moves.
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-muted">
            Everything lives in your browser and streams through one overlay URL. No installers, no virtual
            audio cables, no always-on VPS.
          </p>
        </div>

        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <article
                key={step.n}
                className="panel group relative flex flex-col overflow-hidden p-6 transition duration-200 hover:border-line-strong"
              >
                <span className="pointer-events-none absolute -right-2 -top-4 select-none font-mono text-[92px] font-bold leading-none text-white/[0.035] transition group-hover:text-volt/[0.07]">
                  {step.n}
                </span>
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-volt/25 bg-volt/10 text-volt">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted">
                    Step {step.n}
                  </span>
                </div>
                <h3 className="mt-6 text-xl font-semibold tracking-tight">{step.title}</h3>
                <p className="mt-3 flex-1 text-sm leading-relaxed text-muted">{step.body}</p>
                <div className="mt-6 flex flex-wrap gap-2">
                  {step.chips.map((chip) => (
                    <span
                      key={chip}
                      className="rounded-md border border-line bg-obsidian/70 px-2 py-1 font-mono text-[10px] text-ink/80"
                    >
                      {chip}
                    </span>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* ── FEATURES ────────────────────────────────────────────────────── */}
      <section id="features" className="relative scroll-mt-8 border-y border-line bg-surface/25">
        <div className="mx-auto w-full max-w-6xl px-5 py-20 sm:px-8 lg:py-28">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="label-caps text-volt">Built like broadcast hardware</p>
              <h2 className="mt-4 text-3xl font-bold tracking-[-0.03em] sm:text-[44px] sm:leading-[1.05]">
                Sharp on the surface. Solid underneath.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-muted">
              Every piece is tuned for live moments: instant triggers, honest cooldowns, and a transparent
              overlay that stays out of your way until it&apos;s needed.
            </p>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {/* A — chat listener */}
            <article className="panel flex flex-col p-6 md:col-span-2">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line-strong bg-raised text-volt">
                  <Radio className="h-5 w-5" />
                </span>
                <h3 className="text-lg font-semibold tracking-tight">A chat listener with guard rails</h3>
              </div>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
                ApexBuddy polls YouTube&apos;s live chat with your OAuth token and respects the server&apos;s
                polling interval, so your API quota lasts all stream. Per-sound, per-viewer and global
                cooldowns plus redeem point costs stop trigger spam before anything reaches OBS — and every
                attempt lands in your activity log.
              </p>
              <div className="mt-6 space-y-2 rounded-2xl border border-line bg-obsidian/60 p-3">
                {TRIGGER_ROWS.map((row) => (
                  <div
                    key={row.user}
                    className="flex items-center justify-between gap-3 rounded-xl border border-line/80 bg-surface px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-raised font-mono text-[10px] font-semibold text-ink/80">
                        {row.user.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="truncate text-sm text-ink/85">{row.user}</span>
                      <span className="font-mono text-[13px] font-semibold text-volt">{row.trigger}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="hidden font-mono text-[10px] text-muted sm:inline">{row.note}</span>
                      <span
                        className={
                          row.result === "played"
                            ? "inline-flex items-center gap-1 rounded-full border border-mint/30 bg-mint/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-mint"
                            : "inline-flex items-center gap-1 rounded-full border border-crimson/30 bg-crimson/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-crimson"
                        }
                      >
                        {row.result}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </article>

            {/* B — tactile pads */}
            <article className="panel flex flex-col p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line-strong bg-raised text-volt">
                  <SlidersHorizontal className="h-5 w-5" />
                </span>
                <h3 className="text-lg font-semibold tracking-tight">Tactile pads that hit back</h3>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-muted">
                Depressable keys, live cooldown rings, quick volume bars and play counters. Your deck feels
                like a piece of hardware, not a spreadsheet.
              </p>
              <div className="mt-6 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-volt/60 bg-volt/10 px-3 py-3 shadow-[0_0_26px_-8px_rgba(255,176,0,0.6)]">
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-volt">Hype</p>
                  <p className="mt-1 font-mono text-[13px] font-bold">!airhorn</p>
                  <span className="mt-3 flex h-3 items-end gap-[3px] text-volt">
                    {[0, 0.2, 0.4, 0.1].map((d, i) => (
                      <span
                        key={i}
                        className="eq-bar h-full w-[3px] rounded-full bg-current"
                        style={{ animationDelay: `${d}s`, height: `${[50, 100, 70, 85][i]}%` }}
                      />
                    ))}
                  </span>
                </div>
                <div className="rounded-xl border border-line bg-obsidian/70 px-3 py-3 shadow-[0_3px_0_0_#060708]">
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-crimson">Fails</p>
                  <p className="mt-1 font-mono text-[13px] font-bold">!bruh</p>
                  <p className="mt-2.5 font-mono text-[10px] font-semibold text-crimson">3.1s cd</p>
                </div>
              </div>
            </article>

            {/* C — realtime */}
            <article className="panel flex flex-col p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line-strong bg-raised text-mint">
                  <Wifi className="h-5 w-5" />
                </span>
                <h3 className="text-lg font-semibold tracking-tight">Realtime in a blink</h3>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-muted">
                Sounds ride Supabase Realtime Broadcast on a channel keyed to your private overlay UUID. No
                page refreshes, no polling the overlay — and it reconnects itself if the socket drops.
              </p>
              <div className="mt-6 flex items-center justify-between rounded-2xl border border-line bg-obsidian/60 px-4 py-3.5">
                <span className="font-mono text-[11px] font-semibold text-ink">DASHBOARD</span>
                <span className="relative mx-3 flex flex-1 items-center">
                  <span className="h-px flex-1 bg-[repeating-linear-gradient(to_right,#2f3540_0_6px,transparent_6px_10px)]" />
                  <span className="mx-2 h-2 w-2 shrink-0 rounded-full bg-mint shadow-[0_0_12px_rgba(0,229,160,0.9)]" />
                  <span className="h-px flex-1 bg-[repeating-linear-gradient(to_right,#2f3540_0_6px,transparent_6px_10px)]" />
                </span>
                <span className="font-mono text-[11px] font-semibold text-volt">OBS</span>
              </div>
            </article>

            {/* D — security */}
            <article className="panel flex flex-col p-6 md:col-span-2">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line-strong bg-raised text-mint">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <h3 className="text-lg font-semibold tracking-tight">Locked down by default</h3>
              </div>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
                Row Level Security scopes every profile, command and log row to your user ID. Uploads are
                confined to your own storage folder. The overlay only ever receives sanitized sound data —
                never your email or tokens.
              </p>
              <ul className="mt-6 grid gap-2 sm:grid-cols-3">
                {[
                  "RLS on every table",
                  "Private <uid>/ storage folder",
                  "No service-role key in the browser",
                ].map((item) => (
                  <li
                    key={item}
                    className="flex items-center gap-2 rounded-xl border border-line bg-obsidian/60 px-3 py-2.5 text-[12px] text-ink/80"
                  >
                    <Check className="h-3.5 w-3.5 shrink-0 text-mint" strokeWidth={3} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </div>
      </section>

      {/* ── FINAL CTA ───────────────────────────────────────────────────── */}
      <section id="start" className="mx-auto w-full max-w-6xl scroll-mt-8 px-5 py-20 sm:px-8 lg:py-28">
        <div className="relative overflow-hidden rounded-[28px] border border-volt/25 bg-[linear-gradient(135deg,#171a1f_0%,#101215_55%,#16130b_100%)] px-6 py-12 sm:px-12 sm:py-16">
          <div className="pointer-events-none absolute -right-24 -top-28 h-96 w-96 rounded-full bg-[radial-gradient(circle,rgba(255,176,0,0.22)_0%,transparent_68%)]" />
          <div className="pointer-events-none absolute -bottom-32 left-1/4 h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(0,229,160,0.12)_0%,transparent_68%)]" />
          <div className="relative flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
            <div className="max-w-2xl">
              <p className="label-caps text-volt">Ready when you are</p>
              <h2 className="mt-4 text-3xl font-bold leading-[1.04] tracking-[-0.03em] sm:text-[42px]">
                Your chat is already typing.
                <br />
                Give it a soundtrack.
              </h2>
              <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted">
                Sign in with Google, link your channel in one click, and hear your first{" "}
                <span className="font-mono text-sm text-ink">!command</span> play through OBS in under five
                minutes.
              </p>
            </div>
            <div className="flex flex-col items-start gap-3">
              <LoginButton
                variant="cta"
                label="Continue with Google"
                authedLabel="Open your dashboard"
                configured={supabaseConfigured}
                checkSession={hasSessionCookie}
              />
              <ConsentNotice className="max-w-[280px]" />
              <p className="flex items-center gap-2 text-xs text-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-mint" />
                Runs on free tiers — no card, no downloads
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── FOOTER ──────────────────────────────────────────────────────── */}
      <footer className="border-t border-line">
        <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8">
          <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
            <div className="max-w-xs">
              <Logo markSize={28} />
              <p className="mt-3 text-xs leading-relaxed text-muted">
                Built for streamers who like buttons. © {new Date().getFullYear()} ApexBuddy.
              </p>
            </div>
            <nav aria-label="Legal" className="flex flex-col gap-3 md:items-end">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">
                {LEGAL_DOCS.map((doc) => (
                  <Link key={doc.href} href={doc.href} className="transition hover:text-ink">
                    {doc.label}
                  </Link>
                ))}
                <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="transition hover:text-ink">
                  Contact
                </a>
              </div>
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-muted">
                <AudioLines className="h-3.5 w-3.5 text-volt" />
                <span>YouTube Live</span>
                <span className="text-line-strong">/</span>
                <Square className="h-3 w-3 text-mint" />
                <span>OBS Studio</span>
              </div>
            </nav>
          </div>
          <p className="mt-7 border-t border-line/70 pt-5 text-[11px] leading-relaxed text-muted/80">
            ApexBuddy is an independent tool and is not affiliated with, endorsed by, or sponsored by YouTube,
            Google LLC or OBS. YouTube is a trademark of Google LLC. Use of YouTube API Services is subject to
            the{" "}
            <a
              href={EXTERNAL_LINKS.youtubeTerms}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-line-strong underline-offset-2 transition hover:text-ink"
            >
              YouTube Terms of Service
            </a>{" "}
            and{" "}
            <a
              href={EXTERNAL_LINKS.googlePrivacy}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-line-strong underline-offset-2 transition hover:text-ink"
            >
              Google Privacy Policy
            </a>
            .
          </p>
        </div>
      </footer>

      <StorageNotice />
    </main>
  );
}
