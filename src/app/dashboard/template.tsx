import type { ReactNode } from "react";

/**
 * Re-mounts on every dashboard navigation so page content gets a short CSS-only
 * fade. Opacity-only (no transform) so it cannot cause layout shift, and the
 * animation is disabled by the prefers-reduced-motion rule in globals.css.
 */
export default function DashboardTemplate({ children }: { children: ReactNode }) {
  return <div className="dashboard-route-fade">{children}</div>;
}
