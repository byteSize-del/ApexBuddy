import { cn } from "@/lib/utils";

export function LogoMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="11" fill="#FFB000" />
      <rect x="1" y="1" width="38" height="38" rx="10" stroke="rgba(255,255,255,0.28)" strokeWidth="1.5" />
      <rect x="8.5" y="21.5" width="4.6" height="10" rx="2.3" fill="#0B0C0E" />
      <rect x="17.7" y="15" width="4.6" height="16.5" rx="2.3" fill="#0B0C0E" />
      <rect x="26.9" y="9" width="4.6" height="22.5" rx="2.3" fill="#0B0C0E" />
      <circle cx="29.2" cy="5.9" r="2.2" fill="#0B0C0E" />
      <circle cx="29.2" cy="5.9" r="1" fill="#00E5A0" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("text-[19px] font-bold tracking-[-0.03em] text-ink", className)}>
      Apex<span className="text-volt">Buddy</span>
    </span>
  );
}

export function Logo({ className, markSize = 34 }: { className?: string; markSize?: number }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark size={markSize} />
      <Wordmark />
    </span>
  );
}
