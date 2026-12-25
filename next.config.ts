import type { NextConfig } from "next";
import { buildSecurityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Playwright E2E starts its own dev server with NEXT_DIST_DIR=.next-e2e so its
  // mock-environment compile cache never collides with the normal .next directory.
  distDir: process.env.NEXT_DIST_DIR?.trim() || ".next",
  // Hide the floating dev-tools badge; it overlaps layout-shift measurements.
  devIndicators: false,
  experimental: {
    // Next.js 15 defaults dynamic route Router Cache TTL to 0s, forcing a full
    // server + auth round trip on every dashboard tab switch. Cache visited tabs.
    staleTimes: {
      dynamic: 300,
      static: 300,
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: buildSecurityHeaders(),
      },
    ];
  },
};

export default nextConfig;
