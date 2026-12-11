import { expect, test } from "@playwright/test";
import { session } from "../helpers/navigation";

const projectId = "11111111-1111-4111-8111-111111111111";
const reportId = "22222222-2222-4222-8222-222222222222";
const base = `/projects/${projectId}/daily-reports`;
const api = `/api/v1${base}/`;
const report = {
  report_id: reportId,
  report_date: "1405/09/20",
  status: "draft",
  shift: "full",
  site_status: "active",
  weather_condition: "sunny",
  general_notes: "Existing notes",
  activities: [],
  labor: [],
  equipment: [],
  materials: [],
  concrete_logs: [],
  labor_camp: [],
  incidents: [],
};

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name === "pwa-offline", "Exercises guarded online saves");
  await session(page, ["admin"]);
  await page.addInitScript(() => {
    localStorage.setItem("tour_seen_project-daily-report-form", "true");
  });
  await page.route(`**/api/v1/projects/${projectId}/`, (route) =>
    route.fulfill({ json: { project_id: projectId, project_name: "Test", status: "active" } }),
  );
});

test("creating a report requires an explicit save and sends only one POST", async ({ page }) => {
  const submitted: string[] = [];
  await page.route(`**${api}`, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const { general_notes } = route.request().postDataJSON();
    submitted.push(general_notes);
    await route.fulfill({ status: 201, json: { ...report, general_notes } });
  });
  await page.route(`**${api}${reportId}/`, (route) =>
    route.fulfill({ json: { ...report, general_notes: submitted[0] } }),
  );

  await page.goto(`${base}/new`);
  await page.clock.install();
  await page.locator("textarea[name=general_notes]").fill("First draft");
  await page.clock.fastForward(2_000);
  expect(submitted).toEqual([]);

  await page.getByTestId("daily-report-save-header").click();
  await expect(page).toHaveURL(`${base}/${reportId}/edit`);
  expect(submitted).toEqual(["First draft"]);
});

test("an edit made during autosave is saved next rather than replaced by the response", async ({ page }) => {
  const submitted: string[] = [];
  let server = { ...report };
  let releaseFirst!: () => void;
  const firstResponse = new Promise<void>((resolve) => { releaseFirst = resolve; });

  await page.route(`**${api}${reportId}/`, async (route) => {
    if (route.request().method() === "PATCH") {
      const { general_notes } = route.request().postDataJSON();
      submitted.push(general_notes);
      if (submitted.length === 1) await firstResponse;
      server = { ...server, general_notes };
    }
    await route.fulfill({ json: server });
  });

  await page.goto(`${base}/${reportId}/edit`);
  const notes = page.locator("textarea[name=general_notes]");
  try {
    await expect(notes).toHaveValue("Existing notes");
    await notes.fill("First edit");
    await expect.poll(() => submitted).toEqual(["First edit"]);
    await notes.fill("Second edit");
    await expect(page.getByTestId("daily-report-save-header")).toBeDisabled();
  } finally {
    releaseFirst();
  }
  await expect.poll(() => submitted).toEqual(["First edit", "Second edit"]);
  await expect(notes).toHaveValue("Second edit");
  await expect(page.getByTestId("daily-report-save-header")).toBeEnabled();
});

test("an unavailable report does not render a blank editable form", async ({ page }) => {
  await page.route(`**${api}${reportId}/`, (route) =>
    route.fulfill({ status: 404, json: { detail: "Not found" } }),
  );
  await page.goto(`${base}/${reportId}/edit`);
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("daily-report-save-header")).toHaveCount(0);
});

test("the labor-camp picker reads a paginated contractors response from the shared cache", async ({ page }) => {
  await page.route(`**${api}${reportId}/`, (route) => route.fulfill({ json: report }));
  const stakeholderRequests: string[] = [];
  await page.route(`**/api/v1/projects/${projectId}/stakeholders/**`, (route) => {
    stakeholderRequests.push(route.request().url());
    return route.fulfill({ json: { results: [{ id: "stakeholder-1", name: "Test contractor" }] } });
  });

  await page.goto(`${base}/${reportId}/edit`);
  await expect(page.getByTestId("daily-report-form")).toBeVisible();
  await expect.poll(() => stakeholderRequests.length).toBeGreaterThan(0);
  await page.getByTestId("report-tab-labor_camp").click();
  await page.getByTestId("grid-add-row-btn").click();
  await expect(
    page.getByTestId("labor-camp-contractor-select").locator('option[value="stakeholder-1"]'),
  ).toHaveText("Test contractor");
});
