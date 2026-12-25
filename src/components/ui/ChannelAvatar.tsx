"use client";

import { useEffect, useState } from "react";
import { initialsOf, normalizeAvatarUrl } from "@/lib/avatar";
import { cn } from "@/lib/utils";

/**
 * Circular channel avatar with an initials fallback.
 *
 * If the URL is missing, malformed, blocked or fails to load (expired CDN URL,
 * offline, transient error), the initials render in the same box so the layout
 * never shifts. Pass the box size and text size through `className`.
 */
export function ChannelAvatar({
  src,
  name,
  className,
}: {
  src?: string | null;
  name: string;
  className?: string;
}) {
  const normalized = normalizeAvatarUrl(src);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    setFailedSrc(null);
  }, [normalized]);

  const showImage = normalized !== null && failedSrc !== normalized;

  return (
    <span
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full border border-line-strong bg-raised font-bold text-volt",
        className,
      )}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={normalized}
          alt=""
          width={96}
          height={96}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          data-channel-avatar="image"
          onError={() => setFailedSrc(normalized)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden="true" data-channel-avatar="initials">
          {initialsOf(name)}
        </span>
      )}
    </span>
  );
}
