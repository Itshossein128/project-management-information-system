import { expect, test } from "@playwright/test";
import { session } from "../helpers/navigation";

test.describe("AppShellHeader responsive layout & mobile account menu", () => {
  test("mobile (<640px): single-row header, zero horizontal overflow, user popover houses preferences & sign-out", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await session(page, ["admin", "project_manager"], "fa");
    await page.goto("/projects");

    const header = page.locator("header").first();
    await expect(header).toBeVisible();

    const menuBtn = page.locator("#button-openMobileNav");
    const title = page.locator("#text-appHeaderTitle");
    const bellBtn = page.locator('[data-tour="notification-bell"]');
    const userMenuBtn = page.locator("#button-appHeaderUserMenu");

    await expect(title).toBeVisible({ timeout: 20_000 });
    await expect(menuBtn).toBeVisible();
    await expect(bellBtn).toBeVisible();
    await expect(userMenuBtn).toBeVisible();

    const screenshotDir = process.env.HEADER_SCREENSHOT_DIR;
    if (screenshotDir) {
      await page.screenshot({ path: `${screenshotDir}/mobile-fa-light-closed.png`, animations: "disabled" });
    }

    // Secondary actions must not clutter the top bar directly on mobile
    await expect(page.locator("#button-appHeaderSignOut")).toHaveCount(0);
    await expect(page.locator("#container-appPreferences")).toHaveCount(0);

    // Single-row alignment & compact height (< 72px, well under 12% of 844px viewport)
    const headerBox = await header.boundingBox();
    const menuBox = await menuBtn.boundingBox();
    const userMenuBox = await userMenuBtn.boundingBox();
    expect(headerBox).not.toBeNull();
    expect(menuBox).not.toBeNull();
    expect(userMenuBox).not.toBeNull();
    expect(headerBox!.height).toBeLessThanOrEqual(72);
    expect(Math.abs(menuBox!.y - userMenuBox!.y)).toBeLessThanOrEqual(4);

    // Touch target minimum 44x44px (WCAG 2.5.8)
    expect(menuBox!.width).toBeGreaterThanOrEqual(44);
    expect(menuBox!.height).toBeGreaterThanOrEqual(44);
    expect(userMenuBox!.width).toBeGreaterThanOrEqual(44);
    expect(userMenuBox!.height).toBeGreaterThanOrEqual(44);

    // No horizontal overflow even on ultra-narrow 360px phone
    await page.setViewportSize({ width: 360, height: 800 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    // Open mobile user popover and exercise user info, language switch, theme toggle, and sign-out
    await page.setViewportSize({ width: 390, height: 844 });
    await userMenuBtn.click();
    const popover = page.locator("#container-appHeaderUserMenu");
    await expect(popover).toBeVisible();
    await expect(popover.locator("#text-appHeaderUser")).toHaveText(
      "Navigation tester",
    );
    await expect(popover.locator("#container-appPreferences")).toBeVisible();
    if (screenshotDir) {
      await page.screenshot({ path: `${screenshotDir}/mobile-fa-light-open.png`, animations: "disabled" });
    }

    // Switch language FA -> EN -> FA inside popover
    await popover.locator("#button-language-en").click();
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await popover.locator("#button-language-fa").click();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

    // Toggle dark/light theme inside popover
    const wasDark = await page
      .locator("html")
      .evaluate((el) => el.classList.contains("dark"));
    await popover.locator("#button-themeToggle").click();
    if (wasDark) {
      await expect(page.locator("html")).not.toHaveClass(/dark/);
    } else {
      await expect(page.locator("html")).toHaveClass(/dark/);
    }
    if (screenshotDir) {
      await page.screenshot({ path: `${screenshotDir}/mobile-fa-dark-open.png`, animations: "disabled" });
    }

    // Sign out from popover
    await popover.locator("#button-appHeaderSignOut").click();
    await expect(page).toHaveURL(/\/login/);
  });

  test("desktop (>=640px): keeps inline preferences, user label, and sign-out button without mobile popover trigger", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await session(page, ["admin"], "fa");
    await page.goto("/projects");

    await expect(page.locator("#text-appHeaderTitle")).toBeVisible();
    await expect(page.locator("#button-appHeaderUserMenu")).toHaveCount(0);
    await expect(page.locator("#container-appPreferences")).toBeVisible();
    await expect(page.locator("#text-appHeaderUser")).toBeVisible();
    await expect(page.locator("#button-appHeaderSignOut")).toBeVisible();
  });
});
