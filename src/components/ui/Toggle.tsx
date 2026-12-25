"use client";

import { cn } from "@/lib/utils";

interface ToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  size?: "sm" | "md";
}

/** Hardware-style switch used for mute, enabled flags and settings. */
export function Toggle({ checked, onChange, label, disabled, size = "md" }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex shrink-0 items-center rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt/70 disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "h-5 w-9" : "h-6 w-11",
        checked ? "border-volt/60 bg-volt/25" : "border-line-strong bg-obsidian",
      )}
    >
      <span
        className={cn(
          "pointer-events-none absolute left-[3px] top-1/2 -translate-y-1/2 rounded-full shadow-[0_1px_4px_rgba(0,0,0,0.6)] transition-all duration-150",
          size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4",
          checked
            ? size === "sm"
              ? "translate-x-4 bg-volt"
              : "translate-x-5 bg-volt"
            : "translate-x-0 bg-muted",
        )}
      />
    </button>
  );
}
