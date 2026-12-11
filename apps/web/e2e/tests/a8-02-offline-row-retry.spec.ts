/**
 * A.8.02 US2 — one invalid row among nine valid ops; targeted retry + supersedes.
 */
import { expect, test, type Page } from "@playwright/test";
import {
  A8_02_FIXTURE,
  loginAsA802User,
  unitReportPath,
} from "../fixtures/a8-02-offline-reconnect";
import {
  assertNoSecrets,
  attachV2TrafficObserver,
  readIndependentServerState,
  readQueueEvidence,
  scenarioContext,
} from "../helpers/a8-02-offline-evidence";
import { markToursSeen } from "../helpers/tour";

test.describe("A.8.02 US2 — offline row retry", () => {
  test.setTimeout(240_000);

  test("9 success + 1 fail; same-content keeps id; fix supersedes; no success resend", async ({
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
    const ctx = scenarioContext("us2");
    const traffic = attachV2TrafficObserver(page);

    await page.goto(unitReportPath("us2"));
    await expect(page.getByTestId("unit-report-sections-tabs")).toBeVisible({
      timeout: 60_000,
    });
    await context.setOffline(true);

    // Snapshot seed
    await page.getByTestId("unit-report-general-notes").fill("A802-US2-BASE");
    await page.getByTestId("unit-report-save-btn").click();
    await expect.poll(async () => (await readQueueEvidence(page)).length).toBeGreaterThan(0);
    const afterNotes = await readQueueEvidence(page);
    const notesOpId = afterNotes[afterNotes.length - 1]?.operation_id;

    // Invalid material FIRST (quantity -1) so it precedes later valid ops.
    await page.getByTestId("unit-section-tab-materials").click();
    await page.getByTestId("add-unit-material-row").click();
    await expect(page.getByTestId("unit-material-row-form")).toBeVisible();
    await page.locator("#input-unitMaterialDescription").fill("A802-US2-BAD-MAT");
    await page.locator("#input-unitMaterialQuantity").fill("-1");
    await page.locator("#input-unitMaterialUnit").fill("kg");
    await page.locator("#input-unitMaterialWarehouseDocumentReference").fill("WH-US2-BAD");
    await page.getByTestId("save-unit-material-row").click();
    await expect(page.getByText("A802-US2-BAD-MAT")).toBeVisible({ timeout: 15_000 });

    const afterBad = await readQueueEvidence(page);
    const badOp = [...afterBad]
      .reverse()
      .find(
        (op) =>
          op.target_type === "materials" &&
          op.operation_kind === "create" &&
          op.status === "pending",
      );
    expect(badOp, "queued invalid material").toBeTruthy();
    const badOperationId = badOp!.operation_id;
    const badClientId = badOp!.client_id ?? "";

    // Nine independent valid ops after the invalid row.
    await page.getByTestId("unit-section-tab-labor").click();
    for (const title of ["A802-US2-L1", "A802-US2-L2", "A802-US2-L3", "A802-US2-L4"]) {
      await createLaborRow(page, title, "1");
    }

    await page.getByTestId("unit-section-tab-materials").click();
    for (const [desc, doc] of [
      ["A802-US2-M1", "WH-US2-M1"],
      ["A802-US2-M2", "WH-US2-M2"],
      ["A802-US2-M3", "WH-US2-M3"],
      ["A802-US2-M4", "WH-US2-M4"],
    ] as const) {
      await createMaterialRow(page, { description: desc, quantity: "2", docRef: doc });
    }

    await page.getByTestId("unit-section-tab-labor").click();
    await createLaborRow(page, "A802-US2-L5", "2");

    await page.getByTestId("unit-report-general-notes").fill("A802-US2-NOTES-FINAL");
    await page.getByTestId("unit-report-save-btn").click();

    const queued = await readQueueEvidence(page);
    const pending = queued.filter((op) => op.status === "pending" || op.status === "syncing");
    expect(pending.length).toBeGreaterThanOrEqual(10);
    const badPending = pending.find((op) => op.operation_id === badOperationId);
    expect(badPending).toBeTruthy();
    const validPending = pending.filter((op) => op.operation_id !== badOperationId);
    expect(validPending.length).toBeGreaterThanOrEqual(9);
    assertNoSecrets({ ctx, pending, badOperationId, notesOpId });

    await context.setOffline(false);

    await expect
      .poll(
        async () => {
          const q = await readQueueEvidence(page);
          return q.filter((op) => op.status === "pending" || op.status === "syncing").length;
        },
        { timeout: 120_000 },
      )
      .toBe(0);

    const afterSync = await readQueueEvidence(page);
    const failed = afterSync.filter((op) => op.status === "failed");
    const synced = afterSync.filter((op) => op.status === "synced");
    expect(failed.some((op) => op.operation_id === badOperationId)).toBe(true);
    expect(failed.filter((op) => op.operation_id === badOperationId)).toHaveLength(1);
    expect(failed.every((op) => op.operation_id === badOperationId || op.error_code)).toBe(true);
    // Exactly one intentional material failure; ignore unrelated validation noise.
    expect(failed.filter((op) => op.target_type === "materials")).toHaveLength(1);
    expect(synced.length).toBeGreaterThanOrEqual(9);

    const initialResults = traffic.entries.flatMap((e) => e.responseResults);
    const successIds = new Set(
      initialResults.filter((r) => r.outcome === "success").map((r) => r.operation_id),
    );
    expect(successIds.size).toBeGreaterThanOrEqual(9);
    expect(successIds.has(badOperationId)).toBe(false);
    expect(
      initialResults.some(
        (r) =>
          r.operation_id === badOperationId &&
          (r.outcome === "validation_error" || r.outcome === "conflict"),
      ),
    ).toBe(true);

    const server = await readIndependentServerState(page, accessToken, "us2");
    expect(server.materials.map((m) => m.label)).not.toContain("A802-US2-BAD-MAT");
    expect(server.labor.map((l) => l.label)).toEqual(
      expect.arrayContaining(["A802-US2-L1", "A802-US2-L2", "A802-US2-L3", "A802-US2-L4"]),
    );
    assertNoSecrets({ afterSync, server });

    // --- Same-content retry keeps operation_id; only that op is resent ---
    await page.getByTestId("unit-section-tab-materials").click();
    const badRow = page.locator('[data-testid^="unit-material-row-"]').filter({
      hasText: "A802-US2-BAD-MAT",
    });
    await expect(badRow.getByTestId("unit-row-retry-btn")).toBeVisible();

    const trafficBeforeSame = traffic.entries.length;
    await badRow.getByTestId("unit-row-retry-btn").click();

    await expect
      .poll(async () => {
        const q = await readQueueEvidence(page);
        return q.find((op) => op.operation_id === badOperationId)?.status ?? "";
      }, { timeout: 60_000 })
      .toBe("failed");

    const afterSame = await readQueueEvidence(page);
    expect(afterSame.find((op) => op.operation_id === badOperationId)?.operation_id).toBe(
      badOperationId,
    );
    expect(
      afterSame.find((op) => op.operation_id === badOperationId)?.supersedes_operation_id ?? null,
    ).toBeNull();

    await expect.poll(() => traffic.entries
      .slice(trafficBeforeSame)
      .flatMap((entry) => entry.requestOperationIds), { timeout: 60_000 })
      .toEqual([badOperationId]);

    // --- Fix quantity offline (row has no server id yet), then retry online ---
    await context.setOffline(true);
    const rowId = badClientId || (await materialRowId(badRow));
    await page.getByTestId(`edit-unit-material-row-${rowId}`).click();
    await expect(page.getByTestId("unit-material-row-form")).toBeVisible();
    await page.locator("#input-unitMaterialQuantity").fill("3.0000");
    await page.locator("#input-unitMaterialWarehouseDocumentReference").fill("WH-US2-BAD-FIXED");
    await page.getByTestId("save-unit-material-row").click();
    await expect(page.getByTestId("unit-material-row-form")).toHaveCount(0);

    const retryBtn = badRow.getByTestId("unit-row-retry-btn");
    await expect(retryBtn).toBeVisible({ timeout: 15_000 });
    expect((await readQueueEvidence(page)).filter((op) => op.client_id === rowId))
      .toEqual([expect.objectContaining({ operation_id: badOperationId, status: "failed" })]);

    await context.setOffline(false);
    const trafficBeforeFix = traffic.entries.length;
    await retryBtn.click();

    await expect
      .poll(
        async () => {
          const q = await readQueueEvidence(page);
          const superseding = q.find((op) => op.supersedes_operation_id === badOperationId);
          return superseding?.status ?? "";
        },
        { timeout: 60_000 },
      )
      .toBe("synced");

    const afterFix = await readQueueEvidence(page);
    const superseding = afterFix.find((op) => op.supersedes_operation_id === badOperationId);
    expect(superseding).toBeTruthy();
    expect(superseding!.operation_id).not.toBe(badOperationId);

    const fixPosted = traffic.entries
      .slice(trafficBeforeFix)
      .flatMap((e) => e.requestOperationIds);
    expect(fixPosted).toContain(superseding!.operation_id);
    for (const sid of successIds) {
      expect(fixPosted).not.toContain(sid);
    }

    const serverAfter = await readIndependentServerState(page, accessToken, "us2");
    expect(serverAfter.materials.map((m) => m.label)).toContain("A802-US2-BAD-MAT");
    assertNoSecrets({ afterFix, fixPosted, serverAfter, ctx });

    // Post-reload persistence check (SC-003): retried corrected row & earlier successes persist cleanly
    await page.reload();
    await expect(page.getByTestId("unit-report-sections-tabs")).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByTestId("unit-report-general-notes")).toHaveValue("A802-US2-NOTES-FINAL");
    await page.getByTestId("unit-section-tab-materials").click();
    const persistedFixedMat = page
      .locator('[data-testid^="unit-material-row-"]')
      .filter({ hasText: "A802-US2-BAD-MAT" });
    await expect(persistedFixedMat).toHaveCount(1);
    await expect(persistedFixedMat.getByTestId("unit-row-retry-btn")).toHaveCount(0);
    await expect(
      page.locator('[data-testid^="unit-material-row-"]').filter({ hasText: "A802-US2-M1" }),
    ).toHaveCount(1);
    await page.getByTestId("unit-section-tab-labor").click();
    await expect(
      page.locator('[data-testid^="unit-labor-row-"]').filter({ hasText: "A802-US2-L1" }),
    ).toHaveCount(1);
    await expect(
      page.locator('[data-testid^="unit-labor-row-"]').filter({ hasText: "A802-US2-L5" }),
    ).toHaveCount(1);

    traffic.dispose();
  });
});

