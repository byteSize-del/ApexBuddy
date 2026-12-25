"use client";

import { cn } from "@/lib/utils";

interface FaderProps {
  value: number; // 0–100
  onChange: (value: number) => void;
  ariaLabel: string;
  disabled?: boolean;
  accent?: "volt" | "mint" | "crimson";
  className?: string;
  step?: number;
}

const ACCENT_FILL: Record<NonNullable<FaderProps["accent"]>, string> = {
  volt: "bg-volt",
  mint: "bg-mint",
  crimson: "bg-crimson",
};

/** Hardware-style fader: thin filled track + ridged metal thumb. */
export function Fader({ value, onChange, ariaLabel, disabled, accent = "volt", className, step = 1 }: FaderProps) {
  const pct = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
  return (
    <div className={cn("relative flex h-6 min-w-0 items-center", className)}>
      <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-line">
        <div
          className={cn("h-full rounded-full transition-[width] duration-75", ACCENT_FILL[accent])}
          style={{ width: `${pct}%` }}
        />
      </div>
      <input
        type="range"
        min={0}
        max={100}
        step={step}
        value={Math.round(pct)}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(event) => onChange(Number(event.target.value))}
        className="fader-input relative z-10"
      />
    </div>
  );
}
