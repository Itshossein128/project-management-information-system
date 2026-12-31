/**
 * Driver.js product tours: auto-start gating, step navigation, translated copy,
 * and the procurement/alerts steps that explain fast-track requisitions.
 */
import { expect, test, type Page } from "@playwright/test";
import { E2E_USERS, getE2ECredentials, loginAs } from "../helpers/auth";
import { createProjectViaApi, reportApproverHeaders } from "../helpers/project";
import {
  goToNextStep,
  goToPreviousStep,
  markToursSeen,
  readCurrentStep,
  readSeenFlag,
  startTourFromButton,
  tourPopover,
  walkTourToEnd,
} from "../helpers/tour";

/** Every tour reachable on a project with no seeded domain data. */
const TOURS = [
  { id: "procurement-list", path: "procurement" },
  { id: "procurement-new", path: "procurement/new" },
  { id: "procurement-blocks", path: "procurement/blocks" },
  { id: "procurement-inventory", path: "procurement/inventory" },
  { id: "procurement-transfers", path: "procurement/transfers" },
  { id: "procurement-officer", path: "procurement/officer" },
  { id: "procurement-reports", path: "procurement/reports" },
  { id: "project-alerts", path: "alerts" },
  { id: "project-manpower", path: "manpower" },
  { id: "project-costs", path: "costs" },
  { id: "project-contracts", path: "contracts" },
  { id: "project-contract-detail", path: "contracts/mock-contract-id" },
  { id: "project-ipc-detail", path: "ipcs/mock-ipc-id" },
  { id: "project-overview", path: "overview" },
  { id: "project-wbs", path: "wbs" },
  { id: "project-activities", path: "activities" },
  { id: "project-schedule-gantt", path: "schedule/gantt" },
  { id: "project-settings", path: "settings" },
  { id: "project-members", path: "settings/members" },
  { id: "access-history", path: "settings/access-history" },
  { id: "project-execution-locations", path: "execution-locations" },
  { id: "project-weather", path: "weather" },
  { id: "project-barriers", path: "barriers" },
  { id: "project-subcontractors", path: "subcontractors" },
  { id: "project-subcontractor-detail", path: "subcontractors/mock-sub-id" },
  { id: "project-stakeholders", path: "stakeholders" },
  { id: "project-data-hub", path: "" },
  { id: "business-users", path: "users" },
  { id: "business-job-positions", path: "job-positions" },
] as const;

const GLOBAL_TOURS = [
  { id: "delivery-plan", path: "/delivery-plan" },
  { id: "project-list", path: "/projects" },
  { id: "project-create-wizard", path: "/projects/new" },
  { id: "hr-hub", path: "/hr" },
  { id: "hr-users", path: "/hr/users" },
  { id: "hr-job-positions", path: "/hr/job-positions" },
  { id: "settings-roles", path: "/settings/roles" },
  { id: "settings-org-refs", path: "/settings/org-refs" },
  { id: "settings-templates", path: "/settings/templates" },
] as const;

/** An untranslated step renders the raw i18n key instead of a sentence. */
const RAW_I18N_KEY = /^tour\.[A-Za-z]/;

