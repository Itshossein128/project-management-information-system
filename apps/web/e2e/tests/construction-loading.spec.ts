import { expect, test } from "@playwright/test";

test("the setup drawing follows the pending request and reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => localStorage.setItem("app-theme", "dark"));
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/auth/setup/status/", async (route) => {
    await pending;
    await route.fulfill({ json: { needs_setup: true, requires_setup_token: false } });
  });
  await page.goto("/setup", { waitUntil: "domcontentloaded" });
  const scene = page.getByRole("status").locator("svg.construction-site");
  await expect(scene).toBeVisible();
  await expect(scene).toHaveAttribute("aria-hidden", "true");
  await expect.poll(() => scene.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => scene.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  await expect(scene).toBeInViewport({ ratio: 1 });
  release();
  await expect(page.getByTestId("setup-submit-btn")).toBeVisible();
  await expect(scene).toHaveCount(0);
});

test("sign-in keeps the button label and restores the control on failure", async ({ page }) => {
  await page.route("**/auth/setup/status/", (route) => route.fulfill({ json: { needs_setup: false } }));
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/auth/login/", async (route) => {
    await pending;
    await route.fulfill({ status: 401, json: { detail: "Invalid credentials" } });
  });
  await page.goto("/login");
  const submit = page.getByTestId("login-submit-btn");
  await expect(submit).toBeEnabled();
  await page.getByTestId("login-phone-input").fill("preview");
  await page.getByTestId("login-password-input").fill("preview");
  await submit.click();
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveAttribute("aria-busy", "true");
  await expect(submit).toHaveAccessibleName(/.+/);
  await expect(submit.locator(".loading-bays")).toBeVisible();
  release();
  await expect(page.getByTestId("login-global-error")).toBeVisible();
  await expect(submit).toBeEnabled();
  await expect(submit.locator(".loading-bays")).toHaveCount(0);
});
