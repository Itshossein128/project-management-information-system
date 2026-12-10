/**
 * A.8.02 US1 — form-driven offline create/edit/delete, auto-sync on reconnect.
 */
import { expect, test, type Page } from "@playwright/test";
import {
  A8_02_FIXTURE,
  A802_API_BASE,
  loginAsA802User,
  unitReportPath,
} from "../fixtures/a8-02-offline-reconnect";
import {
  assertNoSecrets,
  attachV2TrafficObserver,
  matchOperationEvidence,
  readIndependentServerState,
  readQueueEvidence,
  scenarioContext,
} from "../helpers/a8-02-offline-evidence";
import { markToursSeen } from "../helpers/tour";

test.describe("A.8.02 US1 — offline reconnect auto-sync", () => {
  test.setTimeout(240_000);

  test("queues ≥10 form ops offline and matches v2 + server after reconnect", async ({
    page,
    context,
  }) => {
    await markToursSeen(
      page,
      "department-mechanical",
      "unit-report-activities",
      "unit-report-measurement-error",
    );
    const login = await loginAsA802User(page, "registrar");
    const accessToken = login.access;
    const ctx = scenarioContext("us1");
    const traffic = attachV2TrafficObserver(page);

    await page.goto(unitReportPath("us1"));
    await expect(page.getByTestId("unit-report-sections-tabs")).toBeVisible({
      timeout: 60_000,
    });
    await expect(
      page.getByTestId("unit-activity-row").getByText(A8_02_FIXTURE.control.activityLabel),
    ).toBeVisible();
    await page.getByTestId("unit-section-tab-labor").click();
    await expect(page.getByText(A8_02_FIXTURE.control.laborLabel).first()).toBeVisible();
    await page.getByTestId("unit-section-tab-materials").click();
    await expect(page.getByText(A8_02_FIXTURE.control.materialLabel).first()).toBeVisible();

    await context.setOffline(true);

    // 1 — header notes
    await page.getByTestId("unit-report-general-notes").fill("A802-US1-NOTES");
    await page.getByTestId("unit-report-save-btn").click();
    await expect.poll(async () => countPendingOps(page)).toBeGreaterThanOrEqual(1);

    await page.getByTestId("unit-section-tab-activities").click();
    await createActivityRow(page, "A802-US1-ACTIVITY");

    // 2–3 — create two labor rows
    await page.getByTestId("unit-section-tab-labor").click();
    await createLaborRow(page, "A802-US1-LABOR-A", "3");
    await createLaborRow(page, "A802-US1-LABOR-B", "2");

    // 4 — edit first created labor (not control)
    const laborARow = page.locator('[data-testid^="unit-labor-row-"]').filter({
      hasText: "A802-US1-LABOR-A",
    });
    await expect(laborARow).toBeVisible();
    await laborARow.getByRole("button", { name: /ویرایش|Edit/i }).click();
    await page.locator("#input-unitLaborPresentCount").fill("5");
    await page.getByTestId("save-unit-labor-row-button").click();
    await expect(page.getByTestId("unit-labor-row-form")).toHaveCount(0);

    // 5 — delete second labor
    const laborBRow = page.locator('[data-testid^="unit-labor-row-"]').filter({
      hasText: "A802-US1-LABOR-B",
    });
    await laborBRow.getByRole("button", { name: /حذف|Delete/i }).click();
    await expect(
      page.locator('[data-testid^="unit-labor-row-"]').filter({ hasText: "A802-US1-LABOR-B" }),
    ).toHaveCount(0);

    // 6–7 — create two materials
    await page.getByTestId("unit-section-tab-materials").click();
    await createMaterialRow(page, {
      description: "A802-US1-MAT-A",
      quantity: "4",
      docRef: "WH-US1-A",
    });
    await createMaterialRow(page, {
      description: "A802-US1-MAT-B",
      quantity: "2",
      docRef: "WH-US1-B",
    });

    // 8 — edit material A
    const matA = page.locator('[data-testid^="unit-material-row-"]').filter({
      hasText: "A802-US1-MAT-A",
    });
    await matA.getByRole("button", { name: /ویرایش|Edit/i }).click();
    await page.locator("#input-unitMaterialQuantity").fill("6");
    await page.getByTestId("save-unit-material-row").click();
    await expect(page.getByTestId("unit-material-row-form")).toHaveCount(0);

    // 9 — delete material B
    const matB = page.locator('[data-testid^="unit-material-row-"]').filter({
      hasText: "A802-US1-MAT-B",
    });
    await matB.getByRole("button", { name: /حذف|Delete/i }).click();
    await expect(
      page.locator('[data-testid^="unit-material-row-"]').filter({ hasText: "A802-US1-MAT-B" }),
    ).toHaveCount(0);

    // Add more independent labor and material operations to the batch.
    await page.getByTestId("unit-section-tab-labor").click();
    await createLaborRow(page, "A802-US1-LABOR-C", "1");
    await createLaborRow(page, "A802-US1-LABOR-D", "4");
    await createLaborRow(page, "A802-US1-LABOR-E", "2");
    await createLaborRow(page, "A802-US1-LABOR-F", "3");
    await page.getByTestId("unit-section-tab-materials").click();
    await createMaterialRow(page, {
      description: "A802-US1-MAT-C",
      quantity: "3",
      docRef: "WH-US1-C",
    });
    await createMaterialRow(page, {
      description: "A802-US1-MAT-D",
      quantity: "7",
      docRef: "WH-US1-D",
    });

    const pendingBefore = await readQueueEvidence(page);
    const trackedIds = pendingBefore
      .filter((op) => op.status === "pending" || op.status === "syncing")
      .map((op) => op.operation_id);
    expect(trackedIds.length).toBeGreaterThanOrEqual(10);
    assertNoSecrets(pendingBefore);

    // Zero error page while offline
    await expect(page.getByTestId("unit-report-sections-tabs")).toBeVisible();
    await expect(page.locator("text=/Something went wrong|Application Error/i")).toHaveCount(0);

    // Reconnect without reload / manual sync
    await context.setOffline(false);

    await expect
      .poll(
        async () => {
          const queue = await readQueueEvidence(page);
          return queue.filter((op) => op.status === "pending" || op.status === "syncing").length;
        },
        { timeout: 120_000 },
      )
      .toBe(0);

    const queueAfter = await readQueueEvidence(page);
    const server = await readIndependentServerState(page, accessToken, "us1");
    const header = await page.request.get(
      `${A802_API_BASE}/v1/projects/${A8_02_FIXTURE.projectId}/units/${A8_02_FIXTURE.unit}/daily-reports/${A8_02_FIXTURE.scenarios.us1.reportId}/`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    expect(header.ok()).toBeTruthy();
    expect((await header.json()).notes).toBe("A802-US1-NOTES");
    assertNoSecrets({ queueAfter, traffic: traffic.entries, server });

    const serverLabels = [
      ...server.activities.map((r) => String(r.label ?? "")),
      ...server.labor.map((r) => String(r.label ?? "")),
      ...server.materials.map((r) => String(r.label ?? "")),
    ];

    // Control row must remain on the independent server read (SC-002).
    expect(serverLabels).toContain(A8_02_FIXTURE.control.activityLabel);
    expect(serverLabels).toContain(A8_02_FIXTURE.control.laborLabel);
    expect(serverLabels).toContain(A8_02_FIXTURE.control.materialLabel);

    const activity = server.activities.find((row) => row.label === "A802-US1-ACTIVITY");
    expect(activity).toBeDefined();
    expect(Number(activity?.quantity)).toBe(2);
    expect(Number(server.labor.find((row) => row.label === "A802-US1-LABOR-A")?.quantity)).toBe(5);
    expect(Number(server.materials.find((row) => row.label === "A802-US1-MAT-A")?.quantity)).toBe(6);
    expect(serverLabels).toContain("A802-US1-LABOR-A");
    expect(serverLabels).not.toContain("A802-US1-LABOR-B");
    expect(serverLabels).toContain("A802-US1-MAT-A");
    expect(serverLabels).not.toContain("A802-US1-MAT-B");
    let matched = 0;
    for (const operationId of trackedIds) {
      const queueRow = queueAfter.find((q) => q.operation_id === operationId);
      expect(queueRow, `missing queue row ${operationId}`).toBeTruthy();
      expect(queueRow!.status, `queue status for ${operationId}`).toBe("synced");

      const evidence = matchOperationEvidence({
        ctx,
        operationId,
        traffic: traffic.entries,
        queue: queueAfter,
        serverLabels,
      });
      expect(evidence.v2Outcome, `v2 outcome for ${operationId}`).toBe("success");
      matched += 1;
      assertNoSecrets(evidence);
    }
    expect(matched).toBe(trackedIds.length);

    // Still on the unit report — no error page, no forced reload away
    expect(page.url()).toContain(unitReportPath("us1").split("?")[0]!);
    await expect(page.getByTestId("unit-report-sections-tabs")).toBeVisible();
    await expect(page.locator("text=/Something went wrong|Application Error/i")).toHaveCount(0);

    // Post-reload persistence check (SC-002 / FR-002): synced notes & rows remain without duplication
    await page.reload();
    await expect(page.getByTestId("unit-report-sections-tabs")).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByTestId("unit-report-general-notes")).toHaveValue("A802-US1-NOTES");
    await page.getByTestId("unit-section-tab-activities").click();
    await expect(
      page.getByTestId("unit-activity-row").filter({ hasText: "A802-US1-ACTIVITY" }),
    ).toHaveCount(1);
    await expect(
      page.getByTestId("unit-activity-row").filter({ hasText: A8_02_FIXTURE.control.activityLabel }),
    ).toHaveCount(1);
    await page.getByTestId("unit-section-tab-labor").click();
    await expect(
      page.locator('[data-testid^="unit-labor-row-"]').filter({ hasText: "A802-US1-LABOR-A" }),
    ).toHaveCount(1);
    await expect(
      page.locator('[data-testid^="unit-labor-row-"]').filter({ hasText: "A802-US1-LABOR-B" }),
    ).toHaveCount(0);
    await expect(
      page.locator('[data-testid^="unit-labor-row-"]').filter({ hasText: A8_02_FIXTURE.control.laborLabel }),
    ).toHaveCount(1);
    await page.getByTestId("unit-section-tab-materials").click();
    await expect(
      page.locator('[data-testid^="unit-material-row-"]').filter({ hasText: "A802-US1-MAT-A" }),
    ).toHaveCount(1);
    await expect(
      page.locator('[data-testid^="unit-material-row-"]').filter({ hasText: "A802-US1-MAT-B" }),
    ).toHaveCount(0);
    await expect(
      page
        .locator('[data-testid^="unit-material-row-"]')
        .filter({ hasText: A8_02_FIXTURE.control.materialLabel }),
    ).toHaveCount(1);

    traffic.dispose();
  });
});

