import { Check, Play, Radio, Volume2, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

function Equalizer({ className = "" }: { className?: string }) {
  return (
    <span className={cn("flex h-3.5 items-end gap-[3px]", className)} aria-hidden="true">
      {[0, 0.25, 0.5, 0.15, 0.4].map((delay, i) => (
        <span
          key={i}
          className="eq-bar h-full w-[3px] rounded-full bg-current"
          style={{ animationDelay: `${delay}s`, height: `${[60, 100, 75, 90, 55][i]}%` }}
        />
      ))}
    </span>
  );
}

const CHAT = [
  { user: "NightOwl", trigger: "!airhorn", tag: "Hype", status: "played" },
  { user: "MiraCode", trigger: "!scream", tag: "Memes", status: "played" },
  { user: "Kai_99", trigger: "!bruh", tag: "Fails", status: "cooldown" },
  { user: "LunaPlays", trigger: "!clutch", tag: "Hype", status: "played" },
] as const;

export function DeckPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[580px]" aria-hidden="true">
      {/* ambient amber glow (pure radial gradient avoids a GPU blur filter layer) */}
      <div className="pointer-events-none absolute -inset-12 -z-10 rounded-[48px] bg-[radial-gradient(56%_56%_at_58%_38%,rgba(255,176,0,0.18),transparent_72%)]" />

      {/* console */}
      <div className="relative rounded-[26px] border border-line-strong bg-[linear-gradient(180deg,#171a1f_0%,#0f1114_100%)] p-4 shadow-[0_50px_90px_-40px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(255,255,255,0.06)] sm:p-5">
        {/* hardware top strip */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-crimson/80" />
            <span className="h-2 w-2 rounded-full bg-volt/90" />
            <span className="h-2 w-2 rounded-full bg-mint/80" />
          </div>
          <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted">
            ApexBuddy // Live Deck
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-volt/40 bg-volt/10 px-2 py-1 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-volt">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-live-ping absolute inline-flex h-full w-full rounded-full bg-volt" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-volt" />
            </span>
            On Air
          </span>
        </div>

        {/* channel row */}
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-line bg-obsidian/70 px-3 py-2.5">
          <div className="relative">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[linear-gradient(135deg,#FFB000_0%,#FF7A00_100%)] text-[12px] font-bold text-obsidian">
              PP
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-obsidian bg-mint" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold leading-tight text-ink">PixelPilot</p>
            <p className="truncate font-mono text-[10px] text-muted">
              youtube.com/@pixelpilot <span className="text-mint">· live</span>
            </p>
          </div>
          <div className="hidden items-center gap-2 text-mint sm:flex">
            <Equalizer />
            <Volume2 className="h-3.5 w-3.5" />
          </div>
        </div>

        {/* body */}
        <div className="mt-3.5 grid grid-cols-5 gap-3">
          {/* live chat column */}
          <div className="col-span-2 flex flex-col rounded-2xl border border-line bg-obsidian/60 p-2.5">
            <div className="flex items-center gap-1.5 px-1 pb-2">
              <Radio className="h-3 w-3 text-volt" />
              <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-muted">Live chat</span>
            </div>
            <div className="flex flex-1 flex-col gap-1.5">
              {CHAT.map((line) => (
                <div
                  key={line.trigger}
                  className="rounded-lg border border-line/80 bg-surface/80 px-2 py-1.5"
                >
                  <p className="truncate text-[10px] leading-none text-muted">{line.user}</p>
                  <div className="mt-1 flex items-center justify-between gap-1">
                    <span
                      className={cn(
                        "truncate font-mono text-[11px] font-semibold",
                        line.status === "cooldown" ? "text-crimson" : "text-volt",
                      )}
                    >
                      {line.trigger}
                    </span>
                    {line.status === "played" ? (
                      <Check className="h-3 w-3 shrink-0 text-mint" strokeWidth={3} />
                    ) : (
                      <span className="shrink-0 rounded bg-crimson/15 px-1 py-0.5 font-mono text-[8px] uppercase tracking-wider text-crimson">
                        cd
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* pad grid */}
          <div className="col-span-3 grid grid-cols-2 gap-2.5">
            {/* active pad */}
            <div className="col-span-2 flex items-center justify-between rounded-xl border border-volt/60 bg-volt/10 px-3 py-2.5 shadow-[0_0_26px_-8px_rgba(255,176,0,0.6)]">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-volt text-obsidian">
                  <Zap className="h-4 w-4" strokeWidth={2.6} />
                </span>
                <div>
                  <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-volt">Hype · playing</p>
                  <p className="font-mono text-[14px] font-bold leading-tight text-ink">!airhorn</p>
                </div>
              </div>
              <span className="text-volt">
                <Equalizer />
              </span>
            </div>

            {/* mint pad */}
            <div className="rounded-xl border border-line bg-surface px-2.5 py-2 shadow-[0_3px_0_0_#060708]">
              <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-mint">Memes</p>
              <p className="mt-0.5 font-mono text-[12px] font-bold text-ink">!scream</p>
              <div className="mt-2 flex items-center justify-between">
                <span className="font-mono text-[9px] text-muted">×142</span>
                <span className="h-1 w-8 overflow-hidden rounded-full bg-line">
                  <span className="block h-full w-3/4 rounded-full bg-mint" />
                </span>
              </div>
            </div>

            {/* cooldown pad */}
            <div className="rounded-xl border border-crimson/40 bg-crimson/[0.07] px-2.5 py-2 shadow-[0_3px_0_0_#060708]">
              <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-crimson">Fails</p>
              <p className="mt-0.5 font-mono text-[12px] font-bold text-ink">!bruh</p>
              <div className="mt-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <svg width="16" height="16" viewBox="0 0 20 20" className="-rotate-90">
                    <circle cx="10" cy="10" r="7" fill="none" stroke="#2a2f38" strokeWidth="2.5" />
                    <circle
                      cx="10"
                      cy="10"
                      r="7"
                      fill="none"
                      stroke="#FF4D5E"
                      strokeWidth="2.5"
                      strokeDasharray="44"
                      strokeDashoffset="20"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="font-mono text-[9px] font-semibold text-crimson">3.1s</span>
                </div>
              </div>
            </div>

            {/* idle pad */}
            <div className="col-span-2 flex items-center justify-between rounded-xl border border-line bg-surface px-3 py-2 shadow-[0_3px_0_0_#060708]">
              <div>
                <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-volt">Hype</p>
                <p className="font-mono text-[12px] font-bold text-ink">!clutch</p>
              </div>
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-line-strong bg-raised text-ink">
                <Play className="ml-0.5 h-3 w-3" fill="currentColor" />
              </span>
            </div>
          </div>
        </div>

        {/* OBS source strip */}
        <div className="mt-3.5 flex items-center gap-2 rounded-xl border border-line bg-obsidian/70 px-3 py-2">
          <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-muted">OBS Source</span>
          <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-ink/80">
            /overlay?key=9f3a••••-4c2e
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-mint">
            <span className="h-1.5 w-1.5 rounded-full bg-mint" />
            Live
          </span>
        </div>
      </div>

      {/* floating sound toast — mirrors the real overlay toast */}
      <div className="animate-fade-up absolute -bottom-7 right-1 flex items-center gap-3 rounded-2xl border border-volt/45 bg-[#0f1114]/96 px-3.5 py-2.5 shadow-[0_24px_50px_-18px_rgba(0,0,0,0.95),0_0_36px_-14px_rgba(255,176,0,0.65)] sm:-right-5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-volt text-obsidian">
          <Zap className="h-4 w-4" strokeWidth={2.6} />
        </span>
        <div className="leading-tight">
          <p className="font-mono text-[12px] font-bold text-volt">!airhorn</p>
          <p className="text-[11px] text-ink/90">
            played for <span className="font-semibold">NightOwl</span>
          </p>
        </div>
        <span className="ml-2 hidden font-mono text-[9px] uppercase tracking-[0.14em] text-muted sm:inline">
          0.18s
        </span>
      </div>
    </div>
  );
}
