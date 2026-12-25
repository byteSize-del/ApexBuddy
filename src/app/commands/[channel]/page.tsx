import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { ArrowLeft, Coins, MessageSquare, Volume2 } from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { ChannelAvatar } from "@/components/ui/ChannelAvatar";
import { categoryMeta } from "@/lib/constants";
import { formatPoints } from "@/lib/points";
import type { PublicCommandsPayload } from "@/lib/public-commands";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createTimeoutFetch } from "@/lib/supabase/fetch-timeout";
import { cn, formatCompactNumber } from "@/lib/utils";

// Cache public streamer command lists briefly so chat raids clicking !commands stay instant.
export const revalidate = 30;

const fetchPublicCommands = cache(async (rawChannel: string): Promise<PublicCommandsPayload | null> => {
  const env = getSupabaseEnv();
  if (!env) return null;

  let decoded = rawChannel;
  try {
    decoded = decodeURIComponent(rawChannel);
  } catch {
    /* keep raw segment */
  }
  const channel = decoded.trim().slice(0, 120);
  if (!channel) return null;

  const supabase = createClient(env.url, env.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: createTimeoutFetch() },
  });

  const { data, error } = await supabase.rpc("get_public_commands", { p_channel: channel });
  if (error || !data || typeof data !== "object") return null;
  return data as PublicCommandsPayload;
});

