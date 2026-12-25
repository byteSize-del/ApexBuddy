"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { cn, copyToClipboard } from "@/lib/utils";

interface CopyButtonProps {
  text: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  /** `sm` for compact inline tools, `md` default, `lg` for form rows. */
  size?: "sm" | "md" | "lg";
  /** `volt` is the highlighted primary style used for the overlay URL. */
  tone?: "default" | "volt";
  /** Controlled variant: fully custom look; when omitted a sensible button is rendered. */
  children?: ReactNode;
  onCopied?: (ok: boolean) => void;
  disabled?: boolean;
  title?: string;
}

const SIZE_CLASSES: Record<NonNullable<CopyButtonProps["size"]>, string> = {
  sm: "h-8 gap-1.5 rounded-lg px-2.5 text-xs",
  md: "h-10 gap-2 rounded-xl px-4 text-sm",
  lg: "h-11 gap-2 rounded-xl px-4 text-sm",
};

function colorClasses(size: NonNullable<CopyButtonProps["size"]>, tone: NonNullable<CopyButtonProps["tone"]>, copied: boolean): string {
  if (size === "sm") {
    return copied
      ? "border border-mint/60 bg-surface text-mint"
      : "border border-line bg-surface text-muted hover:border-line-strong hover:text-ink";
  }
  if (copied) return "border border-mint/60 bg-raised text-mint";
  if (tone === "volt") {
    return "border border-volt/50 bg-volt/15 text-volt hover:border-volt hover:bg-volt/20";
  }
  return "border border-line-strong bg-raised text-ink hover:border-volt/60 hover:text-volt";
}

export function CopyButton({
  text,
  label = "Copy",
  copiedLabel = "Copied!",
  className,
  size = "md",
  tone = "default",
  children,
  onCopied,
  disabled,
  title,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  async function handleCopy() {
    if (!text || disabled) return;
    const ok = await copyToClipboard(text);
    onCopied?.(ok);
    if (!ok) return;
    setCopied(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      disabled={disabled || !text}
      title={title ?? label}
      aria-label={title ?? label}
      className={cn(
        "inline-flex select-none items-center justify-center font-semibold transition active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt/70",
        children ? SIZE_CLASSES[size] : colorClasses(size, tone, copied),
        className,
      )}
    >
      {children ?? (
        <>
          {copied ? <Check className="h-4 w-4" strokeWidth={2.6} /> : <Copy className="h-4 w-4" />}
          {copied ? copiedLabel : label}
        </>
      )}
    </button>
  );
}
