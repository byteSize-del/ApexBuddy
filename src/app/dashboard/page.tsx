"use client";

import { ListenerCard } from "@/components/dashboard/ListenerCard";
import { SoundboardDeck } from "@/components/dashboard/SoundboardDeck";

export default function DashboardOverviewPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label-caps text-volt">Overview</p>
          <h1 className="mt-2 text-2xl font-bold tracking-[-0.02em] sm:text-[28px]">Live Deck</h1>
        </div>
        <p className="max-w-md text-[13px] leading-relaxed text-muted">
          Keep this dashboard tab open while you stream — it listens to YouTube chat and beams sounds into
          OBS over Realtime.
        </p>
      </div>

      <ListenerCard />
      <SoundboardDeck />
    </div>
  );
}