test.describe("Product tours", () => {
  test.setTimeout(120_000);

  let projectBase: string;
  let session: { access: string; refresh: string; user: string };

  // Log in once for the whole file: /auth/login/ is rate limited, and one call
  // per test is enough to trip it.
  test.beforeAll(async ({ browser }) => {
    const page = await browser.newPage();
    await loginAs(page, E2E_USERS.admin);
    session = await page.evaluate(() => ({
      access: localStorage.getItem("auth_access_token")!,
      refresh: localStorage.getItem("auth_refresh_token")!,
      user: localStorage.getItem("auth_user")!,
    }));
    projectBase = await createProjectViaApi(page);
    await page.close();
  });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript((s: typeof session) => {
      localStorage.setItem("auth_access_token", s.access);
      localStorage.setItem("auth_refresh_token", s.refresh);
      localStorage.setItem("auth_user", s.user);
      document.cookie = `auth_token=${encodeURIComponent(s.access)}; path=/; max-age=${7 * 24 * 60 * 60}; SameSite=Lax`;
    }, session);

    await page.route(/\/api\/v1\/projects\/[^\/]+\/contracts\/mock-contract-id\//, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "mock-contract-id",
          contract_number: "CNT-101",
          counterparty: "Acme Contracting",
          contract_type: "main",
          status: "active",
          effective_amount: 500000000,
          gross_amount: 500000000,
          items: [],
          change_orders: [],
        }),
      });
    });

    await page.route(/\/api\/v1\/projects\/[^\/]+\/ipcs\/mock-ipc-id\//, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "mock-ipc-id",
          ipc_number: "101",
          contract_number: "CNT-101",
          status: "draft",
          gross_amount: 150000000,
          deductions_total: 15000000,
          net_amount: 135000000,
          items: [],
          deductions: [],
        }),
      });
    });

    await page.route(/\/api\/v1\/projects\/[^\/]+\/subcontractors\/mock-sub-id\//, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "mock-sub-id",
          company_name: "Acme Subcontractor",
          discipline: "Civil",
          status: "active",
          risk_flag: false,
          risk_reasons: [],
          performance_history: [],
          warnings: [],
          recent_activities: [],
          financial_status: {
            contract_amount: 0,
            total_invoiced: 0,
            total_paid: 0,
            outstanding: 0,
            advance_paid: 0,
            advance_recovered: 0,
          },
        }),
      });
    });
  });

  async function openTour(page: Page, tour: { id: string; path: string }, isGlobal = false) {
    await markToursSeen(page, tour.id);
    const url = isGlobal ? tour.path : tour.path ? `${projectBase}/${tour.path}` : projectBase;
    await page.goto(url);
    await startTourFromButton(page);
  }

  for (const tour of TOURS) {
    test(`${tour.id} tour plays through every step with translated copy`, async ({ page }) => {
      await openTour(page, tour);
      const steps = await walkTourToEnd(page);

      expect(steps.length).toBeGreaterThan(0);
      expect(steps.map((s) => s.index)).toEqual(
        steps.map((_, i) => i + 1),
      );

      for (const step of steps) {
        expect(step.title, `step ${step.index} title`).not.toBe("");
        expect(step.description, `step ${step.index} description`).not.toBe("");
        // A missing fa.json/en.json entry surfaces as the literal key.
        expect(step.title, `step ${step.index} title is untranslated`).not.toMatch(RAW_I18N_KEY);
        expect(step.description, `step ${step.index} description is untranslated`).not.toMatch(
          RAW_I18N_KEY,
        );
        // useProductTour drops steps whose element is missing, so every step
        // that does render must be anchored to a real data-tour element.
        expect(step.target, `step ${step.index} highlighted no data-tour element`).not.toBeNull();
      }

      // Distinct steps should not repeat the same anchor or the same wording.
      const targets = steps.map((s) => s.target);
      expect(new Set(targets).size, `duplicate anchors: ${targets.join(", ")}`).toBe(targets.length);
      const titles = steps.map((s) => s.title);
      expect(new Set(titles).size, `duplicate titles: ${titles.join(", ")}`).toBe(titles.length);
    });
  }

  for (const tour of GLOBAL_TOURS) {
    test(`${tour.id} global tour plays through every step with translated copy`, async ({ page }) => {
      await openTour(page, tour, true);
      const steps = await walkTourToEnd(page);

      expect(steps.length).toBeGreaterThan(0);
      for (const step of steps) {
        expect(step.title, `step ${step.index} title`).not.toBe("");
        expect(step.description, `step ${step.index} description`).not.toBe("");
        expect(step.title, `step ${step.index} title is untranslated`).not.toMatch(RAW_I18N_KEY);
        expect(step.description, `step ${step.index} description is untranslated`).not.toMatch(
          RAW_I18N_KEY,
        );
        expect(step.target, `step ${step.index} highlighted no data-tour element`).not.toBeNull();
      }
    });
  }

  test("a tour auto-starts on the first visit and never again after it is dismissed", async ({
    page,
  }) => {
    // Each test gets a fresh context, so no tour has been marked seen yet.
    await page.goto(`${projectBase}/procurement`);

    // useProductTour polls for its first target for up to ~6s before giving up.
    await expect(tourPopover(page)).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => readSeenFlag(page, "procurement-list")).toBe("true");

    await page.locator(".driver-popover-close-btn").click();
    await expect(tourPopover(page)).toHaveCount(0);

    // Same page again: the flag is now set, so nothing should pop up.
    await page.goto(`${projectBase}/procurement`);
    await expect(page.getByTestId("product-tour-button")).toBeVisible();
    await page.waitForTimeout(7_000);
    await expect(tourPopover(page)).toHaveCount(0);
  });

  test("dismissing a tour immediately still stops it replaying later", async ({ page }) => {
    // Closing during driver's entry animation used to lose the seen flag,
    // because driver skips onDestroyed until the animation commits its step.
    await page.goto(`${projectBase}/procurement/blocks`);
    await expect(tourPopover(page)).toBeVisible({ timeout: 15_000 });
    await page.locator(".driver-popover-close-btn").click();
    await expect(tourPopover(page)).toHaveCount(0);
    await expect.poll(() => readSeenFlag(page, "procurement-blocks")).toBe("true");

    await page.goto(`${projectBase}/procurement/blocks`);
    await expect(page.getByTestId("product-tour-button")).toBeVisible();
    await page.waitForTimeout(7_000);
    await expect(tourPopover(page)).toHaveCount(0);
  });

  test("the help button replays a tour that was already dismissed", async ({ page }) => {
    await markToursSeen(page, "procurement-new");
    await page.goto(`${projectBase}/procurement/new`);
    await expect(page.getByTestId("product-tour-button")).toBeVisible();
    await expect(tourPopover(page)).toHaveCount(0);

    await startTourFromButton(page);
    await expect(tourPopover(page)).toBeVisible();
  });

  test("next and previous move between steps without losing content", async ({ page }) => {
    await openTour(page, { id: "procurement-new", path: "procurement/new" });

    const first = await readCurrentStep(page);
    expect(first.index).toBe(1);
    expect(first.total).toBeGreaterThan(1);

    await goToNextStep(page, 2, first.total);
    const second = await readCurrentStep(page);
    expect(second.title).not.toBe(first.title);
    expect(second.target).not.toBe(first.target);

    await goToPreviousStep(page, 1, first.total);
    const backAgain = await readCurrentStep(page);
    expect(backAgain.title).toBe(first.title);
    expect(backAgain.target).toBe(first.target);
  });

  test("steps whose anchor is not rendered are skipped instead of showing an empty popover", async ({
    page,
  }) => {
    // This project has no requisitions, so the row-actions step has no anchor.
    await openTour(page, { id: "procurement-list", path: "procurement" });
    const steps = await walkTourToEnd(page);
    const targets = steps.map((s) => s.target);

    expect(targets).toContain("list-filters");
    expect(targets).not.toContain("requisition-row-actions");
  });

  test("the requisitions tour points at the bell where fast-track alerts arrive", async ({
    page,
  }) => {
    await openTour(page, { id: "procurement-list", path: "procurement" });
    const steps = await walkTourToEnd(page);

    const bellStep = steps.find((s) => s.target === "notification-bell");
    expect(bellStep, "procurement list tour never highlights the notification bell").toBeDefined();
    expect(bellStep!.description).toMatch(/فورس‌ماژور|fast-track/i);
  });

  test("the alert centre tour opens the rules tab while it explains the rules", async ({ page }) => {
    await openTour(page, { id: "project-alerts", path: "alerts" });

    // The rules table is only mounted once the tour switches tabs for us.
    await expect(page.getByRole("button", { name: /افزودن قانون هشدار/ })).toHaveCount(0);

    const steps = await walkTourToEnd(page);
    const targets = steps.map((s) => s.target);
    expect(targets).toContain("alerts-rules-tab");
    expect(targets).toContain("notification-bell");

    await expect(page.getByRole("button", { name: /افزودن قانون هشدار/ })).toBeVisible();
  });

  test("each tour records its own seen flag independently", async ({ page }) => {
    await markToursSeen(page, "procurement-blocks");
    await page.goto(`${projectBase}/procurement/blocks`);
    await startTourFromButton(page);
    await walkTourToEnd(page);

    await expect.poll(() => readSeenFlag(page, "procurement-blocks")).toBe("true");
    expect(await readSeenFlag(page, "procurement-transfers")).toBeNull();
  });

  test("project-stakeholders tour walks all 12 steps interactively with tab switching and respects confidentiality", async ({
    page,
    browser,
  }) => {
    const apiBase = "http://127.0.0.1:8000/api/v1";
    const projectId = projectBase.split("/").pop()!;
    const adminCreds = await getE2ECredentials(page, E2E_USERS.admin);
    const adminHeaders = { Authorization: `Bearer ${adminCreds.access}` };

    // Grant export_stakeholders to admin so all 12 anchors mount.
    const grantRes = await page.request.post(
      `${apiBase}/projects/${projectId}/members/${adminCreds.user.id}/permissions/`,
      {
        headers: adminHeaders,
        data: { permission_codename: "export_stakeholders", is_granted: true },
      },
    );
    expect(grantRes.ok(), await grantRes.text()).toBeTruthy();

    await markToursSeen(page, "project-stakeholders");
    await page.goto(`${projectBase}/stakeholders`);
    await expect(page.getByTestId("stakeholders-page")).toBeVisible();
    await expect(page.getByTestId("export-stakeholders-xlsx")).toBeVisible();

    await startTourFromButton(page);
    const fullSteps = await walkTourToEnd(page);
    const fullTargets = fullSteps.map((s) => s.target);

    expect(fullTargets).toEqual([
      "stakeholders-header",
      "stakeholders-export",
      "stakeholders-kpi",
      "stakeholders-tab-role-status",
      "stakeholders-tab-coverage",
      "stakeholders-tab-completeness",
      "stakeholders-tab-matrix",
      "stakeholders-filters",
      "stakeholders-table",
      "stakeholders-comm-plans",
      "stakeholders-form-identity",
      "stakeholders-form-owner",
    ]);
    // Step 7 switched the analytics panel to the Influence-Interest Matrix tab.
    await expect(page.getByTestId("panel-r05-matrix")).toBeVisible();

    // Restricted member without export_stakeholders or view_sensitive_contacts
    // must never see the confidential export or contact-coverage tour steps.
    await reportApproverHeaders(page, projectId);
    const approverCreds = await getE2ECredentials(page, E2E_USERS.approver);
    for (const permission_codename of ["view_sensitive_contacts", "export_stakeholders"]) {
      const denyRes = await page.request.post(
        `${apiBase}/projects/${projectId}/members/${approverCreds.user.id}/permissions/`,
        {
          headers: adminHeaders,
          data: { permission_codename, is_granted: false },
        },
      );
      expect(denyRes.ok(), await denyRes.text()).toBeTruthy();
    }

    // Use a fresh page so the beforeEach admin addInitScript does not override auth.
    const restrictedPage = await browser.newPage();
    try {
      await loginAs(restrictedPage, E2E_USERS.approver);
      await restrictedPage.addInitScript(() => localStorage.setItem("app-language", "en"));
      await markToursSeen(restrictedPage, "project-stakeholders");
      await restrictedPage.goto(`${projectBase}/stakeholders`);
      await expect(restrictedPage.getByTestId("stakeholders-page")).toBeVisible();

      await startTourFromButton(restrictedPage);
      const restrictedSteps = await walkTourToEnd(restrictedPage);
      const restrictedTargets = restrictedSteps.map((s) => s.target);

      expect(restrictedTargets).not.toContain("stakeholders-export");
      expect(restrictedTargets).not.toContain("stakeholders-tab-coverage");
      expect(restrictedTargets).toEqual([
        "stakeholders-header",
        "stakeholders-kpi",
        "stakeholders-tab-role-status",
        "stakeholders-tab-completeness",
        "stakeholders-tab-matrix",
        "stakeholders-filters",
        "stakeholders-table",
        "stakeholders-comm-plans",
        "stakeholders-form-identity",
        "stakeholders-form-owner",
      ]);
      for (const step of restrictedSteps) {
        expect(step.title).not.toMatch(RAW_I18N_KEY);
        expect(step.description).not.toMatch(RAW_I18N_KEY);
      }
      await expect(restrictedPage.getByTestId("panel-r05-matrix")).toBeVisible();
    } finally {
      await restrictedPage.close();
    }
  });
});
