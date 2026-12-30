import { expect, test } from "@playwright/test";

test("mobile report list waits for data and downloads a PDF without navigating", async ({ page, baseURL }) => {
  const projectId = "00000000-0000-4000-8000-000000000001";
  const user = { id: "1", first_name: "Test", last_name: "Admin", full_name:"Test Admin", roles: ["admin"], is_superuser: true };
  await page.setViewportSize({ width: 320, height: 640 });
  await page.context().addCookies([{ url: baseURL!, name: "auth_token", value: "test" }]);
  await page.addInitScript((profile) => {
    localStorage.setItem("auth_access_token", "test");
    localStorage.setItem("auth_user", JSON.stringify(profile));
    localStorage.setItem("app-language", "en");
    localStorage.setItem("tour_seen_daily-reports-list", "true");
  }, user);

  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route((url) => url.pathname.startsWith("/api/"), async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/daily-reports/1/pdf/")) {
      return route.fulfill({ contentType: "application/pdf", body: "%PDF-1.4" });
    }
    if (path.endsWith("/daily-reports/")) {
      await pending;
      const report = { report_id: "1", report_date: "2026-10-25", status: "draft", site_status: "active", site_status_label: "Active" };
      return route.fulfill({ json: { results: [report], count: 21 } });
    }
    if (path.endsWith("/auth/profile/")) return route.fulfill({ json: user });
    if (path.endsWith("/members/")) return route.fulfill({ json: [] });
    if (path.endsWith("/permissions/")) {
      return route.fulfill({ json: { permissions: [], effective: { view_reports: true, edit_reports: true } } });
    }
    const project = { project_id: projectId, project_name: "Test", status: "active" };
    if (path.endsWith("/projects/")) return route.fulfill({ json: { results: [project], count: 1 } });
    if (path.endsWith(`/${projectId}/`)) return route.fulfill({ json: project });
    return route.fulfill({ json: { results: [], count: 0 } });
  });

  const path = `/projects/${projectId}/daily-reports`;
  await page.goto(path, { waitUntil: "domcontentloaded" });
  const list = page.getByTestId("daily-reports-list");
  await expect(list.locator("svg.construction-site")).toBeVisible();
  await expect(list.locator("[data-tour=dr-list-stats] [data-slot=skeleton]")).toHaveCount(4);
  release();
  const row = page.getByTestId("daily-report-row-1");
  await expect(row).toBeVisible();
  await expect(list.locator("svg.construction-site")).toHaveCount(0);
  await expect(list.getByText(/Status counts cover this page/)).toBeVisible();
  expect(await row.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  const download = page.waitForEvent("download");
  await row.getByRole("button", { name: /PDF/ }).click();
  expect((await download).suggestedFilename()).toBe("daily-report.pdf");
  await expect(page).toHaveURL(path);
});
