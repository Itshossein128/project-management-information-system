import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { session, visit } from "../helpers/navigation";

test.skip(({ offline }) => Boolean(offline), "Requires the local web server");

for (const language of ["fa", "en"] as const) {
  test(`${language} project directory preserves deep links and exports only selected projects`, async ({ page }) => {
    await session(page, ["admin"], language);
    const project = {
      project_id: "one", project_code: "PRJ-001", project_name: 'آفتاب, "شرق"',
      employer: "=literal", status: "active", start_date: "2026-01-03",
      planned_finish_date: null, contract_amount: "128000", currency: "IRR",
    };
    await page.route("**/api/v1/projects/?*", route => route.fulfill({ json: {
      count: 22, previous: "first", next: null,
      results: [project, { ...project, project_id: "two", project_code: "PRJ-002", project_name: "Other" }],
    }}));
    await page.route("**/api/v1/portfolio/summary/", route => route.fulfill({ json: {
      totals: { project_count: 22 }, totals_by_currency: {
        IRR: { total_budget: 125000000000, total_actual: 51230 },
        USD: { total_budget: 430, total_actual: 25 },
      },
    }}));
    await visit(page, "/projects?page=2", language);
    const summary = page.getByTestId("portfolio-summary");
    await expect(summary).toContainText("USD");
    await expect(summary).toContainText("IRR");
    await expect(page).toHaveURL(/page=2/);
    await page.getByRole("checkbox", { name: /آفتاب/ }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: /CSV/ }).click();
    const csv = await readFile(await (await download).path(), "utf8");
    expect(csv).toContain('"آفتاب, ""شرق"""');
    expect(csv).toContain("'=literal");
    expect(csv).not.toContain("PRJ-002");
    const search = page.locator("#project-search");
    await search.fill("PRJ");
    await expect(page).toHaveURL(/search=PRJ/);
    await expect(page).not.toHaveURL(/page=2/);
    await expect(page.getByRole("button", { name: /CSV/ })).toHaveCount(0);
    await page.getByRole("button", { name: /پاک کردن جستجو|Clear search/ }).click();
    await expect(search).toHaveValue("");
    await expect(search).toBeFocused();
    await expect(page).not.toHaveURL(/search=/);
  });
}

test("short RTL auth screens keep the controls separate and password readable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto("/login");
  await expect(page.locator("#login-phone")).toBeEnabled();
  await page.locator("#button-language-fa").click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("#login-phone")).toHaveCSS("direction", "ltr");
  const password = page.locator("#login-password");
  await password.fill("sample");
  const toggle = page.locator("#button-togglePasswordVisibility-login-password");
  await toggle.click();
  await expect(password).toHaveAttribute("type", "text");
  const field = (await password.boundingBox())!;
  expect((await toggle.boundingBox())!.x).toBeGreaterThan(field.x + field.width / 2);
  await page.locator('a[href="/register"]').click();
  await expect(page.locator("#reg-phone")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const header = (await page.locator("#container-appPreferences").boundingBox())!;
  expect((await page.locator("main h1").boundingBox())!.y).toBeGreaterThan(header.y + header.height);
});
