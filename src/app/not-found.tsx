import Link from "next/link";

export default function NotFound() {
  return (
    <main className="studio-bg flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <p className="label-caps text-volt">Signal lost · 404</p>
      <h1 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">This channel is off the air.</h1>
      <p className="mt-3 max-w-md text-sm text-muted">
        The page you tuned into doesn&apos;t exist. Head back to the studio and keep the show running.
      </p>
      <Link
        href="/"
        className="mt-8 inline-flex items-center gap-2 rounded-xl bg-volt px-5 py-3 text-sm font-semibold text-obsidian transition hover:bg-volt-soft"
      >
        Back to ApexBuddy
      </Link>
    </main>
  );
}
