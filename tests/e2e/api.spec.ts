import { expect, test } from "@playwright/test";
import { addMockSession, SESSION_COOKIE_NAME } from "./helpers";
import { MOCK_ACCESS_TOKEN, MOCK_SUPABASE_ANON_KEY } from "./mock-supabase";

const REQUEST_ID_PATTERN = /^[0-9a-f-]{36}$/i;

test.describe("Production endpoints and guard rails", () => {
  test("security headers are sent on public pages and API responses", async ({ request }) => {
    for (const path of ["/", "/privacy", "/terms", "/cookies", "/acceptable-use", "/api/health", "/api/ready"]) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      const headers = response.headers();
      expect(headers["content-security-policy"], path).toContain("frame-ancestors 'none'");
      expect(headers["content-security-policy"], path).toContain("object-src 'none'");
      expect(headers["strict-transport-security"], path).toContain("max-age=63072000");
      expect(headers["x-content-type-options"], path).toBe("nosniff");
      expect(headers["x-frame-options"], path).toBe("DENY");
      expect(headers["referrer-policy"], path).toBe("no-referrer");
      expect(headers["permissions-policy"], path).toContain("camera=()");
      expect(headers["cross-origin-opener-policy"], path).toBe("same-origin");
      expect(headers["x-powered-by"], path).toBeUndefined();
    }
  });

  test("liveness and readiness probes answer without leaking config", async ({ request }) => {
    const health = await request.get("/api/health");
    expect(health.status()).toBe(200);
    expect(health.headers()["cache-control"]).toBe("no-store");
    expect(health.headers()["x-request-id"]).toMatch(REQUEST_ID_PATTERN);
    const healthBody = (await health.json()) as Record<string, unknown>;
    expect(healthBody).toMatchObject({ status: "ok", service: "apexbuddy" });
    expect(typeof healthBody.timestamp).toBe("string");
    expect(typeof healthBody.uptimeSec).toBe("number");

    // A caller-supplied safe request id is echoed so traces can be correlated.
    const correlated = await request.get("/api/health", { headers: { "x-request-id": "e2e-health-0001" } });
    expect(correlated.headers()["x-request-id"]).toBe("e2e-health-0001");

    const ready = await request.get("/api/ready");
    expect(ready.status()).toBe(200);
    expect(ready.headers()["cache-control"]).toBe("no-store");
    expect(ready.headers()["x-request-id"]).toMatch(REQUEST_ID_PATTERN);
    const readyBody = (await ready.json()) as Record<string, unknown>;
    expect(readyBody).toMatchObject({ status: "ready", checks: { env: "ok", database: "ok" } });
    const readyText = JSON.stringify(readyBody);
    expect(readyText).not.toContain(MOCK_SUPABASE_ANON_KEY);
    expect(readyText).not.toContain(MOCK_ACCESS_TOKEN);
    expect(readyText).not.toContain("http://");
  });

  test("favicon and app icon are served and linked from the document head", async ({ request }) => {
    const favicon = await request.get("/favicon.ico");
    expect(favicon.status()).toBe(200);
    expect(favicon.headers()["content-type"]).toContain("image/x-icon");
    const ico = await favicon.body();
    expect(ico.length).toBeGreaterThan(100);
    expect(ico.readUInt16LE(0)).toBe(0); // reserved
    expect(ico.readUInt16LE(2)).toBe(1); // type 1 = icon
    expect(ico.readUInt16LE(4)).toBeGreaterThanOrEqual(1); // embedded sizes

    const icon = await request.get("/icon.svg");
    expect(icon.status()).toBe(200);
    expect(icon.headers()["content-type"]).toContain("image/svg+xml");
    expect(await icon.text()).toContain("<svg");

    const home = await request.get("/");
    const html = await home.text();
    expect(html).toContain('rel="icon"');
    expect(html).toContain("/favicon.ico");
    expect(html).toContain("/icon.svg");
  });

  test("anonymous visitors are redirected away from the dashboard", async ({ request }) => {
    const response = await request.get("/dashboard", { maxRedirects: 0 });
    expect(response.status()).toBeGreaterThanOrEqual(300);
    expect(response.status()).toBeLessThan(400);
    expect(response.headers().location).toContain("/?auth=required");
  });

  test("public streamer command library renders enabled commands without auth or private fields", async ({
    page,
    request,
  }) => {
    await page.goto("/commands/apexbuddy-test-channel");
    await expect(page.getByRole("heading", { name: "ApexBuddy Test Channel" })).toBeVisible();
    await expect(page.getByText("!airhorn")).toBeVisible();
    await expect(page.getByText("!bruh")).toBeVisible();
    await expect(page.getByText("!drum")).toHaveCount(0);
    const html = await page.content();
    expect(html).not.toContain("streamer@example.test");
    expect(html).not.toContain("e2e0overlay0key0abcd");

    const missing = await request.get("/commands/does-not-exist-xyz");
    expect(missing.status()).toBe(404);
  });

  test("sitemap.xml and robots.txt list public pages and streamer command libraries only", async ({ request }) => {
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    expect(sitemap.headers()["content-type"]).toContain("xml");
    const xml = await sitemap.text();
    expect(xml).toContain("<urlset");
    expect(xml).toContain("https://apexbuddy.vercel.app/");
    expect(xml).toContain("https://apexbuddy.vercel.app/privacy");
    expect(xml).toContain("https://apexbuddy.vercel.app/terms");
    expect(xml).toContain("https://apexbuddy.vercel.app/cookies");
    expect(xml).toContain("https://apexbuddy.vercel.app/acceptable-use");
    expect(xml).toContain("https://apexbuddy.vercel.app/commands/apexbuddy-test-channel");
    expect(xml).not.toContain("/dashboard");
    expect(xml).not.toContain("/overlay");
    expect(xml).not.toContain("streamer@example.test");

    const robots = await request.get("/robots.txt");
    expect(robots.status()).toBe(200);
    const robotsText = await robots.text();
    expect(robotsText).toContain("Disallow: /dashboard");
    expect(robotsText).toContain("Disallow: /overlay");
    expect(robotsText).toContain("Sitemap: https://apexbuddy.vercel.app/sitemap.xml");
  });
});