async function countPendingOps(page: Page): Promise<number> {
  const queue = await readQueueEvidence(page);
  return queue.filter((op) => op.status === "pending" || op.status === "syncing").length;
}

async function setCreatableValue(page: Page, name: string, value: string) {
  const plainInput = page.locator(`#input-${name}`);
  if ((await plainInput.count()) > 0 && (await plainInput.isVisible())) {
    await plainInput.fill(value);
    return;
  }
  await page.locator(`#select-${name}`).click();
  await page.locator(`#input-${name}Search`).fill(value);
  const addBtn = page.locator(`#button-${name}AddCustom`);
  await expect(addBtn).toBeEnabled({ timeout: 5_000 });
  await addBtn.click();
}

async function createLaborRow(page: Page, jobTitle: string, present: string) {
  await page.getByTestId("add-unit-labor-row-button").click();
  await expect(page.getByTestId("unit-labor-row-form")).toBeVisible();
  await setCreatableValue(page, "unitLaborJobTitle", jobTitle);
  await page.locator("#input-unitLaborPresentCount").fill(present);
  await page.getByTestId("save-unit-labor-row-button").click();
  await expect(page.getByTestId("unit-labor-row-form")).toHaveCount(0, { timeout: 15_000 });
  await expect(
    page.locator('[data-testid^="unit-labor-row-"]').filter({ hasText: jobTitle }),
  ).toBeVisible({ timeout: 15_000 });
}

