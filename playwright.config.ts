import { defineConfig, devices } from "@playwright/test";
import { MOCK_SUPABASE_ANON_KEY, MOCK_SUPABASE_URL } from "./tests/e2e/mock-supabase";

/**
 * E2E + responsive + layout-stability tests.
 *
 * - Locally the suite drives the already-installed Microsoft Edge
 *   (`channel: "msedge"`), so no browser download is required.
 * - In CI set PLAYWRIGHT_CHANNEL=chromium after `npx playwright install chromium`
 *   to use Playwright's bundled Linux Chromium instead.
 * - Starts Next.js on port 3100 with an isolated build cache (NEXT_DIST_DIR) and
 *   points it at the in-memory mock Supabase server (tests/e2e/mock-supabase.ts).
 */
const PORT = 3100;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const CHANNEL = process.env.PLAYWRIGHT_CHANNEL?.trim() || "msedge";
const USE_BUNDLED_CHROMIUM = CHANNEL === "chromium";
const DEVICE = USE_BUNDLED_CHROMIUM ? devices["Desktop Chrome"] : devices["Desktop Edge"];

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: /.*\.spec\.ts/,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  globalSetup: "./tests/e2e/global-setup.ts",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  use: {
    baseURL: BASE_URL,
    ...(USE_BUNDLED_CHROMIUM ? {} : { channel: CHANNEL }),
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: USE_BUNDLED_CHROMIUM ? "chromium" : CHANNEL,
      use: { ...DEVICE, ...(USE_BUNDLED_CHROMIUM ? {} : { channel: CHANNEL }) },
    },
  ],
  webServer: {
    command: `npm run dev -- -p ${PORT} -H 127.0.0.1`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      NEXT_DIST_DIR: ".next-e2e",
      NEXT_PUBLIC_SUPABASE_URL: MOCK_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: MOCK_SUPABASE_ANON_KEY,
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});
