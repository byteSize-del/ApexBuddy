"use client";

import { Suspense } from "react";
import { OverlayExperience } from "@/components/overlay/OverlayExperience";

/**
 * /overlay?key=<overlay_key> — transparent OBS Browser Source page.
 * Wrapped in Suspense because useSearchParams() runs during prerender.
 */
export default function OverlayPage() {
  return (
    <Suspense fallback={null}>
      <OverlayExperience />
    </Suspense>
  );
}