async function createMaterialRow(
  page: Page,
  opts: { description: string; quantity: string; docRef: string },
) {
  await page.getByTestId("add-unit-material-row").click();
  await expect(page.getByTestId("unit-material-row-form")).toBeVisible();
  // default transaction_type is receipt
  await page.locator("#input-unitMaterialDescription").fill(opts.description);
  await page.locator("#input-unitMaterialQuantity").fill(opts.quantity);
  await page.locator("#input-unitMaterialUnit").fill("kg");
  await page.locator("#input-unitMaterialWarehouseDocumentReference").fill(opts.docRef);
  await page.getByTestId("save-unit-material-row").click();
  await expect(page.getByTestId("unit-material-row-form")).toHaveCount(0, { timeout: 15_000 });
  await expect(
    page.locator('[data-testid^="unit-material-row-"]').filter({ hasText: opts.description }),
  ).toBeVisible({ timeout: 15_000 });
}

async function createActivityRow(page: Page, description: string) {
  await expect(page.getByTestId("unit-activity-row-form")).toBeVisible();
  await page.locator("#select-unitActivityRef").click();
  await page.locator("#input-unitActivityRefSearch").fill("ACT-A802");
  const option = page.locator(`#option-unitActivityRef-${A8_02_FIXTURE.activityId}`);
  await option.click();
  await page.locator("#input-unitActivityDescription").fill(description);
  await page.locator("#input-unitActivityCrewName").fill("US1-CREW");
  await page.locator("#input-unitActivityQuantity").fill("2");
  await page.locator("#select-unitActivityContractor").click();
  await page.locator("#input-unitActivityContractorSearch").fill("A802");
  const contractorOpt = page.locator(`#option-unitActivityContractor-${A8_02_FIXTURE.stakeholderId}`);
  await contractorOpt.click();
  await page.getByTestId("save-unit-activity-row-btn").click();
  await expect(
    page.getByTestId("unit-activity-row").filter({ hasText: description }),
  ).toBeVisible({ timeout: 15_000 });
}

async function laborRowServerOrClientId(
  row: ReturnType<Page["locator"]>,
): Promise<string> {
  return row.evaluate((el) => {
    const edit = el.querySelector('[id^="button-editUnitLabor-"]');
    return edit?.id?.replace("button-editUnitLabor-", "") ?? "";
  });
}

async function materialRowId(row: ReturnType<Page["locator"]>): Promise<string> {
  return row.evaluate((el) => {
    const testId = el.getAttribute("data-testid") ?? "";
    return testId.replace("unit-material-row-", "");
  });
}
