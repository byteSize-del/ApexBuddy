import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Consent line shown next to "Continue with Google" actions.
 * By signing in, the visitor agrees to the Terms and acknowledges the Privacy Policy.
 */
export function ConsentNotice({ className }: { className?: string }) {
  return (
    <p className={cn("text-[11.5px] leading-relaxed text-muted", className)}>
      By continuing with Google, you agree to ApexBuddy&apos;s{" "}
      <Link
        href="/terms"
        className="font-medium text-ink/80 underline decoration-line-strong underline-offset-2 transition hover:text-volt"
      >
        Terms of Service
      </Link>{" "}
      and acknowledge the{" "}
      <Link
        href="/privacy"
        className="font-medium text-ink/80 underline decoration-line-strong underline-offset-2 transition hover:text-volt"
      >
        Privacy Policy
      </Link>
      .
    </p>
  );
}