type PageProps = {
  params: Promise<{ channel: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { channel } = await params;
  const payload = await fetchPublicCommands(channel);
  if (!payload) {
    return {
      title: "Channel Commands — ApexBuddy",
      description: "Public soundboard and chat command library for YouTube Live streamers.",
    };
  }
  const total = payload.sound_commands.length + payload.text_commands.length;
  return {
    title: `${payload.channel.title} Commands — ApexBuddy`,
    description: `Browse ${total} live soundboard and chat commands for ${payload.channel.title} on YouTube Live.`,
  };
}

export default async function PublicCommandsPage({ params }: PageProps) {
  const { channel } = await params;
  const payload = await fetchPublicCommands(channel);
  if (!payload) notFound();

  const { channel: ch, sound_commands: sounds, text_commands: texts } = payload;
  const totalCount = sounds.length + texts.length;

  return (
    <main className="studio-bg min-h-screen overflow-x-clip text-ink">
      {/* Header */}
      <header className="border-b border-line bg-obsidian/80">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link href="/" className="rounded-lg" aria-label="ApexBuddy home">
            <Logo markSize={28} />
          </Link>
          <Link
            href="/"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 text-xs font-semibold text-muted transition hover:border-line-strong hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Home
          </Link>
        </div>
      </header>

      <div className="mx-auto w-full max-w-4xl space-y-8 px-5 py-10 sm:px-8 sm:py-12">
        {/* Channel Hero */}
        <section className="panel flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex min-w-0 items-center gap-4">
            <ChannelAvatar
              src={ch.avatar}
              name={ch.title}
              className="h-14 w-14 shrink-0 text-base sm:h-16 sm:w-16"
            />
            <div className="min-w-0">
              <p className="label-caps text-volt">Command Library</p>
              <h1 className="mt-1 truncate text-2xl font-bold tracking-[-0.02em] sm:text-3xl">
                {ch.title}
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-muted">
                <span>/commands/{ch.slug}</span>
                {ch.subscriber_count != null && (
                  <>
                    <span className="text-line-strong">·</span>
                    <span>{formatCompactNumber(ch.subscriber_count)} subscribers</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-obsidian/60 px-3 py-2 font-mono text-[11px] text-muted">
              <Volume2 className="h-3.5 w-3.5 text-volt" />
              <span className="font-semibold text-ink">{sounds.length}</span> sounds
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-obsidian/60 px-3 py-2 font-mono text-[11px] text-muted">
              <MessageSquare className="h-3.5 w-3.5 text-mint" />
              <span className="font-semibold text-ink">{texts.length}</span> text
            </span>
          </div>
        </section>

        {totalCount === 0 ? (
          <section className="panel px-6 py-16 text-center">
            <p className="text-base font-semibold text-ink">No live commands listed yet</p>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
              {ch.title} hasn&apos;t enabled any soundboard or chat commands yet. Check back during the next stream.
            </p>
          </section>
        ) : (
          <div className="space-y-8">
            {/* Soundboard commands */}
            {sounds.length > 0 && (
              <section className="panel overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-volt/25 bg-volt/10 text-volt">
                      <Volume2 className="h-4 w-4" />
                    </span>
                    <div>
                      <h2 className="text-base font-semibold tracking-tight">Soundboard commands</h2>
                      <p className="text-[12px] text-muted">
                        Type any trigger in YouTube live chat to play the sound on stream.
                      </p>
                    </div>
                  </div>
                </div>

                <ul className="divide-y divide-line/80">
                  {sounds.map((cmd) => {
                    const meta = categoryMeta(cmd.category);
                    return (
                      <li
                        key={cmd.trigger}
                        className="flex flex-col gap-2.5 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-mono text-sm font-bold text-volt">{cmd.trigger}</span>
                            <span className="truncate text-sm font-medium text-ink">
                              {cmd.label || cmd.trigger}
                            </span>
                            <span className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em]", meta.chipBg, meta.chipBorder, meta.text)}>
                              <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
                              {cmd.category}
                            </span>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2 font-mono text-[10px]">
                          {cmd.point_cost > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-volt/30 bg-volt/10 px-2 py-1 font-semibold text-volt">
                              <Coins className="h-3 w-3" />
                              {formatPoints(cmd.point_cost)} pts
                            </span>
                          ) : (
                            <span className="rounded-md border border-mint/25 bg-mint/10 px-2 py-1 font-semibold text-mint">
                              Free
                            </span>
                          )}
                          {(cmd.cooldown_sec > 0 || cmd.user_cooldown_sec > 0) && (
                            <span className="rounded-md border border-line bg-obsidian/60 px-2 py-1 text-muted">
                              {cmd.cooldown_sec > 0 ? `${cmd.cooldown_sec}s cd` : ""}
                              {cmd.cooldown_sec > 0 && cmd.user_cooldown_sec > 0 ? " · " : ""}
                              {cmd.user_cooldown_sec > 0 ? `${cmd.user_cooldown_sec}s user` : ""}
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Text commands */}
            {texts.length > 0 && (
              <section className="panel overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-mint/25 bg-mint/10 text-mint">
                      <MessageSquare className="h-4 w-4" />
                    </span>
                    <div>
                      <h2 className="text-base font-semibold tracking-tight">Chat commands</h2>
                      <p className="text-[12px] text-muted">Instant text replies in chat.</p>
                    </div>
                  </div>
                </div>

                <ul className="divide-y divide-line/80">
                  {texts.map((cmd) => (
                    <li
                      key={cmd.trigger}
                      className="flex flex-col gap-1.5 px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <span className="font-mono text-sm font-bold text-mint">{cmd.trigger}</span>
                        <p className="break-words text-[13px] text-ink/85">{cmd.response}</p>
                      </div>
                      {(cmd.cooldown_sec > 0 || cmd.user_cooldown_sec > 0) && (
                        <span className="shrink-0 self-start rounded-md border border-line bg-obsidian/60 px-2 py-1 font-mono text-[10px] text-muted">
                          {cmd.cooldown_sec > 0 ? `${cmd.cooldown_sec}s cd` : ""}
                          {cmd.cooldown_sec > 0 && cmd.user_cooldown_sec > 0 ? " · " : ""}
                          {cmd.user_cooldown_sec > 0 ? `${cmd.user_cooldown_sec}s user` : ""}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        <footer className="border-t border-line/70 pt-6 text-center text-xs text-muted">
          Powered by{" "}
          <Link href="/" className="font-semibold text-ink underline-offset-4 transition hover:text-volt hover:underline">
            ApexBuddy
          </Link>{" "}
          · Type <span className="font-mono text-ink/85">!commands</span> in chat any time to get this link.
        </footer>
      </div>
    </main>
  );
}
