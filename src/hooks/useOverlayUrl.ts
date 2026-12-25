"use client";

import { useEffect, useState } from "react";

/** Builds the absolute OBS overlay URL once the browser origin is known. */
export function useOverlayUrl(overlayKey: string | null | undefined): string {
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  return overlayKey && origin ? `${origin}/overlay?key=${overlayKey}` : "";
}