async function setCreatableValue(page: Page, name: string, value: string) {
  const plainInput = page.locator(`#input-${name}`);
  if ((await plainInput.count()) > 0 && (await plainInput.isVisible())) {
    await plainInput.fill(value);
    return;
  }
  await page.locator(`#select-${name}`).click();
  await page.locator(`#input-${name}Search`).fill(value);
  await expect(page.locator(`#button-${name}AddCustom`)).toBeEnabled({ timeout: 5_000 });
  await page.locator(`#button-${name}AddCustom`).click();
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
  if (await option.count()) {
    await option.click();
  } else {
    await page.getByRole("option").first().click();
  }
  await page.locator("#input-unitActivityDescription").fill(description);
  await page.locator("#input-unitActivityCrewName").fill("US2-CREW");
  await page.locator("#select-unitActivityContractor").click();
  await page.locator("#input-unitActivityContractorSearch").fill("A802");
  const contractorOpt = page.locator(
    `#option-unitActivityContractor-${A8_02_FIXTURE.stakeholderId}`,
  );
  if (await contractorOpt.count()) {
    await contractorOpt.click();
  } else {
    await page.getByRole("option").first().click();
  }
  await page.getByTestId("save-unit-activity-row-btn").click();
  await expect(
    page.getByTestId("unit-activity-row").filter({ hasText: description }),
  ).toBeVisible({ timeout: 15_000 });
}

async function materialRowId(row: ReturnType<Page["locator"]>): Promise<string> {
  return row.evaluate((el) => {
    const testId = el.getAttribute("data-testid") ?? "";
    return testId.replace("unit-material-row-", "");
  });
}
