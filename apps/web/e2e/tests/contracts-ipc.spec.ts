/**
 * FLOW: Contracts list and navigation (Sprint 8)
 * MODULE: Contracts & IPC
 * ROLES: admin (project_manager)
 */

import { expect, test } from "@playwright/test";
import { E2E_USERS, getE2ECredentials, loginAs } from "../helpers/auth";
import { createProjectViaApi } from "../helpers/project";
import { markToursSeen } from "../helpers/tour";

const API_BASE = "http://127.0.0.1:8000/api/v1";

test.describe("Contracts — Sprint 8 smoke", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("tour_seen_project-contracts", "true"));
    await loginAs(page, E2E_USERS.admin);
  });

  test("contracts list page loads from project navigation", async ({ page }) => {
    const base = await createProjectViaApi(page);
    await page.goto(`${base}/overview`);
    await page.locator(`a[href="${base}/contracts"]`).first().click();
    await expect(page).toHaveURL(`${base}/contracts`);
    await expect(page.getByRole("heading", { name: "قراردادها" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("tab", { name: "قراردادها" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "صدور موقت" })).toBeVisible();
  });

  test("new contract form route renders", async ({ page }) => {
    const base = await createProjectViaApi(page);
    await page.goto(`${base}/contracts/new`);
    await expect(page.getByRole("heading", { name: "قرارداد جدید" })).toBeVisible({
      timeout: 15_000,
    });
  });

  for (const detail of ["contract", "IPC"] as const) {
    test(`${detail} details render after the loading state`, async ({ page }) => {
      const base = await createProjectViaApi(page);
      const { access } = await getE2ECredentials(page, E2E_USERS.admin);
      const headers = { Authorization: `Bearer ${access}` };
      const contractNumber = "E2E-HOOK-ORDER";
      const createdContract = await page.request.post(`${API_BASE}${base}/contracts/`, {
        headers,
        data: {
          contract_number: contractNumber,
          contract_type: "subcontract",
          counterparty: "Regression contractor",
          original_amount: "1000000",
        },
      });
      expect(createdContract.status(), await createdContract.text()).toBe(201);
      const contract = await createdContract.json() as { id: string };

      let detailPath = `${base}/contracts/${contract.id}`;
      let heading = contractNumber;
      if (detail === "IPC") {
        const createdIPC = await page.request.post(`${API_BASE}${base}/ipcs/`, {
          headers,
          data: { contract_id: contract.id, period_start: "2026-05-01", period_end: "2026-05-31" },
        });
        expect(createdIPC.status(), await createdIPC.text()).toBe(201);
        const ipc = await createdIPC.json() as { id: string; ipc_number: number };
        detailPath = `${base}/ipcs/${ipc.id}`;
        heading = `صدور موقت #${ipc.ipc_number}`;
      }

      await markToursSeen(page, "project-contract-detail", "project-ipc-detail");
      const detailURL = `${API_BASE}${detailPath}/`;
      let releaseResponse!: () => void;
      const responseAllowed = new Promise<void>((resolve) => { releaseResponse = resolve; });
      await page.route(detailURL, async (route) => {
        if (route.request().method() === "GET") await responseAllowed;
        await route.continue();
      });
      const requested = page.waitForRequest(
        (request) => request.method() === "GET" && request.url() === detailURL,
      );
      try {
        await page.goto(detailPath);
        await requested;
        await expect(page.locator('main [data-slot="skeleton"]').first()).toBeVisible();
      } finally {
        releaseResponse();
      }

      await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
      await expect(page.getByRole("button", {
        name: detail === "IPC" ? "بازخوانی از پیشرفت" : "صدور موقت جدید",
        exact: true,
      })).toBeEnabled();
    });
  }
});
