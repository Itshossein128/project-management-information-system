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
  weather_condition: "clear",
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
    localStorage.setItem("tour_seen_daily-reports-list", "true");
  });
  await page.route(`**/api/v1/projects/${projectId}/`, (route) =>
    route.fulfill({ json: { project_id: projectId, project_name: "Test", status: "active" } }),
  );
});

test("the retired blank creation route returns to the list without a write", async ({ page }) => {
  const submitted: string[] = [];
  await page.route(`**${api}**`, async (route) => {
    if (route.request().method() === "POST") submitted.push(route.request().url());
    await route.fallback();
  });

  await page.goto(`${base}/new`);
  await expect(page).toHaveURL(base);
  await expect(page.getByTestId("daily-reports-list")).toBeVisible();
  expect(submitted).toEqual([]);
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

test("editing offline queues the changed header instead of pausing the save", async ({ page }) => {
  await page.route(`**${api}${reportId}/`, (route) => route.fulfill({ json: report }));
  await page.goto(`${base}/${reportId}/edit`);
  const notes = page.locator("textarea[name=general_notes]");
  await expect(notes).toHaveValue("Existing notes");
  await page.context().setOffline(true);
  await notes.fill("Queued header");

  await expect.poll(() => page.evaluate(async () => {
    return await new Promise<string[]>((resolve, reject) => {
      const open = indexedDB.open("ipcas-offline");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        if (!db.objectStoreNames.contains("offline_queue")) {
          db.close();
          resolve([]);
          return;
        }
        const read = db.transaction("offline_queue").objectStore("offline_queue").getAll();
        read.onerror = () => { db.close(); reject(read.error); };
        read.onsuccess = () => {
          db.close();
          resolve(read.result.filter((entry) => entry.method === "PATCH")
            .map((entry) => entry.payload.general_notes));
        };
      };
    });
  })).toEqual(["Queued header"]);
  await expect(notes).toHaveValue("Queued header");
});

test("an automatic summary redirects to its view without enabling header edits", async ({ page }) => {
  await page.route(`**${api}${reportId}/`, (route) => route.fulfill({
    json: { ...report, is_auto_summary: true },
  }));
  await page.goto(`${base}/${reportId}/edit`);
  await expect(page).toHaveURL(`${base}/${reportId}/view`);
  await expect(page.getByTestId("daily-report-save-header")).toHaveCount(0);
});

test("the IndexedDB upgrade removes only obsolete contractor entries", async ({ page }) => {
  await page.route("**/offline-upgrade-fixture", (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>Offline database fixture</title>" }),
  );
  await page.goto("/offline-upgrade-fixture");
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open("ipcas-offline", 4);
      open.onerror = () => reject(open.error);
      open.onupgradeneeded = () => {
        const db = open.result;
        const contractors = db.createObjectStore("cached_subcontractors", { keyPath: "id" });
        contractors.createIndex("project_id", "project_id");
        contractors.put({ id: "obsolete-contract", project_id: "fixture-project" });
        db.createObjectStore("offline_daily_reports", { keyPath: "local_id" })
          .put({ local_id: "draft", general_notes: "Keep me" });
        db.createObjectStore("offline_operations", { keyPath: "operation_id" })
          .put({ operation_id: "queued-edit", status: "pending" });
      };
      open.onsuccess = () => { open.result.close(); resolve(); };
    });
  });
  await page.route(`**${api}${reportId}/`, (route) => route.fulfill({ json: report }));
  await page.goto(`${base}/${reportId}/edit`);
  await expect(page.getByTestId("daily-report-form")).toBeVisible();

  await expect.poll(() => page.evaluate(async () => {
    return await new Promise((resolve, reject) => {
      const open = indexedDB.open("ipcas-offline");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction(["cached_subcontractors", "offline_daily_reports", "offline_operations"]);
        const contractors = tx.objectStore("cached_subcontractors").get("obsolete-contract");
        const draft = tx.objectStore("offline_daily_reports").get("draft");
        const operation = tx.objectStore("offline_operations").get("queued-edit");
        tx.onerror = () => { db.close(); reject(tx.error); };
        tx.oncomplete = () => {
          db.close();
          resolve({
            version: db.version,
            obsoleteEntry: Boolean(contractors.result),
            notes: draft.result?.general_notes,
            status: operation.result?.status,
          });
        };
      };
    });
  })).toEqual({ version: 5, obsoleteEntry: false, notes: "Keep me", status: "pending" });
});
