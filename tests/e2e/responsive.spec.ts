import { expect, test } from "@playwright/test";
import { addMockSession, CLS_OBSERVER_SCRIPT, hasNoHorizontalOverflow, readLayoutShift } from "./helpers";

const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1440, height: 900 },
] as const;

const CLS_LIMIT = 0.1;

test.describe("Responsive layout and layout stability", () => {
  for (const viewport of VIEWPORTS) {
    test.describe(`${viewport.name} (${viewport.width}x${viewport.height})`, () => {
      test.use({ viewport: { width: viewport.width, height: viewport.height } });

      test("public pages fit without overflow and keep CLS low", async ({ page }) => {
        await page.addInitScript(CLS_OBSERVER_SCRIPT);

        await page.goto("/");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        expect(await hasNoHorizontalOverflow(page), "landing horizontal overflow").toBe(true);
        const landingCls = await readLayoutShift(page);
        expect(landingCls, `landing CLS at ${viewport.width}px`).toBeLessThan(CLS_LIMIT);

        await page.goto("/privacy");
        await expect(page.locator("h1").first()).toBeVisible();
        expect(await hasNoHorizontalOverflow(page), "privacy horizontal overflow").toBe(true);
        const legalCls = await readLayoutShift(page);
        expect(legalCls, `privacy CLS at ${viewport.width}px`).toBeLessThan(CLS_LIMIT);
      });

      test("dashboard pages fit without overflow and keep CLS low", async ({ page, context }) => {
        await addMockSession(context);
        await page.addInitScript(CLS_OBSERVER_SCRIPT);

        await page.goto("/dashboard");
        await expect(page.getByRole("heading", { name: "Live Deck" })).toBeVisible();
        await expect(page.getByRole("button", { name: "Play !airhorn: Air Horn" })).toBeVisible();
        expect(await hasNoHorizontalOverflow(page), "dashboard horizontal overflow").toBe(true);
        const dashboardCls = await readLayoutShift(page);
        expect(dashboardCls, `dashboard CLS at ${viewport.width}px`).toBeLessThan(CLS_LIMIT);

        // Exactly one of the desktop sidebar / mobile tab bar is visible at each breakpoint.
        const sidebar = page.locator("aside");
        const mobileNav = page.getByRole("navigation", { name: "Dashboard sections" });
        if (viewport.width >= 1024) {
          await expect(sidebar).toBeVisible();
          await expect(mobileNav).toBeHidden();
          const sidebarToggle = page.getByRole("button", { name: "Hide sidebar", exact: true });
          await expect(sidebarToggle).toBeVisible();
          await expect(sidebarToggle).toHaveAttribute("aria-expanded", "true");
        } else {
          await expect(sidebar).toBeHidden();
          await expect(mobileNav).toBeVisible();
          await expect(page.getByRole("button", { name: /^(Hide|Show) sidebar$/ })).toBeHidden();
        }

        await page.goto("/dashboard/points");
        await expect(page.getByRole("heading", { name: "Loyalty & leaderboard" })).toBeVisible();
        await expect(page.getByText(/Showing 1–25 of 60 viewers/)).toBeVisible();
        expect(await hasNoHorizontalOverflow(page), "points horizontal overflow").toBe(true);
        const pointsCls = await readLayoutShift(page);
        expect(pointsCls, `points CLS at ${viewport.width}px`).toBeLessThan(CLS_LIMIT);

        await page.goto("/dashboard/logs");
        await expect(page.getByRole("heading", { name: "Trigger history" })).toBeVisible();
        await expect(page.getByText(/Showing\s+25\s+of\s+\d+\s+entries/)).toBeVisible();
        expect(await hasNoHorizontalOverflow(page), "logs horizontal overflow").toBe(true);
        const logsCls = await readLayoutShift(page);
        expect(logsCls, `logs CLS at ${viewport.width}px`).toBeLessThan(CLS_LIMIT);

        await page.goto("/dashboard/bot");
        await expect(page.getByRole("heading", { name: "Messages & Timers" })).toBeVisible();
        expect(await hasNoHorizontalOverflow(page), "bot horizontal overflow").toBe(true);
        const botCls = await readLayoutShift(page);
        expect(botCls, `bot CLS at ${viewport.width}px`).toBeLessThan(CLS_LIMIT);

        // Client-side navigation: the CSS-only route fade wrapper appears and runs `route-fade`.
        await page.locator('a[href="/dashboard/commands"]:visible').first().click();
        await expect(page).toHaveURL(/\/dashboard\/commands$/);
        await expect(page.getByRole("heading", { name: "Command Manager" })).toBeVisible();
        expect(await hasNoHorizontalOverflow(page), "commands horizontal overflow").toBe(true);
        const fade = page.locator(".dashboard-route-fade");
        await expect(fade).toHaveCount(1);
        const animationName = await fade.evaluate((el) => getComputedStyle(el).animationName);
        expect(animationName).toBe("route-fade");
      });
    });
  }

  test("desktop sidebar can be hidden, persisted and shown again", async ({ page, context }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await addMockSession(context);
    await page.addInitScript(CLS_OBSERVER_SCRIPT);

    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Live Deck" })).toBeVisible();

    const sidebar = page.locator("#dashboard-sidebar");
    const shell = page.locator("main").locator("xpath=..");
    const hideButton = page.getByRole("button", { name: "Hide sidebar" });

    await expect(sidebar).toBeVisible();
    await expect(shell).toHaveCSS("padding-left", "252px");
    await expect(hideButton).toBeVisible();
    await expect(hideButton).toHaveAttribute("aria-expanded", "true");
    await expect(hideButton).toHaveAttribute("aria-controls", "dashboard-sidebar");

    await hideButton.click();
    await expect(sidebar).toBeHidden();
    await expect(shell).toHaveCSS("padding-left", "0px");
    const showButton = page.getByRole("button", { name: "Show sidebar" });
    await expect(showButton).toBeVisible();
    await expect(showButton).toHaveAttribute("aria-expanded", "false");
    expect(await hasNoHorizontalOverflow(page), "dashboard overflow with hidden sidebar").toBe(true);
    expect((await context.cookies()).find((cookie) => cookie.name === "ab_sidebar_hidden")?.value).toBe("1");

    // Reload: the server reads the preference cookie, so the sidebar starts
    // hidden without an expand-then-collapse flash.
    await page.reload();
    await expect(page.getByRole("heading", { name: "Live Deck" })).toBeVisible();
    await expect(page.locator("#dashboard-sidebar")).toBeHidden();
    await expect(page.locator("main").locator("xpath=..")).toHaveCSS("padding-left", "0px");
    const reloadCls = await readLayoutShift(page);
    expect(reloadCls, "reload CLS with remembered hidden sidebar").toBeLessThan(CLS_LIMIT);

    await page.getByRole("button", { name: "Show sidebar" }).click();
    await expect(page.locator("#dashboard-sidebar")).toBeVisible();
    await expect(page.locator("main").locator("xpath=..")).toHaveCSS("padding-left", "252px");
    expect((await context.cookies()).find((cookie) => cookie.name === "ab_sidebar_hidden")?.value).toBe("0");
  });

  test("route fade is disabled when the user prefers reduced motion", async ({ page, context }) => {
    await addMockSession(context);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Live Deck" })).toBeVisible();
    const fade = page.locator(".dashboard-route-fade");
    await expect(fade).toHaveCount(1);
    await expect
      .poll(async () => fade.evaluate((el) => getComputedStyle(el).animationName))
      .toBe("none");
  });
});
