import { AutoListenBar } from "@/components/dashboard/AutoListenBar";
import { SoundboardDeck } from "@/components/dashboard/SoundboardDeck";

export default function DashboardOverviewPage() {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="label-caps text-volt">Overview</p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-[-0.02em] sm:text-[28px]">Live Deck</h1>
        </div>
        <p className="text-[13px] text-muted">
          Keep this tab open while live to relay chat triggers to OBS.
        </p>
      </div>

      <AutoListenBar />
      <SoundboardDeck />
    </div>
  );
}
