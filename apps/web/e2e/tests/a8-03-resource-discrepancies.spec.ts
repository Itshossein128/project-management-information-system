/**
 * A.8.03 — Resource Discrepancies, Duplicate Records, Zero-vs-Unknown Semantics,
 * and Changed-Source Integrity (US1–US4 real-stack bilingual E2E acceptance, T040).
 */

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { E2E_USERS, loginAs } from "../helpers/auth";
import {
  createActivityViaApi,
  createProjectViaApi,
  createRootWbs,
} from "../helpers/project";
import { markToursSeen } from "../helpers/tour";

const API_BASE = "http://127.0.0.1:8000/api";

const actorFixture = `
import os
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from master_data.models import OrganizationUnit, ProjectMember, ProjectMemberPermissionOverride, Unit
from project_templates.models import ProjectReportingConfiguration, ProjectTemplate
from projects.models import Project

project = Project.objects.get(pk=os.environ["A803_FIXTURE_PROJECT"])
assert project.project_code.lower().startswith("s3-") and project.employer == "E2E Employer", "Only Playwright projects may receive fixture actors"
own, _ = OrganizationUnit.objects.get_or_create(code="E2E-A803-OWN", defaults={"name": "A803 owning unit"})
foreign, _ = OrganizationUnit.objects.get_or_create(code="E2E-A803-OTHER", defaults={"name": "A803 other unit"})
for symbol, name in (("kg", "Kilogram"), ("bag", "Bag")):
    Unit.objects.get_or_create(unit_symbol=symbol, defaults={"unit_name": name})
project.owning_unit = own
project.save(update_fields=["owning_unit"])
template = ProjectTemplate.objects.create(template_name="A803 acceptance template")
ProjectReportingConfiguration.objects.create(
    project=project, source_template=template, source_template_name_snapshot=template.template_name,
    effective_from=os.environ["A803_FIXTURE_DATE"], standard_shift_hours=9,
)
group, _ = Group.objects.get_or_create(name="admin")
for name, mobile, org in (
    ("approver", "+10000000761", None),
    ("observer", "+10000000762", own),
    ("foreign", "+10000000763", foreign),
):
    user, created = get_user_model().objects.get_or_create(
        mobile=mobile, defaults={"username": f"e2e_a803_{name}", "org_unit": org},
    )
    if created:
        user.set_password("devpass123")
        user.save(update_fields=["password"])
    if org:
        user.groups.add(group)
    else:
        member, _ = ProjectMember.objects.get_or_create(project=project, user=user, defaults={"status": "active"})
        for code in ("view_project", "view_reports", "approve_reports"):
            ProjectMemberPermissionOverride.objects.update_or_create(
                member=member, permission_codename=code, defaults={"is_granted": True},
            )
`;

function runAcceptanceFixture(code: string, fixtureEnv: Record<string, string>) {
  const apiDir = fileURLToPath(new URL("../../../api/", import.meta.url));
  const options = { cwd: apiDir, env: { ...process.env, ...fixtureEnv } };
  if (process.env.A803_E2E_EXISTING_STACK === "1") {
    execFileSync("./.venv/bin/python", ["core/manage.py", "shell", "-c", code], options);
  } else {
    execFileSync("bash", ["./django.sh", "shell", "-c", code], options);
  }
}

function provisionAcceptanceData(projectId: string, reportDate: string) {
  runAcceptanceFixture(actorFixture, {
    A803_FIXTURE_PROJECT: projectId,
    A803_FIXTURE_DATE: reportDate,
  });
}

function recordPartiallyMeasuredShifts(projectId: string, reportId: string) {
  runAcceptanceFixture(`
import os
from field_reports.models import DailyReport, DailyReportWorkedShift

report = DailyReport.objects.select_related("project").get(
    pk=os.environ["A803_FIXTURE_REPORT"], project_id=os.environ["A803_FIXTURE_PROJECT"],
)
assert report.project.project_code.lower().startswith("s3-") and report.project.employer == "E2E Employer"
DailyReportWorkedShift.objects.bulk_create([
    DailyReportWorkedShift(report=report, shift_id=1, actual_duration_hours=8),
    DailyReportWorkedShift(report=report, shift_id=2, actual_duration_hours=None),
])
`, { A803_FIXTURE_PROJECT: projectId, A803_FIXTURE_REPORT: reportId });
}

