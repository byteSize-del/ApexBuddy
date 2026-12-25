import type { ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Info,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import {
  EXTERNAL_LINKS,
  LEGAL_CONTACT_EMAIL,
  LEGAL_DOCS,
  LEGAL_UPDATED,
  type LegalHref,
} from "@/lib/legal";
import { cn } from "@/lib/utils";

export interface LegalTocItem {
  id: string;
  title: string;
}

export function LegalSection({
  id,
  num,
  title,
  children,
}: {
  id: string;
  num?: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`}>
        {num && (
          <span className="legal-num" aria-hidden="true">
            {num}
          </span>
        )}
        <span>{title}</span>
      </h2>
      {children}
    </section>
  );
}

export function LegalCallout({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "key" | "warn";
  title: string;
  children: ReactNode;
}) {
  const Icon = tone === "warn" ? AlertTriangle : tone === "key" ? ShieldCheck : Info;
  return (
    <div className={cn("legal-callout", `legal-callout-${tone}`)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="legal-callout-title">{title}</p>
        <div className="legal-callout-body">{children}</div>
      </div>
    </div>
  );
}

export function LegalShell({
  current,
  kicker,
  title,
  summary,
  toc,
  children,
}: {
  current: LegalHref;
  kicker: string;
  title: string;
  summary: string;
  toc: LegalTocItem[];
  children: ReactNode;
}) {
  const year = new Date().getFullYear();

  return (
    <main id="top" className="studio-bg min-h-screen overflow-x-clip text-ink">
      {/* ── Header ─────────────────────────────────────────────────────── */}
      <header className="border-b border-line/70">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
          <Link href="/" className="rounded-lg" aria-label="ApexBuddy home">
            <Logo />
          </Link>
          <nav aria-label="Legal documents" className="hidden items-center gap-1 md:flex">
            {LEGAL_DOCS.map((doc) => {
              const active = doc.href === current;
              return (
                <Link
                  key={doc.href}
                  href={doc.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-lg px-3 py-2 text-[13px] font-medium transition",
                    active ? "bg-raised text-ink" : "text-muted hover:bg-surface hover:text-ink",
                  )}
                >
                  {doc.shortLabel}
                </Link>
              );
            })}
          </nav>
          <Link
            href="/"
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-line-strong bg-raised px-3.5 text-[13px] font-semibold text-ink transition hover:border-volt/60 hover:text-volt"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to app
          </Link>
        </div>
      </header>

      {/* ── Title block ────────────────────────────────────────────────── */}
      <section className="relative border-b border-line/70 bg-surface/20">
        <div className="mx-auto w-full max-w-6xl px-5 py-11 sm:px-8 lg:py-14">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted">
            <Link href="/" className="transition hover:text-ink">
              Home
            </Link>
            <span className="text-line-strong">/</span>
            <span className="text-volt">Legal</span>
            <span className="text-line-strong">/</span>
            <span className="text-ink/80">{kicker}</span>
          </div>
          <h1 className="mt-4 max-w-3xl text-3xl font-bold tracking-[-0.03em] sm:text-[44px] sm:leading-[1.05]">
            {title}
          </h1>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-muted">{summary}</p>
          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-obsidian/60 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
              <CalendarDays className="h-3.5 w-3.5 text-volt" />
              Last updated {LEGAL_UPDATED}
            </span>
            <a
              href={`mailto:${LEGAL_CONTACT_EMAIL}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-obsidian/60 px-3 py-1.5 font-mono text-[10px] tracking-[0.06em] text-muted transition hover:border-volt/50 hover:text-ink"
            >
              <Mail className="h-3.5 w-3.5 text-mint" />
              {LEGAL_CONTACT_EMAIL}
            </a>
          </div>
        </div>
      </section>

      {/* ── Document body + table of contents ──────────────────────────── */}
      <section className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 lg:py-14">
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_236px]">
          <div className="min-w-0">
            {/* Mobile table of contents */}
            <details className="panel mb-5 px-4 py-3 lg:hidden">
              <summary className="cursor-pointer text-sm font-semibold text-ink">On this page</summary>
              <TocList toc={toc} className="mt-2.5" />
            </details>

            <article className="panel px-5 py-7 sm:px-8 sm:py-9">
              <div className="legal-prose">{children}</div>
            </article>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 px-1 text-[11px] text-muted">
              <span>
                Questions about this document?{" "}
                <a
                  href={`mailto:${LEGAL_CONTACT_EMAIL}`}
                  className="font-semibold text-volt underline decoration-volt/40 underline-offset-4 transition hover:decoration-volt"
                >
                  {LEGAL_CONTACT_EMAIL}
                </a>
              </span>
              <a
                href="#top"
                className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.14em] transition hover:text-ink"
              >
                Back to top
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          {/* Desktop sidebar */}
          <aside className="sticky top-6 hidden space-y-3 lg:block">
            <div className="panel p-4">
              <p className="label-caps">On this page</p>
              <TocList toc={toc} className="mt-3" />
            </div>
            <div className="panel p-4">
              <p className="label-caps">Policies</p>
              <ul className="mt-3 space-y-1">
                {LEGAL_DOCS.map((doc) => {
                  const active = doc.href === current;
                  return (
                    <li key={doc.href}>
                      <Link
                        href={doc.href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[12px] transition",
                          active
                            ? "bg-raised font-semibold text-volt"
                            : "text-muted hover:bg-raised hover:text-ink",
                        )}
                      >
                        {doc.label}
                        {active && <span className="led bg-volt" aria-hidden="true" />}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          </aside>
        </div>
      </section>

      {/* ── Footer ─────────────────────────────────────────────────────── */}
      <footer className="border-t border-line">
        <div className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <Logo markSize={28} />
            <nav aria-label="Legal documents" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">
              {LEGAL_DOCS.map((doc) => (
                <Link
                  key={doc.href}
                  href={doc.href}
                  className={cn("transition hover:text-ink", doc.href === current && "text-volt")}
                >
                  {doc.shortLabel}
                </Link>
              ))}
              <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="transition hover:text-ink">
                Contact
              </a>
              <Link href="/" className="inline-flex items-center gap-1 transition hover:text-ink">
                <ArrowLeft className="h-3.5 w-3.5" />
                Home
              </Link>
            </nav>
          </div>
          <p className="mt-5 max-w-4xl text-[11px] leading-relaxed text-muted/85">
            © {year} ApexBuddy. ApexBuddy is an independent tool and is not affiliated with, endorsed by, or
            sponsored by YouTube, Google LLC or OBS. YouTube is a trademark of Google LLC. Your use of YouTube
            API Services is also subject to the{" "}
            <a
              href={EXTERNAL_LINKS.youtubeTerms}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-line-strong underline-offset-2 transition hover:text-ink"
            >
              YouTube Terms of Service
            </a>{" "}
            and the{" "}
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
    </main>
  );
}

function TocList({ toc, className }: { toc: LegalTocItem[]; className?: string }) {
  return (
    <ol className={cn("space-y-0.5", className)}>
      {toc.map((item, index) => (
        <li key={item.id}>
          <a
            href={`#${item.id}`}
            className="flex items-baseline gap-2 rounded-lg px-2 py-1.5 text-[12px] leading-snug text-muted transition hover:bg-raised hover:text-ink"
          >
            <span className="w-4 shrink-0 font-mono text-[9px] font-semibold text-volt/80">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span>{item.title}</span>
          </a>
        </li>
      ))}
    </ol>
  );
}