test.describe("YouTube relay + token lifecycle (mocked Supabase)", () => {
  test("relay requires a Supabase session, allowlisted endpoint, rate limit and token cookie", async ({ context, request }) => {
    // 1. No Supabase session cookie → 401 before any rate limit or token access.
    const anonymous = await request.get("/api/youtube/videos?part=snippet");
    expect(anonymous.status()).toBe(401);
    expect(anonymous.headers()["x-request-id"]).toMatch(REQUEST_ID_PATTERN);
    expect(anonymous.headers()["cache-control"]).toBe("no-store");
    const anonBody = (await anonymous.json()) as { error: { errors: Array<{ reason: string }> } };
    expect(anonBody.error.errors[0].reason).toBe("authError");

    // 2. Valid session, but an endpoint outside the read-only allowlist → 404.
    await addMockSession(context);
    const unknown = await context.request.get("/api/youtube/search?part=snippet&q=test");
    expect(unknown.status()).toBe(404);
    expect(unknown.headers()["x-request-id"]).toMatch(REQUEST_ID_PATTERN);
    const unknownBody = (await unknown.json()) as { error: { errors: Array<{ reason: string }> } };
    expect(unknownBody.error.errors[0].reason).toBe("notFound");

    // 3. Valid session + allowed endpoint, but no HttpOnly YouTube token cookie:
    //    check_rate_limit runs (mock RPC allows), then the relay returns 401 and clears the cookies.
    const noToken = await context.request.get("/api/youtube/videos?part=snippet");
    expect(noToken.status()).toBe(401);
    expect(noToken.headers()["x-request-id"]).toMatch(REQUEST_ID_PATTERN);
    const noTokenBody = (await noToken.json()) as { error: { errors: Array<{ reason: string }> } };
    expect(noTokenBody.error.errors[0].reason).toBe("authError");
    const clearedCookies = noToken.headersArray().filter((header) => header.name.toLowerCase() === "set-cookie");
    expect(clearedCookies.some((cookie) => cookie.value.startsWith("ab_yt_token=;") && cookie.value.includes("Max-Age=0"))).toBe(true);
    expect(clearedCookies.some((cookie) => cookie.value.startsWith("ab_yt_at=;"))).toBe(true);
  });

  test("session status reads only cookie presence and DELETE clears the YouTube cookies", async ({ context }) => {
    await addMockSession(context);

    const before = await context.request.get("/api/youtube/session");
    expect(before.status()).toBe(200);
    expect(before.headers()["cache-control"]).toBe("no-store");
    expect(await before.json()).toEqual({ connected: false, savedAt: null });

    const savedAt = 1_766_000_000_000;
    await context.addCookies([
      { name: "ab_yt_token", value: "mock-provider-token", domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Lax" },
      { name: "ab_yt_at", value: String(savedAt), domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Lax" },
    ]);

    const connected = await context.request.get("/api/youtube/session");
    expect(await connected.json()).toEqual({ connected: true, savedAt });
    // The token itself is never echoed in the response.
    expect(await connected.text()).not.toContain("mock-provider-token");

    const deleted = await context.request.delete("/api/youtube/session");
    expect(deleted.status()).toBe(200);
    expect(await deleted.json()).toEqual({ ok: true });

    const after = await context.request.get("/api/youtube/session");
    expect(await after.json()).toEqual({ connected: false, savedAt: null });
  });

  test("sign-out clears Supabase auth + YouTube cookies and echoes a request id", async ({ context }) => {
    await addMockSession(context);
    await context.addCookies([
      { name: "ab_yt_token", value: "mock-provider-token", domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Lax" },
      { name: "ab_yt_at", value: "1766000000000", domain: "127.0.0.1", path: "/", httpOnly: true, sameSite: "Lax" },
    ]);

    const response = await context.request.post("/auth/signout");
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(response.headers()["x-request-id"]).toMatch(REQUEST_ID_PATTERN);
    expect(await response.json()).toEqual({ ok: true });

    const setCookies = response
      .headersArray()
      .filter((header) => header.name.toLowerCase() === "set-cookie")
      .map((header) => header.value);
    expect(setCookies.some((value) => value.startsWith("ab_yt_token=") && value.includes("Max-Age=0"))).toBe(true);
    expect(setCookies.some((value) => value.startsWith("ab_yt_at=") && value.includes("Max-Age=0"))).toBe(true);
    // Supabase clears the chunked auth cookies too.
    expect(setCookies.some((value) => value.startsWith(`${SESSION_COOKIE_NAME}=`) && (value.includes("Max-Age=0") || value.includes("Expires=Thu, 01 Jan 1970")))).toBe(true);
  });
});