async function fixtureHeaders(page: Page, phone: string) {
  const response = await page.request.post(`${API_BASE}/auth/login/`, {
    data: { phone_number: phone, password: "devpass123" },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const data = (await response.json()) as { access: string; refresh: string; user: unknown };
  return {
    ...data,
    headers: { Authorization: `Bearer ${data.access}`, "Content-Type": "application/json" },
  };
}

async function authHeaders(page: Page): Promise<Record<string, string>> {
  const access = await page.evaluate(() => localStorage.getItem("auth_access_token"));
  if (!access) throw new Error("authHeaders requires loginAs first");
  return {
    Authorization: `Bearer ${access}`,
    "Content-Type": "application/json",
  };
}

async function openAndAddMaterialViaApi(
  page: Page,
  projectId: string,
  unit: string,
  reportDate: string,
) {
  const headers = await authHeaders(page);
  const openRes = await page.request.post(
    `${API_BASE}/v1/projects/${projectId}/units/${unit}/daily-reports/open/`,
    { headers, data: { report_date: reportDate } },
  );
  expect(openRes.ok(), await openRes.text()).toBeTruthy();
  return (await openRes.json()) as { id: string };
}

test.use({ actionTimeout: 15_000, navigationTimeout: 20_000 });

test.describe("A.8.03 Resource Discrepancies, Duplicate Records, Zero-vs-Unknown & Drift (US1–US4)", () => {
  test.setTimeout(180_000);

  test.beforeEach(async ({ page }) => {
    await markToursSeen(
      page,
      "daily-report-view",
      "daily-reports-list",
      "department-buildings",
      "department-machinery",
      "department-warehouse",
      "department-electrical",
      "department-mechanical",
      "department-security",
      "unit-report-activities",
      "unit-report-measurement-error",
      "unit-report-machinery",
      "unit-report-materials",
      "unit-report-labor",
    );
    await loginAs(page, E2E_USERS.admin);
  });

  for (const locale of ["fa", "en"] as const) {
  test(`US1–US4 accepted in ${locale}`, async ({ page }) => {
    const projectBase = await createProjectViaApi(page);
    const projectId = projectBase.split("/").pop()!;
    const headers = { ...await authHeaders(page), "Accept-Language": locale };
    const reportDate = "2026-11-12";
    provisionAcceptanceData(projectId, reportDate);
    const approver = (await fixtureHeaders(page, "+10000000761")).headers;
    const sameOrg = await fixtureHeaders(page, "+10000000762");
    const foreign = (await fixtureHeaders(page, "+10000000763")).headers;
    const wbsId = await createRootWbs(page, projectBase, { code: "1", name: "A8.03 Phase" });
    const activityId = await createActivityViaApi(page, projectBase, {
      wbsId,
      code: "ACT-A803-1",
      name: "Excavation",
      totalQuantity: 100,
    });
    const measurementUrl = `${API_BASE}/v1/projects/${projectId}/activities/${activityId}/measurement/`;
    await expect(
      await page.request.patch(measurementUrl, {
        headers,
        data: { method: "evidence_based", evidence_rules: "A.8.03 E2E progress log" },
      }),
    ).toBeOK();
    await expect(
      await page.request.post(`${measurementUrl}approve/`, { headers, data: {} }),
    ).toBeOK();
    const contractorRes = await page.request.post(
      `${API_BASE}/v1/projects/${projectId}/stakeholders/`,
      {
        headers,
        data: { name: "Contractor A803", role: "contractor" },
      },
    );
    expect(contractorRes.ok(), await contractorRes.text()).toBeTruthy();
    const contractorId = ((await contractorRes.json()) as { id: string }).id;

    // 1. Ensure measurement units ('kg' and 'bag') + warehouse materials + InventoryTransactions
    const ensureUnit = async (unitName: string, unitSymbol: string) => {
      const listRes = await page.request.get(`${API_BASE}/v1/measurement-units/`, { headers });
      expect(listRes.ok()).toBeTruthy();
      const body = (await listRes.json()) as
        | Array<{ id: string; unit_symbol?: string; unit_name?: string }>
        | { results?: Array<{ id: string; unit_symbol?: string; unit_name?: string }> };
      const rows = Array.isArray(body) ? body : (body.results ?? []);
      const existing = rows.find(
        (u) => u.unit_symbol === unitSymbol || u.unit_name === unitName,
      );
      if (existing) return existing.id;
      const createRes = await page.request.post(`${API_BASE}/v1/measurement-units/`, {
        headers,
        data: { unit_name: unitName, unit_symbol: unitSymbol },
      });
      expect(createRes.ok(), await createRes.text()).toBeTruthy();
      return ((await createRes.json()) as { id: string }).id;
    };

    const kgUnitId = await ensureUnit(`Kilogram-${Date.now()}`, "kg");
    const bagUnitId = await ensureUnit(`Bag-${Date.now()}`, "bag");

    const createMaterial = async (code: string, name: string, unitId: string) => {
      const res = await page.request.post(`${API_BASE}/v1/projects/${projectId}/materials/`, {
        headers,
        data: { material_code: code, material_name: name, unit: unitId },
      });
      expect(res.ok(), await res.text()).toBeTruthy();
      return ((await res.json()) as { id: string }).id;
    };

    const steelId = await createMaterial("STL-A803", "Steel Rebar", kgUnitId);
    const cementId = await createMaterial("CEM-A803", "Cement Bag", bagUnitId);

    const createInvTx = async (material: string, quantity: string, documentRef: string) => {
      const res = await page.request.post(
        `${API_BASE}/v1/projects/${projectId}/inventory-transactions/`,
        {
          headers,
          data: {
            material,
            tx_date: reportDate,
            tx_type: "in",
            quantity,
            document_ref: documentRef,
          },
        },
      );
      expect(res.ok(), await res.text()).toBeTruthy();
      return (await res.json()) as { id: string };
    };

    const docMatch = await createInvTx(steelId, "20.0000", "WD-A803-MATCH");
    await createInvTx(steelId, "100.0000", "WD-A803-MISMATCH");
    await createInvTx(cementId, "50.0000", "WD-A803-UNIT");

    // Registry equipment for cross-unit deduplication & >24h conflict clearing
    const createEq = async (code: string, name: string) => {
      const res = await page.request.post(`${API_BASE}/v1/projects/${projectId}/equipment/`, {
        headers,
        data: {
          equipment_code: code,
          equipment_name: name,
          ownership_type: "owned",
          default_hourly_rate: 100,
        },
      });
      expect(res.ok(), await res.text()).toBeTruthy();
      return ((await res.json()) as { id: string }).id;
    };
    const eqSharedId = await createEq("EQ-A803-SH", "Shared Loader");
    const eqOverId = await createEq("EQ-A803-OVR", "Overlimit Crane");

    // 2. Open units: warehouse, machinery, buildings
    const warehouseRep = await openAndAddMaterialViaApi(page, projectId, "warehouse", reportDate);
    const machineryRep = await openAndAddMaterialViaApi(page, projectId, "machinery", reportDate);
    const buildingsRep = await openAndAddMaterialViaApi(page, projectId, "buildings", reportDate);

    // US1 online Idempotency-Key + unified client_row_id replay test on material section (T052)
    const idemKey = crypto.randomUUID();
    const clientRowId = `e2e-mat-${Date.now()}`;
    const matUrl = `${API_BASE}/v1/projects/${projectId}/units/warehouse/daily-reports/${warehouseRep.id}/materials/`;
    const matchedMatPayload = {
      client_row_id: clientRowId,
      transaction_type: "receipt",
      material_ref: steelId,
      material_description: "Matched Steel Receipt",
      quantity: "20.0000",
      unit: "kg",
      warehouse_document_reference: "WD-A803-MATCH",
    };
    const firstMat = await page.request.post(matUrl, {
      headers: { ...headers, "Idempotency-Key": idemKey },
      data: matchedMatPayload,
    });
    expect(firstMat.status(), await firstMat.text()).toBe(201);
    const replayMat = await page.request.post(matUrl, {
      headers: { ...headers, "Idempotency-Key": idemKey },
      data: matchedMatPayload,
    });
    expect(replayMat.status()).toBe(200);
    expect(replayMat.headers()["x-idempotent-replay"]).toBe("true");
    // Retry with a DIFFERENT Idempotency-Key but the SAME client_row_id -> 200 replay, 0 duplicates
    const replayDiffKey = await page.request.post(matUrl, {
      headers: { ...headers, "Idempotency-Key": crypto.randomUUID() },
      data: matchedMatPayload,
    });
    expect(replayDiffKey.status(), await replayDiffKey.text()).toBe(200);
    expect(replayDiffKey.headers()["x-idempotent-replay"]).toBe("true");

    // Add mismatch, incompatible_unit, unset quantity, return, and explicit zero waste
    for (const row of [
      {
        transaction_type: "receipt",
        material_ref: steelId,
        material_description: "Mismatched Steel Receipt",
        quantity: "80.0000",
        unit: "kg",
        warehouse_document_reference: "WD-A803-MISMATCH",
      },
      {
        transaction_type: "receipt",
        material_description: "Unit Mismatch Cement",
        quantity: "50.0000",
        unit: "kg",
        warehouse_document_reference: "WD-A803-UNIT",
      },
      {
        transaction_type: "receipt",
        material_description: "Unset Receipt Steel",
        quantity: null,
        unit: "kg",
        warehouse_document_reference: "WD-A803-MATCH",
      },
      {
        transaction_type: "consumption",
        material_ref: steelId,
        material_description: "Consumed Steel Zone A",
        quantity: "12.0000",
        unit: "kg",
        consumption_location: "Zone A",
      },
      {
        transaction_type: "return",
        material_description: "Returned Steel",
        quantity: "5.0000",
        unit: "kg",
      },
      {
        transaction_type: "waste",
        material_description: "Zero Waste Steel",
        quantity: "0.0000",
        unit: "kg",
      },
      {
        transaction_type: "return",
        material_description: "Unrecorded Steel",
        quantity: null,
        unit: "kg",
      },
      {
        transaction_type: "waste",
        material_description: "Unrecorded Steel",
        quantity: null,
        unit: "kg",
      },
    ]) {
      const r = await page.request.post(matUrl, { headers, data: row });
      expect(r.status(), await r.text()).toBe(201);
    }

    // Add shared machinery across machinery + buildings units (one valid <=24h, one >24h conflict)
    for (const [unitSlug, repId, shHours, ovrHours] of [
      ["machinery", machineryRep.id, "8.00", "16.00"],
      ["buildings", buildingsRep.id, "4.00", "14.00"],
    ] as const) {
      const mUrl = `${API_BASE}/v1/projects/${projectId}/units/${unitSlug}/daily-reports/${repId}/machinery/`;
      const r1 = await page.request.post(mUrl, {
        headers,
        data: {
          equipment_type: "Loader",
          equipment_ref: eqSharedId,
          status_total: 1,
          status_active: 1,
          status_ready: 0,
          status_inactive: 0,
          status_under_repair: 0,
          operating_hours: shHours,
          stoppage_hours: "0.00",
          repair_hours: "0.00",
        },
      });
      expect(r1.status(), await r1.text()).toBe(201);
      const r2 = await page.request.post(mUrl, {
        headers,
        data: {
          equipment_type: "Crane",
          equipment_ref: eqOverId,
          status_total: 1,
          status_active: 1,
          status_ready: 0,
          status_inactive: 0,
          status_under_repair: 0,
          operating_hours: ovrHours,
          stoppage_hours: "0.00",
          repair_hours: "0.00",
        },
      });
      expect(r2.status(), await r2.text()).toBe(201);
    }

    // 3. UI check on Buildings unit page (US3 zero-vs-unset activity + blank machinery form defaults)
    await page.goto(`${projectBase}/buildings?date=${reportDate}`);
    await page.locator(`#button-language-${locale}`).click();
    await expect(page.locator("#section-unitReportActivities")).toBeVisible({ timeout: 15_000 });
    await page.locator("#select-unitActivityRef").click();
    await page.locator("#input-unitActivityRefSearch").fill("ACT-A803-1");
    await page.locator(`#option-unitActivityRef-${activityId}`).click();
    await page.locator("#select-unitActivityContractor").click();
    const contractorSearch = page.locator("#input-unitActivityContractorSearch");
    await contractorSearch.fill(contractorId);
    await expect(page.locator(`#option-unitActivityContractor-${contractorId}`)).toBeVisible();
    await contractorSearch.press("Enter");
    await expect(page.locator("#select-unitActivityContractor")).toContainText("Contractor A803");
    await page.locator("#input-unitActivityDescription").fill("Zero Measured Work");
    await page.locator("#input-unitActivityCrewName").fill("A803-CREW");
    // Negative rejection check first
    await page.locator("#input-unitActivityQuantity").fill("-1");
    await page.locator("#input-unitActivityQuantity").blur();
    await expect(page.getByTestId("activity-error-chip-quantity")).toHaveAttribute(
      "data-error-code",
      "quantity_must_be_positive",
    );
    // Explicit 0 succeeds
    await page.locator("#input-unitActivityQuantity").fill("0");
    await page.locator("#select-unitActivityUnit").click();
    await page.locator('[id^="option-unitActivityUnit-"]').first().click();
    const [actResp] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes("/activities/") && r.request().method() === "POST",
      ),
      page.locator("#button-saveUnitActivityRow").click(),
    ]);
    expect(actResp.status(), await actResp.text()).toBe(201);
    await expect(page.getByTestId("unit-activities-table")).toContainText("Zero Measured Work");
    await expect(page.getByTestId("unit-activities-table")).toContainText("0");

    const zeroActivity = ((await actResp.json()) as Array<{ id: string }>)[0];
    const activityUrl = `${API_BASE}/v1/projects/${projectId}/units/buildings/daily-reports/${buildingsRep.id}/activities/`;
    const temporary = await page.request.post(activityUrl, {
      headers,
      data: {
        ...actResp.request().postDataJSON(),
        client_row_id: crypto.randomUUID(),
        activity_description: "Temporary unit activity",
      },
    });
    expect(temporary.ok(), await temporary.text()).toBeTruthy();
    const temporaryActivity = ((await temporary.json()) as Array<{ id: string }>)[0];

    // On Machinery unit page, blank inputs stay unset (never "8.00" or "0.00" defaults)
    await page.goto(`${projectBase}/machinery?date=${reportDate}`);
    await page.locator("#tab-unitReportSection-machinery").click();
    await expect(page.locator("#section-unitReportMachinery")).toBeVisible({ timeout: 15_000 });
    await page.locator("#button-addUnitMachineryRow").click();
    await expect(page.locator("#input-unitMachineryOperatingHours")).toHaveValue("");
    await expect(page.locator("#input-unitMachineryStoppageHours")).toHaveValue("");
    await expect(page.locator("#input-unitMachineryRepairHours")).toHaveValue("");

    // Fill an explicit-0 stoppage + unset repair row
    await page.locator("#input-unitMachineryEquipmentType").fill("Excavator");
    await page.locator("#input-unitMachineryStoppageHours").fill("0");
    const machineUrl = `${API_BASE}/v1/projects/${projectId}/units/machinery/daily-reports/${machineryRep.id}/machinery/`;
    let savedMachineId: string | undefined;
    let originalClientId: string | undefined;
    const machinePath = new URL(machineUrl).pathname;
    const machineRoute = (url: URL) => url.pathname === machinePath;
    await page.route(machineRoute, async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const committed = await route.fetch({ url: machineUrl, timeout: 30_000 });
      const rows = (await committed.json()) as Array<{ id: string }>;
      savedMachineId = rows[0]?.id;
      originalClientId = route.request().postDataJSON().client_row_id;
      await route.abort("connectionreset");
    });
    const onlineFailure = page.waitForEvent("requestfailed", {
      predicate: (request) => new URL(request.url()).pathname === machinePath && request.method() === "POST",
      timeout: 45_000,
    });
    await page.locator("#button-saveUnitMachineryRow").click();
    await onlineFailure;
    await page.unroute(machineRoute);
    expect(savedMachineId).toBeTruthy();
    expect(originalClientId).toBeTruthy();
    await expect(page.locator("#button-saveUnitMachineryRow")).toBeEnabled();

    const sync = page.waitForResponse((response) =>
      response.url().includes("/sync-operations/v2/") && response.request().method() === "POST");
    await page.context().setOffline(true);
    try {
      await page.locator("#button-saveUnitMachineryRow").click();
      await expect(page.locator("#button-saveUnitMachineryRow")).not.toBeVisible();
    } finally {
      await page.context().setOffline(false);
    }
    const synced = await sync;
    expect(synced.ok(), await synced.text()).toBeTruthy();
    const syncBody = (await synced.json()) as {
      results: Array<{ target?: { server_id?: string; client_id?: string }; outcome: string }>;
    };
    expect(syncBody.results).toEqual(expect.arrayContaining([
      expect.objectContaining({
        outcome: "success",
        target: expect.objectContaining({ server_id: savedMachineId, client_id: originalClientId }),
      }),
    ]));
    const persistedMachines = await page.request.get(machineUrl, { headers });
    const machineRows = (await persistedMachines.json()) as Array<{ id: string; equipment_type: string }>;
    expect(machineRows.filter((row) => row.equipment_type === "Excavator").map((row) => row.id))
      .toEqual([savedMachineId]);
    await page.reload();
    await page.locator("#tab-unitReportSection-machinery").click();
    await expect(page.getByTestId("unit-machinery-table")).toContainText("Excavator");
    await expect(page.getByTestId("unit-machinery-table")).toContainText("0.00");
    await expect(page.getByTestId("unit-machinery-table").getByTestId("unset-quantity-badge").first()).toBeVisible();

    // Add labor row in buildings report & submit all 3 unit reports
    const labUrl = `${API_BASE}/v1/projects/${projectId}/units/buildings/daily-reports/${buildingsRep.id}/labor/`;
    const labRes = await page.request.post(labUrl, {
      headers,
      data: {
        labor_category: "direct",
        job_title: "Mason",
        present_count: 5,
        leave_count: 1,
        overtime_hours: "0.00",
      },
    });
    expect(labRes.status(), await labRes.text()).toBe(201);
    const config = await page.request.get(
      `${API_BASE}/v1/projects/${projectId}/reporting-configuration/?date=${reportDate}`,
      { headers },
    );
    expect(config.ok(), await config.text()).toBeTruthy();
    expect(Number((await config.json()).man_hours_rule.parameters.standard_shift_hours)).toBe(9);
    await page.goto(`${projectBase}/buildings?date=${reportDate}`);
    await page.locator("#tab-unitReportSection-labor").click();
    const laborFooter = page.locator("#table-unitReportLabor tfoot");
    await expect(laborFooter.getByText(
      locale === "fa" ? "نامشخص (مدت واقعی شیفت ثبت نشده)" : "Unknown (actual shift duration unrecorded)",
      { exact: true },
    )).toHaveCount(3);

    await page.goto(`${projectBase}/warehouse?date=${reportDate}`);
    await page.locator("#tab-unitReportSection-materials").click();
    const unsetRow = page.locator('[data-testid^="unit-material-row-"]')
      .filter({ hasText: "Unset Receipt Steel" });
    await unsetRow.getByRole("button", { name: locale === "fa" ? "ویرایش" : "Edit", exact: true }).click();
    await expect(page.locator("#input-unitMaterialQuantity")).toHaveValue("");
    await page.locator("#input-unitMaterialDescription").fill("Unset Receipt Steel edited");
    await page.getByTestId("save-unit-material-row").click();
    await expect(page.getByTestId("unit-material-row-form")).toBeHidden();
    await expect(unsetRow.getByText("Unset Receipt Steel edited", { exact: true })).toBeVisible();
    await expect(unsetRow.getByTestId("unset-quantity-badge")).toBeVisible();
    const savedMaterials = await page.request.get(matUrl, { headers });
    await expect(savedMaterials).toBeOK();
    const savedRows = (await savedMaterials.json()) as Array<{
      material_description: string;
      quantity: string | null;
    }>;
    expect(savedRows.find((row) => row.material_description === "Unset Receipt Steel edited")?.quantity).toBeNull();

    for (const [unitSlug, repId] of [
      ["warehouse", warehouseRep.id],
      ["machinery", machineryRep.id],
      ["buildings", buildingsRep.id],
    ] as const) {
      const subRes = await page.request.post(
        `${API_BASE}/v1/projects/${projectId}/units/${unitSlug}/daily-reports/${repId}/submit/`,
        { headers },
      );
      expect(subRes.ok(), await subRes.text()).toBeTruthy();
    }

    // Ensure & rebuild Daily Summary for reportDate
    const ensureRes = await page.request.post(
      `${API_BASE}/v1/projects/${projectId}/daily-reports/by-date/`,
      { headers, data: { report_date: reportDate } },
    );
    expect(ensureRes.ok(), await ensureRes.text()).toBeTruthy();
    const ensured = (await ensureRes.json()) as { report_id?: string; id?: string };
    const summaryId = ensured.report_id ?? ensured.id!;

    recordPartiallyMeasuredShifts(projectId, summaryId);
    await expect(await page.request.post(
      `${API_BASE}/v1/projects/${projectId}/daily-reports/${summaryId}/rebuild/`,
      { headers },
    )).toBeOK();

    // Verify GET materials-reconciliation is read-only & 200 OK
    const recGet = await page.request.get(
      `${API_BASE}/v1/projects/${projectId}/daily-reports/${summaryId}/materials-reconciliation/`,
      { headers },
    );
    expect(recGet.status()).toBe(200);

    // 4. Verify the summary in the selected locale.
    await page.goto(`${projectBase}/daily-reports/${summaryId}/view`);
    await expect(page.getByTestId("daily-report-summary-view")).toBeVisible({ timeout: 15_000 });

    // US1 & US3 Machinery deduplication & >24h conflict clearing
    const machinerySection = page.getByTestId("summary-machinery");
    await expect(machinerySection).toContainText("12.00");
    await expect(machinerySection.locator('[data-testid^="summary-machinery-conflict-"]').first()).toBeVisible();
    await expect(machinerySection.getByTestId("unset-quantity-badge").first()).toBeVisible();

    // US3 Labor counting basis (FA: جمع نفرات ثبت‌شده (نفر-شیفت), never نفرروز, unknown person-hours when shift absent)
    const laborTotals = page.getByTestId("summary-direct-and-overall-labor-totals");
    await expect(laborTotals).toContainText(locale === "fa" ? "جمع نفرات ثبت‌شده" : "Recorded headcount sum (person-shifts)");
    await expect(laborTotals).not.toContainText(/نفرروز|نفر-روز/);
    await expect(laborTotals).toContainText(locale === "fa" ? "نامشخص" : "Unknown");

    const shiftHours = laborTotals.getByTestId("summary-shift-person-hours-1");
    await expect(shiftHours).toContainText(
      locale === "fa" ? "حضور به تفکیک شیفت ثبت نشده" : "attendance by shift unrecorded",
    );
    await expect(shiftHours).not.toContainText("0.00");

    // US2 + T054 Materials: main_table has strictly verified matching receipts (Matched Steel Receipt only);
    // Mismatched, incompatible_unit, unset, return, and waste stay in details panel (opened via keyboard)
    const materialsSection = page.getByTestId("summary-materials");
    await expect(materialsSection).toContainText("Matched Steel Receipt");
    await expect(materialsSection).not.toContainText("Mismatched Steel Receipt");
    await expect(materialsSection).not.toContainText("Unset Receipt Steel");

    const detailsToggle = page.getByTestId("summary-materials-details-toggle");
    await expect(detailsToggle).toHaveAccessibleName(
      locale === "fa"
        ? /مشاهده جزئیات مصرف مصالح و سایر تراکنش‌ها/
        : /Show material consumption & other transactions/i,
    );
    await detailsToggle.focus();
    await page.keyboard.press("Enter");
    const detailsPanel = page.getByTestId("summary-materials-details-panel");
    await expect(detailsPanel).toBeVisible();
    await expect(detailsPanel).toContainText("Mismatched Steel Receipt");
    await expect(detailsPanel).toContainText(
      locale === "fa" ? "مغایر با سند انبار" : "Mismatches warehouse document",
    );
    await expect(detailsPanel).toContainText("Consumed Steel Zone A");
    await expect(detailsPanel).toContainText("Zone A");
    await expect(
      detailsPanel.locator('[data-testid^="summary-material-advisory-balance-"]').first(),
    ).toBeVisible();
    await expect(detailsPanel).toContainText("Unit Mismatch Cement");
    await expect(detailsPanel).toContainText("Returned Steel");
    await expect(detailsPanel).toContainText("Zero Waste Steel");
    await expect(detailsPanel).toContainText("Unset Receipt Steel");
    await expect(detailsPanel.getByTestId("unset-quantity-badge").first()).toBeVisible();
    const grouped = detailsPanel.getByTestId("summary-materials-grouped-summary");
    const received = locale === "fa" ? "وارده" : "Received";
    const net = locale === "fa" ? "خالص" : "Net";
    const steelGroup = grouped.getByText("Steel Rebar", { exact: true }).locator("..");
    await expect(steelGroup).toContainText(`${received} 20`);
    await expect(steelGroup).toContainText(`${net} 8`);
    const unknownLabel = locale === "fa" ? "ثبت‌نشده" : "Unset";
    const returnedLabel = locale === "fa" ? "برگشتی" : "Returned";
    const wasteLabel = locale === "fa" ? "ضایعات" : "Waste";
    const unrecorded = grouped.getByText("Unrecorded Steel", { exact: true }).locator("..");
    await expect(unrecorded).toContainText(`${returnedLabel} ${unknownLabel}`);
    await expect(unrecorded).toContainText(`${wasteLabel} ${unknownLabel}`);
    const explicitZero = grouped.getByText("Zero Waste Steel", { exact: true }).locator("..");
    await expect(explicitZero).toContainText(new RegExp(`${wasteLabel} [0۰]`));

    const sourceToggle = machinerySection.getByRole("button", {
      name: locale === "fa" ? /منابع/ : /sources/i,
    }).first();
    await sourceToggle.focus();
    await page.keyboard.press("Enter");
    await expect(sourceToggle).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Enter");
    await expect(sourceToggle).toHaveAttribute("aria-expanded", "false");

    const buildingsUrl = `${API_BASE}/v1/projects/${projectId}/units/buildings/daily-reports/${buildingsRep.id}/`;
    const changed = await page.request.post(`${buildingsUrl}reject/`, {
      headers: approver, data: { rejection_reason: "Update synthetic activity readings" },
    });
    expect(changed.ok(), await changed.text()).toBeTruthy();
    await expect(await page.request.patch(`${activityUrl}${zeroActivity.id}/`, {
      headers, data: { activity_description: "Corrected measured work", quantity: "4" },
    })).toBeOK();
    await expect(await page.request.delete(`${activityUrl}${temporaryActivity.id}/`, { headers })).toBeOK();
    await expect(await page.request.post(`${buildingsUrl}submit/`, { headers })).toBeOK();
    await page.reload();
    await expect(page.getByTestId("daily-report-summary-view")).toContainText("Corrected measured work");
    await expect(page.getByTestId("daily-report-summary-view")).not.toContainText("Temporary unit activity");
    const detailUrl = `${API_BASE}/v1/projects/${projectId}/daily-reports/${summaryId}/`;
    const rebuilt = (await (await page.request.get(detailUrl, { headers })).json()) as {
      activities: Array<{ provenance?: Array<{ source_row_id: string }> }>;
    };
    expect(rebuilt.activities.flatMap((row) => row.provenance ?? []).map((row) => row.source_row_id))
      .not.toContain(temporaryActivity.id);

    // 5. Upstream warehouse doc mutation -> source-drift banner + authorized refresh invalidates
    // stale verification (T054) and persists across reload
    const patchDoc = await page.request.patch(
      `${API_BASE}/v1/projects/${projectId}/inventory-transactions/${docMatch.id}/`,
      { headers, data: { quantity: "25.0000" } },
    );
    expect(patchDoc.ok(), await patchDoc.text()).toBeTruthy();

    await page.reload();
    await expect(page.getByTestId("daily-report-source-drift-banner")).toBeVisible({
      timeout: 15_000,
    });
    const refreshBtn = page.getByTestId("summary-materials-reconcile-refresh");
    await expect(refreshBtn).toBeVisible();
    await expect(refreshBtn).toHaveAccessibleName(
      locale === "fa" ? "به‌روزرسانی تطبیق مصالح" : "Refresh reconciliation",
    );
    const assertLiveSteelDiscrepancy = async (label: string) => {
      const materialDetails = page.getByTestId("summary-materials-details-panel");
      await page.getByTestId("summary-materials-details-toggle").click();
      const receiptDescription = page.getByRole("cell", { name: /(?:^| — )Matched Steel Receipt$/ });
      const previousReceipt = materialDetails.getByRole("row").filter({ has: receiptDescription });
      await expect(page.getByTestId("summary-materials-verified").getByRole(
        "cell", { name: /(?:^| — )Matched Steel Receipt$/ },
      )).toHaveCount(0);
      await expect(previousReceipt).toContainText(label);
      const steel = materialDetails.getByTestId("summary-materials-grouped-summary")
        .getByText("Steel Rebar", { exact: true }).locator("..");
      await expect(steel).toContainText(`${received} 0`);
      await expect(steel).toContainText(`${net} -12`);
    };
    const mismatchLabel = locale === "fa" ? "مغایر با سند انبار" : "Mismatches warehouse document";
    const refreshAndReload = async () => {
      const refreshed = page.waitForResponse((response) =>
        response.url().endsWith("/materials-reconciliation/") && response.request().method() === "POST");
      await refreshBtn.click();
      const response = await refreshed;
      expect(response.ok(), await response.text()).toBeTruthy();
      await page.reload();
    };

    await assertLiveSteelDiscrepancy(mismatchLabel);
    await refreshAndReload();
    await assertLiveSteelDiscrepancy(mismatchLabel);
    await expect(page.getByTestId("summary-materials-details-panel")).toContainText("25.0000");

    const inventoryUrl = `${API_BASE}/v1/projects/${projectId}/inventory-transactions/${docMatch.id}/`;
    await expect(await page.request.patch(inventoryUrl, {
      headers, data: { document_ref: "WD-A803-RENAMED" },
    })).toBeOK();
    await page.reload();
    const insufficientLabel = locale === "fa" ? "اطلاعات ناکافی" : "Insufficient data";
    await assertLiveSteelDiscrepancy(insufficientLabel);
    await refreshAndReload();
    await assertLiveSteelDiscrepancy(insufficientLabel);

    await expect(await page.request.patch(inventoryUrl, {
      headers, data: { document_ref: "WD-A803-MATCH" },
    })).toBeOK();
    await page.reload();
    await refreshAndReload();

    // 6. Lock via submit -> reconcile refresh hidden & POST rejected (400) while stored snapshot stays immutable
    await page.getByTestId("report-submit-btn").click();
    await expect(page.getByTestId("report-status-badge")).toContainText(
      locale === "fa" ? "ارسال‌شده" : "Submitted",
      { timeout: 15_000 },
    );
    const recWhileLocked = await page.request.post(
      `${API_BASE}/v1/projects/${projectId}/daily-reports/${summaryId}/materials-reconciliation/`,
      { headers },
    );
    expect(recWhileLocked.status()).toBe(400);
    const approved = await page.request.post(`${detailUrl}approve/`, { headers: approver });
    expect(approved.ok(), await approved.text()).toBeTruthy();
    // Restore warehouse doc back to 20.0000 while submitted -> GET reconciliation reports snapshot vs live drift (T051)
    const restoreDoc = await page.request.patch(
      `${API_BASE}/v1/projects/${projectId}/inventory-transactions/${docMatch.id}/`,
      { headers, data: { quantity: "20.0000" } },
    );
    expect(restoreDoc.ok(), await restoreDoc.text()).toBeTruthy();
    const recDrift = await page.request.get(
      `${API_BASE}/v1/projects/${projectId}/daily-reports/${summaryId}/materials-reconciliation/`,
      { headers },
    );
    expect(recDrift.status()).toBe(200);
    const recDriftBody = (await recDrift.json()) as {
      items: Array<{
        material_description?: string;
        snapshot_status?: string;
        status?: string;
        drift_detected?: boolean;
      }>;
    };
    const drifted = recDriftBody.items.find((i) => i.drift_detected === true);
    expect(drifted).toBeTruthy();
    expect(drifted?.snapshot_status).toBe("mismatch");
    expect(drifted?.status).toBe("match");
    expect([400, 403]).toContain(recWhileLocked.status());

    await page.reload();
    await expect(page.getByTestId("daily-report-source-drift-banner")).toBeVisible();
    await expect(page.getByTestId("summary-materials-reconcile-refresh")).toHaveCount(0);

    const dateUrl = `${API_BASE}/v1/projects/${projectId}/daily-reports/by-date/`;
    const openCorrection = async (reason: string) => {
      await page.getByTestId("report-correction-btn").click();
      await page.getByTestId("report-correction-reason").fill(reason);
      const responsePromise = page.waitForResponse((response) =>
        response.url().endsWith("/correction-requests/") && response.request().method() === "POST");
      await page.getByTestId("report-correction-confirm-btn").click();
      const result = await responsePromise;
      expect(result.ok(), await result.text()).toBeTruthy();
      return ((await result.json()) as { result_report_id: string }).result_report_id;
    };

    const cancelledId = await openCorrection("Cancel synthetic A803 correction");
    const officialResponse = await page.request.post(dateUrl, { headers, data: { report_date: reportDate } });
    expect((await officialResponse.json()).report_id).toBe(summaryId);
    await page.goto(`${projectBase}/daily-reports/${summaryId}/view`);
    await page.getByTestId("daily-report-open-pending-correction").click();
    await expect(page).toHaveURL(new RegExp(`${cancelledId}/view`));
    await page.getByTestId("report-correction-cancel-btn").click();
    await page.getByTestId("report-correction-cancel-confirm-btn").click();
    await expect(page).toHaveURL(new RegExp(`${summaryId}/view`));
    await page.reload();
    await expect(page.getByTestId("daily-report-open-pending-correction")).toHaveCount(0);

    const replacementId = await openCorrection("Publish synthetic A803 correction");
    await page.goto(`${projectBase}/daily-reports/${replacementId}/view`);
    await page.getByTestId("report-submit-btn").click();
    await expect(page.getByTestId("report-status-badge")).toContainText(/submitted|ارسال/i);
    const published = await page.request.post(
      `${API_BASE}/v1/projects/${projectId}/daily-reports/${replacementId}/approve/`, { headers: approver });
    expect(published.ok(), await published.text()).toBeTruthy();
    const currentResponse = await page.request.get(`${dateUrl}?date=${reportDate}`, { headers });
    const current = (await currentResponse.json()) as {
      report_id: string; materials: Array<{ material_description: string; reconciliation_status: string }>;
    };
    expect(current.report_id).toBe(replacementId);
    expect(current.materials.filter((row) => row.material_description === "Matched Steel Receipt"))
      .toEqual([expect.objectContaining({ reconciliation_status: "match" })]);
    const old = (await (await page.request.get(detailUrl, { headers })).json()) as typeof current;
    expect(old.materials.find((row) => row.material_description === "Matched Steel Receipt")?.reconciliation_status)
      .toBe("mismatch");

    for (const resource of ["activity-log/", "personnel-summary/", "labor-productivity/", `daily-reports/${replacementId}/navigation/`]) {
      const url = `${API_BASE}/v1/projects/${projectId}/${resource}`;
      expect((await page.request.get(url, { headers: sameOrg.headers })).status()).toBe(200);
      expect((await page.request.get(url, { headers: foreign })).status()).toBe(403);
    }
    const replacementReconcile = `${API_BASE}/v1/projects/${projectId}/daily-reports/${replacementId}/materials-reconciliation/`;
    expect((await page.request.get(replacementReconcile, { headers: sameOrg.headers })).status()).toBe(200);
    expect((await page.request.post(replacementReconcile, { headers: sameOrg.headers })).status()).toBe(403);
    expect((await page.request.get(replacementReconcile, { headers: foreign })).status()).toBe(403);
    expect((await page.request.get(`${dateUrl}?date=2026-11-19`, { headers })).status()).toBe(404);
    expect((await page.request.post(dateUrl, { headers: sameOrg.headers, data: { report_date: "2026-11-19" } })).status()).toBe(403);

    // 7. Outside / visitor user RBAC denial
    await loginAs(page, E2E_USERS.visitor);
    const visitorHeaders = await authHeaders(page);
    const visitorRecPost = await page.request.post(
      `${API_BASE}/v1/projects/${projectId}/daily-reports/${summaryId}/materials-reconciliation/`,
      { headers: visitorHeaders },
    );
    expect([403, 404]).toContain(visitorRecPost.status());
  });
  }
});
