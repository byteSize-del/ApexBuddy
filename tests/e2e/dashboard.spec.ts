import { expect, test, type Page } from "@playwright/test";
import { addMockSession, hasNoHorizontalOverflow, patchMockProfile } from "./helpers";
import { MOCK_SUPABASE_URL, mockViewerTotals } from "./mock-supabase";

const REST_PREFIX = `${MOCK_SUPABASE_URL}/rest/v1/`;

function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

function trackRestRequests(page: Page): string[] {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith(REST_PREFIX)) requests.push(request.url());
  });
  return requests;
}

test.describe("Dashboard flows (mocked Supabase)", () => {
  test.beforeEach(async ({ context }) => {
    await addMockSession(context);
  });

  test("Live Deck boots with profile + commands and hides disabled pads", async ({ page }) => {
    const rest = trackRestRequests(page);
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Live Deck" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Play !airhorn: Air Horn" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Play !bruh: Bruh" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Play !drum/ })).toHaveCount(0);
    await expect(page.getByText("ApexBuddy Test Channel").first()).toBeVisible();

    // Boot only needs one profiles read and one commands read.
    expect(rest.filter((url) => url.includes("/rest/v1/profiles"))).toHaveLength(1);
    expect(rest.filter((url) => url.includes("/rest/v1/commands"))).toHaveLength(1);

    // Heavy ListenerCard is replaced by the compact Auto-listen toggle persisted in localStorage.
    await expect(page.getByRole("heading", { name: "YouTube Live Listener" })).toHaveCount(0);
    const autoToggle = page.getByRole("switch", { name: "Auto-start YouTube live chat listener" });
    await expect(autoToggle).toHaveAttribute("aria-checked", "true");
    await autoToggle.click();
    await expect(autoToggle).toHaveAttribute("aria-checked", "false");
    await expect(page.getByText("Auto-listen paused")).toHaveCount(0); // mock has no YT token yet
    await page.reload();
    await expect(page.getByRole("switch", { name: "Auto-start YouTube live chat listener" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  test("activity log search is debounced, server-side, and resettable", async ({ page }) => {
    const rest = trackRestRequests(page);
    await page.goto("/dashboard/logs");
    await expect(page.getByRole("heading", { name: "Trigger history" })).toBeVisible();
    await expect(page.getByText(/Showing\s+25\s+of\s+\d+\s+entries/)).toBeVisible();

    const tableRows = page.locator("table tbody tr");
    await expect(tableRows).toHaveCount(25);
    await expect(tableRows.first()).toContainText("Night Owl");
    await expect(tableRows.first()).toContainText("!airhorn");

    const searchInput = page.getByLabel("Search trigger log");
    await searchInput.fill("night");

    await expect(page.getByText(/Showing\s+6\s+of\s+6\s+matching entries/)).toBeVisible();
    await expect(tableRows).toHaveCount(6);
    for (let i = 0; i < 6; i += 1) {
      await expect(tableRows.nth(i)).toContainText("Night Owl");
    }

    const searchRequests = rest.filter((url) => url.includes("/rest/v1/trigger_logs") && url.includes("ilike"));
    expect(searchRequests).toHaveLength(1);
    const searchParams = new URL(searchRequests[0]).searchParams;
    expect(searchParams.get("or")).toBe("(command_trigger.ilike.%night%,triggered_by.ilike.%night%)");
    expect(searchParams.get("limit")).toBe("25");
    expect(searchParams.get("offset")).toBe("0");

    // A search with no matches shows the filtered empty state.
    await searchInput.fill("zzzz");
    await expect(page.getByRole("heading", { name: "No entries match those filters" })).toBeVisible();
    expect(rest.filter((url) => url.includes("/rest/v1/trigger_logs") && url.includes("ilike"))).toHaveLength(2);

    await page.getByRole("button", { name: "Reset filters" }).first().click();
    await expect(page.getByText(/Showing\s+25\s+of\s+\d+\s+entries/)).toBeVisible();
    await expect(tableRows).toHaveCount(25);
  });

  test("points page paginates and searches on the server with whole-table stats", async ({ page }) => {
    const rest = trackRestRequests(page);
    const totals = mockViewerTotals();
    expect(totals.viewer_count).toBe(60);

    await page.goto("/dashboard/points");
    await expect(page.getByRole("heading", { name: "Loyalty & leaderboard" })).toBeVisible();
    await expect(page.getByText("Showing 1–25 of 60 viewers")).toBeVisible();
    await expect(page.getByText("Page 1 / 3")).toBeVisible();

    // Whole-table stats come from viewer_points_stats() (migration 0004), not the 25-row page.
    await expect(page.locator(".panel", { hasText: "Viewers tracked" }).first()).toContainText("60");
    await expect(page.locator(".panel", { hasText: "Points in circulation" }).first()).toContainText(
      formatNumber(totals.total_points),
    );
    await expect(page.locator(".panel", { hasText: "Total earned" }).first()).toContainText(
      formatNumber(totals.total_earned),
    );
    await expect(page.locator(".panel", { hasText: "Total spent" }).first()).toContainText(
      formatNumber(totals.total_spent),
    );
    await expect(page.getByText("Totals cover this page only", { exact: false })).toHaveCount(0);

    // Dedicated top-10 leaderboard is independent from the paginated table.
    await expect(page.getByText("Top 10", { exact: true })).toBeVisible();
    const leaderboardItems = page.locator("ol li");
    await expect(leaderboardItems).toHaveCount(10);
    await expect(leaderboardItems.first()).toContainText("Night Owl");
    await expect(leaderboardItems.first()).toContainText("5,750");

    const tableRows = page.locator("table tbody tr");
    await expect(tableRows).toHaveCount(25);
    await expect(tableRows.first().locator("td").first()).toHaveText("1");
    await expect(tableRows.first()).toContainText("Night Owl");
    await expect(tableRows.first()).toContainText("5,750");
    await expect(tableRows.nth(24).locator("td").first()).toHaveText("25");
    await expect(tableRows.nth(24)).toContainText("Viewer 25");

    // Page 1 request: exactly 25 rows from Postgres + stats RPC + leaderboard query in parallel.
    const listRequests = () =>
      rest.filter((url) => url.includes("/rest/v1/viewer_points") && url.includes("select="));
    const initialList = listRequests().find((url) => new URL(url).searchParams.get("limit") === "25");
    expect(initialList, "range(0, 24) request").toBeTruthy();
    expect(new URL(initialList!).searchParams.get("offset")).toBe("0");
    expect(initialList!).toContain("points.desc");
    expect(initialList!).toContain("display_name.asc");
    expect(rest.some((url) => url.includes("/rpc/viewer_points_stats"))).toBe(true);
    expect(
      listRequests().some(
        (url) => new URL(url).searchParams.get("limit") === "10" && new URL(url).searchParams.get("points") === "gt.0",
      ),
    ).toBe(true);
    expect(listRequests().some((url) => new URL(url).searchParams.get("limit") === "1000")).toBe(false);

    // Page 2: Next sends offset=25&limit=25 and shows absolute ranks.
    await page.getByRole("button", { name: "Next page of viewers" }).click();
    await expect(page.getByText("Showing 26–50 of 60 viewers")).toBeVisible();
    await expect(page.getByText("Page 2 / 3")).toBeVisible();
    await expect(page.getByRole("button", { name: "Previous page of viewers" })).toBeEnabled();
    expect(
      listRequests().some((url) => {
        const params = new URL(url).searchParams;
        return params.get("offset") === "25" && params.get("limit") === "25";
      }),
    ).toBe(true);
    await expect(tableRows).toHaveCount(25);
    await expect(tableRows.first().locator("td").first()).toHaveText("26");
    await expect(tableRows.first()).toContainText("Viewer 26");

    // Last page clamps to remaining rows and disables Next.
    await page.getByRole("button", { name: "Next page of viewers" }).click();
    await expect(page.getByText("Showing 51–60 of 60 viewers")).toBeVisible();
    await expect(page.getByText("Page 3 / 3")).toBeVisible();
    await expect(tableRows).toHaveCount(10);
    await expect(tableRows.first().locator("td").first()).toHaveText("51");
    await expect(page.getByRole("button", { name: "Next page of viewers" })).toBeDisabled();
    await page.getByRole("button", { name: "Previous page of viewers" }).click();
    await expect(page.getByText("Showing 26–50 of 60 viewers")).toBeVisible();

    // Debounced search: reset to page 1, one request with the sanitized or-filter and limit=25.
    const searchInput = page.getByLabel("Search viewers");
    await searchInput.pressSequentially("night", { delay: 40 });
    await expect(page.getByText("Showing 1–2 of 2 matching “night”")).toBeVisible();
    await expect(page.getByText("Page 1 / 1")).toBeVisible();
    await expect(tableRows).toHaveCount(2);
    await expect(tableRows.first().locator("td").first()).toHaveText("—");
    await expect(tableRows.first()).toContainText("Night Owl");
    await expect(tableRows.nth(1).locator("td").first()).toHaveText("—");
    await expect(tableRows.nth(1)).toContainText("Night Shift");

    const searchRequests = rest.filter(
      (url) => url.includes("/rest/v1/viewer_points") && new URL(url).searchParams.has("or"),
    );
    expect(searchRequests).toHaveLength(1);
    const searchParams = new URL(searchRequests[0]).searchParams;
    expect(searchParams.get("or")).toBe("(display_name.ilike.%night%,viewer_key.ilike.%night%)");
    expect(searchParams.get("limit")).toBe("25");
    expect(searchParams.get("offset")).toBe("0");

    // Sanitization neutralizes PostgREST wildcards/separators before they reach the query:
    // "night_owl)*,(" becomes the phrase "night owl", which still matches Night Owl.
    await searchInput.fill("night_owl)*,(");
    await expect(page.getByText("Showing 1–1 of 1 matching “night_owl)*,(”")).toBeVisible();
    await expect(tableRows).toHaveCount(1);
    await expect(tableRows.first()).toContainText("Night Owl");
    const sanitizedRequests = rest.filter(
      (url) => url.includes("/rest/v1/viewer_points") && new URL(url).searchParams.has("or"),
    );
    expect(sanitizedRequests).toHaveLength(2);
    expect(new URL(sanitizedRequests[1]).searchParams.get("or")).toBe(
      "(display_name.ilike.%night owl%,viewer_key.ilike.%night owl%)",
    );

    // A search with no matches shows the empty state.
    await searchInput.fill("zzzz");
    await expect(page.getByText(/No viewers match “zzzz”/)).toBeVisible();
    await expect(searchInput).toHaveValue("zzzz");

    // Empty state → clear search restores the full viewer list.
    await page.getByRole("button", { name: "Clear search", exact: true }).click();
    await expect(page.getByText("Showing 1–25 of 60 viewers")).toBeVisible();
    await expect(searchInput).toHaveValue("");
    await expect(tableRows.first().locator("td").first()).toHaveText("1");
    await expect(tableRows.first()).toContainText("Night Owl");
  });

  test("channel avatar loads in top bar and sidebar from CSP-allowed ggpht, on mobile too, with initials fallback", async ({
    page,
    request,
  }) => {
    const avatarUrl = "https://yt3.ggpht.com/e2e-test/channel-avatar.svg";
    const brokenUrl = "https://yt3.ggpht.com/e2e-test/missing-avatar.svg";
    await patchMockProfile(request, { yt_channel_avatar: avatarUrl });
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.route("https://yt3.ggpht.com/**", async (route) => {
        if (route.request().url() === avatarUrl) {
          await route.fulfill({
            status: 200,
            contentType: "image/svg+xml",
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#00e5a0"/></svg>',
          });
        } else {
          await route.fulfill({ status: 404, contentType: "text/plain", body: "not found" });
        }
      });

      await page.goto("/dashboard");
      await expect(page.getByRole("heading", { name: "Live Deck" })).toBeVisible();

      const headerAvatar = page.locator('header img[data-channel-avatar="image"]');
      const sidebarAvatar = page.locator('#dashboard-sidebar img[data-channel-avatar="image"]');
      await expect(headerAvatar).toHaveAttribute("src", avatarUrl);
      await expect(sidebarAvatar).toHaveAttribute("src", avatarUrl);
      await expect
        .poll(() => headerAvatar.evaluate((img) => (img as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0);
      await expect
        .poll(() => sidebarAvatar.evaluate((img) => (img as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0);

      // Phones still show the channel avatar in the top bar (32px box), with no overflow.
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(headerAvatar).toBeVisible();
      await expect(headerAvatar.locator("xpath=..")).toHaveCSS("width", "32px");
      await expect(page.locator("#dashboard-sidebar")).toBeHidden();
      expect(await hasNoHorizontalOverflow(page), "dashboard overflow with mobile avatar").toBe(true);

      // Broken CDN URL → same-size initials fallback (no empty/broken circle).
      await page.setViewportSize({ width: 1440, height: 900 });
      await patchMockProfile(request, { yt_channel_avatar: brokenUrl });
      await page.reload();
      await expect(page.getByRole("heading", { name: "Live Deck" })).toBeVisible();
      await expect(page.locator('header [data-channel-avatar="initials"]')).toHaveText("AT");
      await expect(page.locator("header img")).toHaveCount(0);
    } finally {
      await patchMockProfile(request, { yt_channel_avatar: null });
    }
  });

  test("adjust modal matches viewers from the leaderboard and refreshes stats + rows", async ({ page }) => {
    await page.goto("/dashboard/points");
    await expect(page.getByText("Showing 1–25 of 60 viewers")).toBeVisible();

    await page.getByRole("button", { name: "Adjust points", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Adjust viewer points" })).toBeVisible();

    // Night Owl is on both page 1 and the leaderboard; the hint proves the merged `knownViewers` list.
    await page.locator("#points-adjust-name").fill("Night Owl");
    await expect(page.getByText("Matches existing viewer Night Owl (5,750 pts).")).toBeVisible();
    await page.locator("#points-adjust-amount").fill("250");
    await page.locator('button[form="points-adjust-form"]').click();

    await expect(page.getByRole("heading", { name: "Adjust viewer points" })).toHaveCount(0);
    await expect(page.getByRole("status")).toContainText("Added 250 pts to Night Owl — new balance 6,000 pts.");

    // pointsVersion bumps → debounced refresh reloads the page, stats, and leaderboard.
    const tableRows = page.locator("table tbody tr");
    await expect(tableRows.first()).toContainText("6,000");
    await expect(page.locator("ol li").first()).toContainText("6,000");
    await expect(page.locator(".panel", { hasText: "Points in circulation" }).first()).toContainText(
      formatNumber(mockViewerTotals().total_points + 250),
    );
  });

  test("chat bot page supports starter presets for text commands and timed messages", async ({ page }) => {
    await page.goto("/dashboard/bot");
    await expect(page.getByRole("heading", { name: "Messages & Timers" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Live preview" })).toBeVisible();
    await expect(page.getByText(/\[ApexBuddy\] NightOwl redeemed !airhorn/)).toBeVisible();

    await page.getByRole("tab", { name: /Text Commands/ }).click();
    await page.getByRole("button", { name: "!discord" }).click();
    await expect(page.getByRole("heading", { name: "New text command" })).toBeVisible();
    await page.locator('button[form="chat-command-form"]').click();
    await expect(page.getByRole("heading", { name: "New text command" })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Text Commands (1)" })).toBeVisible();
    await expect(page.getByText("Join our Discord:", { exact: false }).first()).toBeVisible();

    await page.getByRole("tab", { name: /Timed Messages/ }).click();
    await page.getByRole("button", { name: "Discord reminder" }).click();
    await expect(page.getByRole("heading", { name: "New timed message" })).toBeVisible();
    await page.locator('button[form="chat-timer-form"]').click();
    await expect(page.getByRole("heading", { name: "New timed message" })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Timed Messages (1)" })).toBeVisible();
    await expect(page.getByText("10m AND 5 chats")).toBeVisible();
  });
});
