import type { BrowserContext, Page } from "@playwright/test";
import { MOCK_ACCESS_TOKEN, MOCK_REFRESH_TOKEN, MOCK_SUPABASE_URL, MOCK_USER } from "./mock-supabase";

/** @supabase/ssr storage key: sb-<first hostname label>-auth-token (matches the mock URL). */
export const SESSION_COOKIE_NAME = `sb-${new URL(MOCK_SUPABASE_URL).hostname.split(".")[0]}-auth-token`;

/** Builds the base64url cookie value @supabase/ssr writes for a session. */
export function mockSessionCookieValue(): string {
  const session = {
    access_token: MOCK_ACCESS_TOKEN,
    refresh_token: MOCK_REFRESH_TOKEN,
    token_type: "bearer",
    expires_in: 86_400,
    expires_at: Math.floor(Date.now() / 1000) + 86_400,
    user: MOCK_USER,
  };
  return `base64-${Buffer.from(JSON.stringify(session), "utf8").toString("base64url")}`;
}

/** Adds the fake Supabase session cookie for the Next.js middleware + browser client. */
export async function addMockSession(context: BrowserContext): Promise<void> {
  await context.addCookies([
    {
      name: SESSION_COOKIE_NAME,
      value: mockSessionCookieValue(),
      domain: "127.0.0.1",
      path: "/",
      httpOnly: false,
      sameSite: "Lax",
    },
  ]);
}

/** Injected before any page script: accumulates layout-shift entries (excluding recent input). */
export const CLS_OBSERVER_SCRIPT = `
  window.__apexCls = 0;
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) window.__apexCls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch (err) {
    window.__apexCls = 0;
  }
`;

/** Waits for the page to settle and returns the cumulative layout shift score for this document. */
export async function readLayoutShift(page: Page): Promise<number> {
  await page.waitForLoadState("load");
  await page.waitForTimeout(900);
  return page.evaluate(() => {
    const value = (window as unknown as { __apexCls?: number }).__apexCls;
    return typeof value === "number" ? value : 0;
  });
}

/** True when the document has no horizontal scrollbar. */
export async function hasNoHorizontalOverflow(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth <= root.clientWidth + 1;
  });
}
