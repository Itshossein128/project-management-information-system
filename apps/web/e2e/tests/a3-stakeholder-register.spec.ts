import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { E2E_USERS, getE2ECredentials, loginAs } from "../helpers/auth";
import { createProjectViaApi, reportApproverHeaders } from "../helpers/project";

const API_BASE = "http://127.0.0.1:8000/api/v1";
const REPO_ROOT = fileURLToPath(new URL("../../../..", import.meta.url));
const PYTHON_BIN = path.join(REPO_ROOT, "apps/api/.venv/bin/python");

interface XlsxInspection {
  sheet_names: string[];
  right_to_left: boolean;
  freeze_panes: string | null;
  auto_filter: string | null;
  print_title_rows: string | null;
  orientation: string | null;
  fit_to_width: number | null;
  fit_to_height: number | null;
  meta_rows: Array<Array<string | number | null>>;
  headers: Array<string | null>;
  data_rows: Array<Array<string | number | null>>;
  cell_types: Array<Array<string | null>>;
  cell_formats: Array<Array<string | null>>;
  formula_cells: Array<{ coord: string; value: string }>;
  xml_blob: string;
}

function inspectXlsxFile(filePath: string): XlsxInspection {
  const script = `
import json, sys, zipfile, openpyxl

wb = openpyxl.load_workbook(sys.argv[1], data_only=False)
ws = wb.active
meta_rows = [[cell.value for cell in row] for row in ws.iter_rows(min_row=1, max_row=3)]
headers = [cell.value for cell in ws[4]]
data_rows = []
cell_types = []
cell_formats = []
formula_cells = []

for r in ws.iter_rows(min_row=1, max_row=ws.max_row):
    for cell in r:
        if cell.data_type == "f":
            formula_cells.append({"coord": cell.coordinate, "value": str(cell.value)})

for r in ws.iter_rows(min_row=5, max_row=ws.max_row):
    vals = [cell.value for cell in r]
    if any(v is not None for v in vals):
        data_rows.append(vals)
        cell_types.append([cell.data_type for cell in r])
        cell_formats.append([cell.number_format for cell in r])

xml_parts = []
with zipfile.ZipFile(sys.argv[1], "r") as zf:
    for name in zf.namelist():
        if name.endswith(".xml") or name.endswith(".rels"):
            xml_parts.append(zf.read(name).decode("utf-8", errors="ignore"))

print(json.dumps({
    "sheet_names": wb.sheetnames,
    "right_to_left": bool(ws.views.sheetView[0].rightToLeft),
    "freeze_panes": ws.freeze_panes,
    "auto_filter": ws.auto_filter.ref if ws.auto_filter else None,
    "print_title_rows": ws.print_title_rows,
    "orientation": ws.page_setup.orientation,
    "fit_to_width": ws.page_setup.fitToWidth,
    "fit_to_height": ws.page_setup.fitToHeight,
    "meta_rows": meta_rows,
    "headers": headers,
    "data_rows": data_rows,
    "cell_types": cell_types,
    "cell_formats": cell_formats,
    "formula_cells": formula_cells,
    "xml_blob": "\\n".join(xml_parts),
}))
`;
  const raw = execFileSync(PYTHON_BIN, ["-c", script, filePath], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
  return JSON.parse(raw) as XlsxInspection;
}

async function selectRadixOption(
  page: Page,
  triggerTestId: string,
  optionLabel: string | RegExp,
) {
  await page.getByTestId(triggerTestId).click();
  await page.getByRole("option", { name: optionLabel }).first().click();
}

async function setMemberPermission(
  page: Page,
  projectId: string,
  userId: string | number,
  adminHeaders: Record<string, string>,
  permissionCodename: string,
  isGranted: boolean,
) {
  const res = await page.request.post(
    `${API_BASE}/projects/${projectId}/members/${userId}/permissions/`,
    {
      headers: adminHeaders,
      data: { permission_codename: permissionCodename, is_granted: isGranted },
    },
  );
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function createStakeholderViaApi(
  page: Page,
  projectId: string,
  headers: Record<string, string>,
  payload: Record<string, unknown>,
) {
  const res = await page.request.post(`${API_BASE}/projects/${projectId}/stakeholders/`, {
    headers,
    data: payload,
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as Record<string, unknown> & { id: string };
}

function attachRuntimeMonitors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: Array<{ method: string; url: string; errText: string }> = [];
  const succeededGets = new Set<string>();
  const httpErrors: string[] = [];
  const allowedResponses: Array<(status: number, url: string, method: string) => boolean> = [];
  const allowedRequestFailures: Array<(url: string, errorText: string) => boolean> = [];
  const allowedConsolePatterns: Array<(text: string) => boolean> = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (!allowedConsolePatterns.some((fn) => fn(text))) {
        consoleErrors.push(text);
      }
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(String(err));
  });
  page.on("requestfailed", (req) => {
    const errText = req.failure()?.errorText ?? "unknown";
    const url = req.url();
    // React Router 7 aborts speculative __manifest prefetches during navigation.
    if (errText === "net::ERR_ABORTED" && url.includes("/__manifest")) {
      return;
    }
    if (!allowedRequestFailures.some((fn) => fn(url, errText))) {
      failedRequests.push({ method: req.method(), url, errText });
    }
  });
  page.on("response", (res) => {
    const url = res.url();
    const method = res.request().method();
    if (method === "GET" && res.status() >= 200 && res.status() < 300) {
      succeededGets.add(url);
    }
    if (res.status() >= 400) {
      if (!allowedResponses.some((fn) => fn(res.status(), url, method))) {
        httpErrors.push(`${res.status()} ${method} ${url}`);
      }
    }
  });

  return {
    allowResponse(predicate: (status: number, url: string, method: string) => boolean) {
      allowedResponses.push(predicate);
    },
    allowRequestFailure(predicate: (url: string, errorText: string) => boolean) {
      allowedRequestFailures.push(predicate);
    },
    allowConsoleError(predicate: (text: string) => boolean) {
      allowedConsolePatterns.push(predicate);
    },
    assertClean() {
      const unexpectedFailures = failedRequests
        .filter(
          (item) =>
            !(
              item.method === "GET" &&
              item.errText === "net::ERR_ABORTED" &&
              succeededGets.has(item.url)
            ),
        )
        .map((item) => `${item.method} ${item.url} (${item.errText})`);
      expect(pageErrors, `Unexpected page errors: ${pageErrors.join("; ")}`).toEqual([]);
      expect(
        unexpectedFailures,
        `Unexpected failed network requests: ${unexpectedFailures.join("; ")}`,
      ).toEqual([]);
      expect(httpErrors, `Unexpected HTTP >=400 responses: ${httpErrors.join("; ")}`).toEqual([]);
      expect(
        consoleErrors,
        `Unexpected console errors: ${consoleErrors.join("; ")}`,
      ).toEqual([]);
    },
  };
}

test.describe("A.3 Project Stakeholder Register — Full Acceptance Suite (T01–T25)", () => {
  test("T01–T06, T16–T18, T21: isolation, search/filter/pagination, CRUD, roles, active owner, comm plans, matrix & R02–R04 analytics (fa desktop)", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const monitor = attachRuntimeMonitors(page);

    await loginAs(page, E2E_USERS.admin);
    const adminCreds = await getE2ECredentials(page, E2E_USERS.admin);
    const adminHeaders = { Authorization: `Bearer ${adminCreds.access}` };
    const visitorCreds = await getE2ECredentials(page, E2E_USERS.visitor);

    // Seed Project A and Project B (two-project fixture)
    const projectAPath = await createProjectViaApi(page);
    const projectAId = projectAPath.split("/").pop()!;
    const projectBPath = await createProjectViaApi(page);
    const projectBId = projectBPath.split("/").pop()!;

    // Add approver as active member of Project A (so we have 2 active members for owner picker)
    await reportApproverHeaders(page, projectAId);
    const approverCreds = await getE2ECredentials(page, E2E_USERS.approver);

    // Seed Project A stakeholders A1..A6 + Project B stakeholder B1
    const a1 = await createStakeholderViaApi(page, projectAId, adminHeaders, {
      name: "شرکت کارفرمای الف",
      organization_name: "سازمان عمران مرکز",
      role: "Owner", // Legacy capitalized alias -> canonical owner
      status: "active",
      entity_type: "organization",
      identity_number: "10101234565",
      phone: "021-88776655 ext 101",
      email: "owner@project-a.example.com",
      influence: 5,
      interest: 5,
      communication_need: "گزارش ماهانه هیئت‌مدیره",
      relationship_owner: adminCreds.user.id,
    });
    const a2 = await createStakeholderViaApi(page, projectAId, adminHeaders, {
      name: "پیمانکار بتن‌ریزی یک",
      organization_name: "سازه گستر کیان",
      role: "contractor",
      status: "active",
      entity_type: "person",
      identity_number: "1234567891",
      phone: "09123456789",
      email: "c1@project-a.example.com",
      influence: 4,
      interest: 4,
      communication_need: "جلسه هفتگی کارگاه",
      relationship_owner: approverCreds.user.id,
    });
    const a3 = await createStakeholderViaApi(page, projectAId, adminHeaders, {
      name: "پیمانکار تاسیسات دو",
      organization_name: "تاسیسات پارس",
      role: "contractor",
      status: "active",
      phone: "+98 912 222 3344",
      influence: 3,
      interest: 4,
      communication_need: "گزارش پیشرفت هفتگی",
      relationship_owner: adminCreds.user.id,
    });
    const a4 = await createStakeholderViaApi(page, projectAId, adminHeaders, {
      name: "پیمانکار سابق غیرفعال",
      organization_name: "آریا سازه",
      role: "contractor",
      status: "inactive",
      phone: "09120001122",
      influence: 2,
      interest: 2,
    });
    const a5 = await createStakeholderViaApi(page, projectAId, adminHeaders, {
      name: "ذی‌نفع نقش قدیمی سفارشی",
      role: "CustomLegacyAdvisor",
      status: "active",
      // Missing owner, scores, need, contacts -> triggers quality indicators
    });
    const a6 = await createStakeholderViaApi(page, projectAId, adminHeaders, {
      name: "ذی‌نفع بدون نقش",
      role: "",
      status: "active",
    });

    const b1 = await createStakeholderViaApi(page, projectBId, adminHeaders, {
      name: "ذی‌نفع اختصاصی پروژه ب",
      organization_name: "پروژه ب",
      role: "consultant",
      status: "active",
      phone: "09129998877",
    });

    await page.addInitScript(() => localStorage.setItem("app-language", "fa"));

    // T01: Project isolation + switching with zero stale data
    await page.goto(`${projectAPath}/stakeholders`);
    await expect(page.getByTestId("stakeholders-page")).toBeVisible();
    await expect(page.getByTestId(`stakeholder-row-${a1.id}`)).toBeVisible();
    await expect(page.getByTestId(`stakeholder-row-${b1.id}`)).toHaveCount(0);

    await page.goto(`${projectBPath}/stakeholders`);
    await expect(page.getByTestId(`stakeholder-row-${b1.id}`)).toBeVisible();
    await expect(page.getByTestId(`stakeholder-row-${a1.id}`)).toHaveCount(0);

    // Return to Project A with ?page_size=2 for pagination check (T02)
    await page.goto(`${projectAPath}/stakeholders?page_size=2`);
    await expect(page.getByTestId("stakeholder-pagination")).toBeVisible();
    await expect(page.getByTestId(/^stakeholder-row-/)).toHaveCount(2);
    await page.getByTestId("stakeholder-page-next").click();
    await expect(page.getByTestId(/^stakeholder-row-/)).toHaveCount(2);

    // T02: Arabic/Persian normalized search (ك/ي -> ک/ی) over organization_name
    await page.getByTestId("stakeholder-search").fill("كيان");
    await expect(page.getByTestId(`stakeholder-row-${a2.id}`)).toBeVisible();
    await expect(page.getByTestId(/^stakeholder-row-/)).toHaveCount(1);
    await page.getByTestId("stakeholders-clear-filters").click();

    // T02 & T06: Combined filter role=contractor + status=active -> A2 & A3 only (not inactive A4)
    await selectRadixOption(page, "stakeholder-filter-role", "پیمانکار");
    await selectRadixOption(page, "stakeholder-filter-status", "فعال");
    await expect(page.getByTestId(`stakeholder-row-${a2.id}`)).toBeVisible();
    await expect(page.getByTestId(`stakeholder-row-${a3.id}`)).toBeVisible();
    await expect(page.getByTestId(`stakeholder-row-${a4.id}`)).toHaveCount(0);
    await page.getByTestId("stakeholders-clear-filters").click();

    // T06: Legacy "Owner" matches canonical owner filter; blank matches __empty__
    await selectRadixOption(page, "stakeholder-filter-role", "کارفرما");
    await expect(page.getByTestId(`stakeholder-row-${a1.id}`)).toBeVisible();
    await page.getByTestId("stakeholders-clear-filters").click();

    await selectRadixOption(page, "stakeholder-filter-role", "بدون نقش");
    await expect(page.getByTestId(`stakeholder-row-${a6.id}`)).toBeVisible();
    await page.getByTestId("stakeholders-clear-filters").click();

    // Verify unknown legacy role A5 is preserved verbatim in UI (T06 & T048 R02 mixed-case drill-down)
    await page.getByTestId("stakeholder-search").fill("قدیمی");
    await expect(page.getByTestId(`stakeholder-row-${a5.id}`)).toContainText(
      "CustomLegacyAdvisor",
    );
    await page.getByTestId("stakeholders-clear-filters").click();

    await page.getByTestId("tab-r02-role-status").click();
    await page
      .getByTestId("panel-r02-role-status")
      .getByRole("button", { name: "CustomLegacyAdvisor" })
      .click();
    await expect(page.getByTestId("stakeholder-filter-role")).toContainText("CustomLegacyAdvisor");
    await expect(page.getByTestId(`stakeholder-row-${a5.id}`)).toBeVisible();
    // Retain selected legacy role label even when an added search query returns 0 rows
    const zeroRespDone = Promise.all([
      page.waitForResponse((r) => r.url().includes("NoSuchStakeholderXYZ") && r.url().includes("/stakeholders/?")),
      page.waitForResponse((r) => r.url().includes("NoSuchStakeholderXYZ") && r.url().includes("/stakeholders/matrix/")),
      page.waitForResponse((r) => r.url().includes("NoSuchStakeholderXYZ") && r.url().includes("/stakeholders/analytics/")),
    ]);
    await page.getByTestId("stakeholder-search").fill("NoSuchStakeholderXYZ");
    await zeroRespDone;
    await expect(page.getByTestId("stakeholders-empty-clear-filters")).toBeVisible();
    await expect(page.getByTestId("stakeholder-filter-role")).toContainText("CustomLegacyAdvisor");
    await page.getByTestId("stakeholders-clear-filters").click();
    await expect(page.getByTestId(/^stakeholder-row-/)).toHaveCount(2);

    // T03 & T04: Create minimal stakeholder, validate bad contact/score, then incremental edit
    await page.getByTestId("stakeholder-name").fill("ذی‌نفع آزمایشی حداقلی");
    await page.getByTestId("stakeholder-phone").fill("abc");
    await page.getByTestId("stakeholder-create-submit").click();
    // Client validation blocks invalid phone
    await expect(page.getByTestId("stakeholder-phone")).toHaveAttribute("aria-invalid", "true");

    await page.getByTestId("stakeholder-phone").fill("");
    await page.getByTestId("stakeholder-influence").fill("6");
    await page.getByTestId("stakeholder-create-submit").click();
    await expect(page.getByTestId("stakeholder-influence")).toHaveAttribute("aria-invalid", "true");

    await page.getByTestId("stakeholder-influence").fill("");
    // Select one of the new 10 confirmed roles: permitting_authority (مرجع مجوز)
    await selectRadixOption(page, "stakeholder-role", "مرجع مجوز");

    // T05: Use searchable active-member MemberOwnerSelect combobox
    await page.getByTestId("stakeholder-owner-select").click();
    await expect(
      page.getByTestId(`stakeholder-owner-option-${approverCreds.user.id}`),
    ).toBeVisible();
    // Non-member visitor MUST NOT appear in owner picker
    await expect(
      page.getByTestId(`stakeholder-owner-option-${visitorCreds.user.id}`),
    ).toHaveCount(0);
    await page.getByTestId(`stakeholder-owner-option-${approverCreds.user.id}`).click();

    const createRespPromise = page.waitForResponse(
      (r) => r.url().endsWith("/stakeholders/") && r.request().method() === "POST",
    );
    await page.getByTestId("stakeholder-create-submit").click();
    const createResp = await createRespPromise;
    expect(createResp.status(), await createResp.text()).toBe(201);
    const created = (await createResp.json()) as { id: string; role: string };
    expect(created.role).toBe("permitting_authority");

    // Also verify server rejects non-member relationship_owner via direct API (G02)
    const badOwnerRes = await page.request.post(`${API_BASE}/projects/${projectAId}/stakeholders/`, {
      headers: adminHeaders,
      data: { name: "NonMemberOwner", relationship_owner: visitorCreds.user.id },
    });
    expect(badOwnerRes.status()).toBe(400);

    // Edit newly created stakeholder incrementally: add communication_need, valid phone with ext, scores
    await page.getByTestId("stakeholder-search").fill("حداقلی");
    await expect(page.getByTestId(`stakeholder-row-${created.id}`)).toBeVisible();
    await page.getByTestId(`stakeholder-edit-${created.id}`).click();
    await expect(page.getByTestId("stakeholder-edit-form")).toBeVisible();
    await page.getByTestId("stakeholder-phone").fill("021-88776655 ext 204");
    await page.getByTestId("stakeholder-email").fill("permit@city.example.com");
    await page.getByTestId("stakeholder-influence").fill("4");
    await page.getByTestId("stakeholder-interest").fill("5");
    await page.getByTestId("stakeholder-communication-need").fill("ارسال مدارک صدور پروانه");
    await page.getByTestId("stakeholder-edit-submit").click();
    await expect(page.getByTestId("stakeholder-edit-form")).toBeHidden();
    await page.getByTestId("stakeholders-clear-filters").click();

    // T17 & T21: Analytics panel R02, R03 (visible for authorized S user), R04, R05 (matrix)
    await expect(page.getByTestId("stakeholder-analytics-panel")).toBeVisible();
    await expect(page.getByTestId("tab-r02-role-status")).toBeVisible();
    await expect(page.getByTestId("tab-r03-coverage")).toBeVisible();
    await page.getByTestId("tab-r03-coverage").click();
    await expect(page.getByTestId("panel-r03-coverage")).toBeVisible();
    await page.getByTestId("tab-r04-completeness").click();
    await expect(page.getByTestId("panel-r04-completeness")).toBeVisible();
    await page.getByTestId("tab-r05-matrix").click();
    await expect(page.getByTestId("stakeholder-matrix-table")).toBeVisible();
    await expect(page.getByTestId("matrix-incomplete-badge")).toBeVisible();

    // T16 & T047: Communication plan with searchable active stakeholder picker (inactive A4 excluded) + edit & delete
    await page.getByTestId("plan-audience").fill("پیمانکاران فعال");
    await page.getByTestId("plan-frequency").fill("هفتگی");
    await page.getByTestId("plan-message").fill("صورتجلسه پیشرفت کارگاه");
    await page.getByTestId("plan-channel").fill("ایمیل و جلسه حضوری");
    await page.getByTestId("plan-stakeholder-select").click();
    await expect(page.getByRole("option", { name: /پیمانکار سابق غیرفعال/ })).toHaveCount(0);
    await page.getByTestId("plan-stakeholder-select-search").fill("بتن");
    await page.getByRole("option", { name: /پیمانکار بتن‌ریزی یک/ }).click();
    const createPlanRespPromise = page.waitForResponse(
      (r) => r.url().endsWith("/communication-plans/") && r.request().method() === "POST",
    );
    await page.getByTestId("plan-create-submit").click();
    const createdPlan = (await (await createPlanRespPromise).json()) as { id: string };
    await expect(page.getByTestId("communication-plans-section")).toContainText("پیمانکاران فعال");

    // Edit communication plan via accessible dialog and switch linked active stakeholder
    await page.getByTestId(`plan-edit-${createdPlan.id}`).click();
    await expect(page.getByTestId("plan-edit-dialog")).toBeVisible();
    await page.getByTestId("plan-edit-audience").fill("پیمانکاران تاسیسات");
    await page.getByTestId("plan-edit-stakeholder-select").click();
    await page.getByTestId("plan-edit-stakeholder-select-search").fill("تاسیسات");
    await page.getByRole("option", { name: /پیمانکار تاسیسات دو/ }).click();
    await page.getByTestId("plan-edit-submit").click();
    await expect(page.getByTestId("plan-edit-dialog")).toBeHidden();
    await expect(page.getByTestId(`comm-plan-row-${createdPlan.id}`)).toContainText("پیمانکاران تاسیسات");

    // Delete communication plan via accessible confirmation AlertDialog
    await page.getByTestId(`plan-delete-${createdPlan.id}`).click();
    await expect(page.getByTestId("plan-delete-dialog")).toBeVisible();
    await page.getByTestId("plan-delete-confirm").click();
    await expect(page.getByTestId(`comm-plan-row-${createdPlan.id}`)).toHaveCount(0);

    // Verify API rejects inactive/cross-project stakeholder on communication plan
    const badPlanRes = await page.request.post(
      `${API_BASE}/projects/${projectAId}/communication-plans/`,
      {
        headers: adminHeaders,
        data: {
          audience: "Bad",
          frequency: "Weekly",
          message: "Test",
          channel: "Email",
          stakeholder: a4.id,
        },
      },
    );
    expect(badPlanRes.status()).toBe(400);

    // T18: Contractor picker returns active contractors only & subcontractor role does NOT create Subcontractor dossier
    const contractorsRes = await page.request.get(
      `${API_BASE}/projects/${projectAId}/stakeholders/?role=contractor&status=active`,
      { headers: adminHeaders },
    );
    expect(contractorsRes.ok()).toBeTruthy();
    const contractorsBody = (await contractorsRes.json()) as { results: Array<{ id: string }> };
    const contractorIds = contractorsBody.results.map((r) => r.id);
    expect(contractorIds).toContain(a2.id);
    expect(contractorIds).toContain(a3.id);
    expect(contractorIds).not.toContain(a4.id);

    await createStakeholderViaApi(page, projectAId, adminHeaders, {
      name: "پیمانکار فرعی مستقل",
      role: "subcontractor",
      status: "active",
    });
    const subRes = await page.request.get(`${API_BASE}/projects/${projectAId}/subcontractors/`, {
      headers: adminHeaders,
    });
    expect(subRes.ok()).toBeTruthy();
    const subBody = (await subRes.json()) as unknown[] | { results?: unknown[] };
    const subCount = Array.isArray(subBody) ? subBody.length : (subBody.results?.length ?? 0);
    expect(subCount).toBe(0);

    monitor.assertClean();
  });

  test("T07, T08, T19, T20, T22, T23, T24: confidentiality, atomic G01 guard, real browser XLSX downloads (11 vs 13 cols), formula safety, revocation", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const monitor = attachRuntimeMonitors(page);

    await loginAs(page, E2E_USERS.admin);
    const adminCreds = await getE2ECredentials(page, E2E_USERS.admin);
    const adminHeaders = { Authorization: `Bearer ${adminCreds.access}` };

    const projectPath = await createProjectViaApi(page);
    const projectId = projectPath.split("/").pop()!;

    // Add approver as active project member
    await reportApproverHeaders(page, projectId);
    const approverCreds = await getE2ECredentials(page, E2E_USERS.approver);
    const approverHeaders = { Authorization: `Bearer ${approverCreds.access}` };

    // Seed stakeholders including formula-injection payloads & valid national IDs
    const c1 = await createStakeholderViaApi(page, projectId, adminHeaders, {
      name: "=1+1",
      organization_name: "@FormulaOrg",
      role: "contractor",
      status: "active",
      entity_type: "person",
      identity_number: "1234567891",
      phone: "09123456789",
      email: "formula@secret.example.com",
      influence: 5,
      interest: 4,
      communication_need: "CONFIDENTIAL-NEED-TOKEN",
      relationship_owner: adminCreds.user.id,
    });
    const c2 = await createStakeholderViaApi(page, projectId, adminHeaders, {
      name: "پیمانکار دوم پروژه",
      organization_name: "شرکت سپهر",
      role: "contractor",
      status: "active",
      entity_type: "organization",
      identity_number: "10101234565",
      phone: "+12025550101",
      email: "sepehr@secret.example.com",
      influence: 4,
      interest: 3,
      relationship_owner: approverCreds.user.id,
    });
    await createStakeholderViaApi(page, projectId, adminHeaders, {
      name: "پیمانکار غیرفعال",
      role: "contractor",
      status: "inactive",
      phone: "09127778899",
    });

    // Configure approver WITHOUT S, H, X
    await setMemberPermission(page, projectId, approverCreds.user.id, adminHeaders, "view_sensitive_contacts", false);
    await setMemberPermission(page, projectId, approverCreds.user.id, adminHeaders, "view_deleted_stakeholders", false);
    await setMemberPermission(page, projectId, approverCreds.user.id, adminHeaders, "export_stakeholders", false);

    // Log in as approver (R + W, NO S, NO X)
    await loginAs(page, E2E_USERS.approver);
    await page.addInitScript(() => localStorage.setItem("app-language", "fa"));
    await page.goto(`${projectPath}/stakeholders`);
    await expect(page.getByTestId("stakeholders-page")).toBeVisible();

    // T07: Redacted contacts, R03 tab absent, export button absent
    await expect(page.getByTestId(`stakeholder-redacted-${c1.id}`)).toBeVisible();
    await expect(page.getByTestId("tab-r03-coverage")).toHaveCount(0);
    await expect(page.getByTestId("export-stakeholders-xlsx")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("09123456789");
    await expect(page.locator("body")).not.toContainText("formula@secret.example.com");
    await expect(page.locator("body")).not.toContainText("1234567891");

    // T08 & G01: Direct API PATCH trying to clear phone + change name fails atomically 403
    const atomicAttack = await page.request.patch(
      `${API_BASE}/projects/${projectId}/stakeholders/${c1.id}/`,
      {
        headers: approverHeaders,
        data: { name: "TamperedName", phone: "" },
      },
    );
    expect(atomicAttack.status()).toBe(403);
    const afterAttack = await (
      await page.request.get(`${API_BASE}/projects/${projectId}/stakeholders/${c1.id}/`, {
        headers: adminHeaders,
      })
    ).json();
    expect(afterAttack.name).toBe("=1+1");
    expect(afterAttack.phone).toBe("09123456789");

    // T23: Direct API export without X -> 403
    const deniedExport = await page.request.get(
      `${API_BASE}/projects/${projectId}/stakeholders/export.xlsx`,
      { headers: approverHeaders },
    );
    expect(deniedExport.status()).toBe(403);

    // Grant X (still WITHOUT S) to approver -> Real browser 11-column restricted XLSX download (T19, T20)
    await setMemberPermission(page, projectId, approverCreds.user.id, adminHeaders, "export_stakeholders", true);
    await page.goto(`${projectPath}/stakeholders?page_size=1`);
    await selectRadixOption(page, "stakeholder-filter-role", "پیمانکار");
    await selectRadixOption(page, "stakeholder-filter-status", "فعال");
    // Move to page 2 while keeping filters
    await expect(page.getByTestId("stakeholder-page-next")).toBeEnabled();
    await page.getByTestId("stakeholder-page-next").click();
    await expect(page.getByTestId(/^stakeholder-row-/)).toHaveCount(1);

    const restrictedDownloadPromise = page.waitForEvent("download");
    await page.getByTestId("export-stakeholders-xlsx").click();
    const restrictedDownload = await restrictedDownloadPromise;
    expect(restrictedDownload.suggestedFilename()).toMatch(/^stakeholders-.*\.xlsx$/);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "velora-a3-e2e-"));
    const restrictedFile = path.join(tmpDir, "restricted.xlsx");
    await restrictedDownload.saveAs(restrictedFile);

    const restrictedXlsx = inspectXlsxFile(restrictedFile);
    expect(restrictedXlsx.sheet_names).toHaveLength(1);
    expect(restrictedXlsx.right_to_left).toBe(true);
    expect(restrictedXlsx.headers).toHaveLength(11);
    expect(restrictedXlsx.data_rows).toHaveLength(2); // Both active contractors across pagination!
    // Column 0 is 1-based row number, Column 1 is stable Stakeholder UUID
    expect(restrictedXlsx.data_rows.map((r) => r[0])).toEqual([1, 2]);
    const apiFiltered = (await (
      await page.request.get(
        `${API_BASE}/projects/${projectId}/stakeholders/?role=contractor&status=active&ordering=name`,
        { headers: adminHeaders },
      )
    ).json()) as { results: Array<{ id: string }> };
    const expectedOrderedIds = apiFiltered.results.map((r) => r.id);
    const restrictedIds = restrictedXlsx.data_rows.map((r) => String(r[1]));
    expect(restrictedIds).toEqual(expectedOrderedIds);
    expect(new Set(restrictedIds)).toEqual(new Set([c1.id, c2.id]));
    expect(restrictedXlsx.formula_cells).toHaveLength(0);
    // Strict zero-leak check across ALL XML files inside the XLSX ZIP archive
    for (const secret of [
      "09123456789",
      "+12025550101",
      "formula@secret.example.com",
      "sepehr@secret.example.com",
      "1234567891",
      "10101234565",
      "CONFIDENTIAL-NEED-TOKEN",
    ]) {
      expect(restrictedXlsx.xml_blob).not.toContain(secret);
    }

    // T23: Revoke X mid-session on approver -> button triggers 403 error toast without downloading
    monitor.allowResponse(
      (status, url) => status === 403 && url.includes("/stakeholders/export.xlsx"),
    );
    // 403 export error intentionally cancels and evicts cached stakeholder queries via AbortSignal
    monitor.allowRequestFailure(
      (url, err) =>
        err === "net::ERR_ABORTED" && url.includes(`/projects/${projectId}/stakeholders`),
    );
    monitor.allowConsoleError((text) => text.includes("status of 403"));
    await setMemberPermission(page, projectId, approverCreds.user.id, adminHeaders, "export_stakeholders", false);
    const revokedRespPromise = page.waitForResponse(
      (r) => r.url().includes("/stakeholders/export.xlsx"),
    );
    await page.getByTestId("export-stakeholders-xlsx").click();
    const revokedResp = await revokedRespPromise;
    expect(revokedResp.status()).toBe(403);

    // Grant X to admin (has R + W + S + H + X) -> Real browser 13-column authorized XLSX download (fa RTL & en LTR)
    await setMemberPermission(page, projectId, adminCreds.user.id, adminHeaders, "export_stakeholders", true);
    await loginAs(page, E2E_USERS.admin);
    await page.addInitScript(() => localStorage.setItem("app-language", "en"));
    await page.goto(`${projectPath}/stakeholders`);
    await selectRadixOption(page, "stakeholder-filter-role", "Contractor");
    await selectRadixOption(page, "stakeholder-filter-status", "Active");

    const authDownloadPromise = page.waitForEvent("download");
    await page.getByTestId("export-stakeholders-xlsx").click();
    const authDownload = await authDownloadPromise;
    const authFile = path.join(tmpDir, "authorized-en.xlsx");
    await authDownload.saveAs(authFile);

    const authXlsx = inspectXlsxFile(authFile);
    expect(authXlsx.sheet_names).toHaveLength(1);
    expect(authXlsx.right_to_left).toBe(false); // English LTR
    expect(authXlsx.freeze_panes).toBe("A5");
    expect(authXlsx.print_title_rows).toBe("$1:$4");
    expect(authXlsx.orientation).toBe("landscape");
    expect(authXlsx.headers).toHaveLength(13);
    expect(authXlsx.headers).toContain("Phone");
    expect(authXlsx.headers).toContain("Email");
    expect(authXlsx.data_rows).toHaveLength(2);
    expect(authXlsx.formula_cells).toHaveLength(0);

    // Verify exact UUID ordering parity between restricted (11-col) and authorized (13-col) files
    const authIds = authXlsx.data_rows.map((r) => String(r[1]));
    expect(authIds).toEqual(restrictedIds);

    // Verify phone leading zero preserved & text format '@' applied, and formula payloads stay OOXML string ('s') via literalize_cell
    // Columns: 0=Row#, 1=UUID, 2=Name, 3=Organization, ..., 11=Phone, 12=Email
    const formulaRowIdx = authXlsx.data_rows.findIndex((r) => String(r[1]) === c1.id);
    expect(formulaRowIdx).toBeGreaterThanOrEqual(0);
    expect(String(authXlsx.data_rows[formulaRowIdx][2])).toBe("=1+1");
    expect(authXlsx.cell_types[formulaRowIdx][2]).toBe("s");
    expect(String(authXlsx.data_rows[formulaRowIdx][3])).toBe("@FormulaOrg");
    expect(authXlsx.cell_types[formulaRowIdx][3]).toBe("s");
    expect(authXlsx.xml_blob).not.toMatch(/<f[\s>]/);
    const phoneColIdx = authXlsx.headers.indexOf("Phone");
    const emailColIdx = authXlsx.headers.indexOf("Email");
    expect(String(authXlsx.data_rows[formulaRowIdx][phoneColIdx])).toBe("09123456789");
    expect(authXlsx.cell_types[formulaRowIdx][phoneColIdx]).toBe("s");
    expect(authXlsx.cell_formats[formulaRowIdx][phoneColIdx]).toBe("@");
    expect(authXlsx.cell_formats[formulaRowIdx][emailColIdx]).toBe("@");
    expect(authXlsx.xml_blob).toContain("formula@secret.example.com");

    // NEVER export national IDs even for full authorized user!
    expect(authXlsx.xml_blob).not.toContain("1234567891");
    expect(authXlsx.xml_blob).not.toContain("10101234565");
    expect(authXlsx.xml_blob).not.toContain("CONFIDENTIAL-NEED-TOKEN");

    // T24: Empty-result filter downloads a valid 0-row workbook with headers & metadata
    await page.getByTestId("stakeholder-search").fill("NoMatchingStakeholderXYZ999");
    await expect(page.getByTestId(/^stakeholder-row-/)).toHaveCount(0);
    const emptyDownloadPromise = page.waitForEvent("download");
    await page.getByTestId("export-stakeholders-xlsx").click();
    const emptyDownload = await emptyDownloadPromise;
    const emptyFile = path.join(tmpDir, "empty.xlsx");
    await emptyDownload.saveAs(emptyFile);
    const emptyXlsx = inspectXlsxFile(emptyFile);
    expect(emptyXlsx.headers).toHaveLength(13);
    expect(emptyXlsx.data_rows).toHaveLength(0);

    fs.rmSync(tmpDir, { recursive: true, force: true });
    monitor.assertClean();
  });

  test("T09–T15, T25 keyboard: D06 multi-role, distinct IDs, accessible restore dialog & keyboard navigation", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const monitor = attachRuntimeMonitors(page);

    await loginAs(page, E2E_USERS.admin);
    const projectPath = await createProjectViaApi(page);

    await page.addInitScript(() => localStorage.setItem("app-language", "fa"));
    await page.goto(`${projectPath}/stakeholders`);
    await expect(page.getByTestId("stakeholders-page")).toBeVisible();

    const field = (key: string) => page.getByTestId(`stakeholder-${key}`);

    // T10: Create person with valid national ID 1234567891 as consultant
    await field("name").fill("علی رضایی");
    await selectRadixOption(page, "stakeholder-role", "مشاور");
    await field("entity-type").selectOption("person");
    await field("identity-number").fill("1234567891");
    await field("phone").fill("09121112233");
    const firstResp = page.waitForResponse(
      (r) => r.url().endsWith("/stakeholders/") && r.request().method() === "POST",
    );
    await field("create-submit").click();
    const first = (await (await firstResp).json()) as { id: string };
    await expect(field(`row-${first.id}`)).toBeVisible();

    // T10 (SC-11): Same name + same phone + DIFFERENT valid national ID -> allowed WITHOUT warning!
    await field("name").fill("علی رضایی");
    await selectRadixOption(page, "stakeholder-role", "مشاور");
    await field("entity-type").selectOption("person");
    await field("identity-number").fill("1234567903");
    await field("phone").fill("09121112233");
    const secondResp = page.waitForResponse(
      (r) => r.url().endsWith("/stakeholders/") && r.request().method() === "POST",
    );
    await field("create-submit").click();
    expect((await secondResp).status()).toBe(201);
    await expect(field("duplicate-warning")).toBeHidden();

    // T13: Same identity 1234567891 under a DIFFERENT role (supervisor) -> allowed!
    await field("name").fill("علی رضایی");
    await selectRadixOption(page, "stakeholder-role", "ناظر");
    await field("entity-type").selectOption("person");
    await field("identity-number").fill("1234567891");
    const thirdResp = page.waitForResponse(
      (r) => r.url().endsWith("/stakeholders/") && r.request().method() === "POST",
    );
    await field("create-submit").click();
    expect((await thirdResp).status()).toBe(201);

    // T14 & T15 + Keyboard Escape on AlertDialog + focus return (T053)
    await field(`delete-${first.id}`).focus();
    await page.keyboard.press("Enter");
    await expect(field("delete-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(field("delete-dialog")).toBeHidden();
    await expect(field(`delete-${first.id}`)).toBeFocused();
    // Now actually delete via dialog confirm
    await page.keyboard.press("Enter");
    await expect(field("delete-dialog")).toBeVisible();
    await field("delete-confirm").click();
    await expect(field(`row-${first.id}`)).toHaveCount(0);

    // Re-create with same deleted identity & role -> triggers deleted-history notice (no auto-restore)
    await field("name").fill("علی رضایی جدید");
    await selectRadixOption(page, "stakeholder-role", "مشاور");
    await field("entity-type").selectOption("person");
    await field("identity-number").fill("1234567891");
    const replResp = page.waitForResponse(
      (r) => r.url().endsWith("/stakeholders/") && r.request().method() === "POST",
    );
    await field("create-submit").click();
    const repl = (await (await replResp).json()) as { id: string };
    await expect(field("deleted-history-notice")).toBeVisible();

    // Delete replacement so explicit restore of `first` succeeds without active identity collision
    await field(`delete-${repl.id}`).click();
    await field("delete-confirm").click();
    await expect(field(`row-${repl.id}`)).toHaveCount(0);

    // Trigger explicit restore confirmation dialog -> Escape returns focus -> confirm restores
    await field(`restore-btn-${first.id}`).focus();
    await page.keyboard.press("Enter");
    await expect(field("restore-dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(field("restore-dialog")).toBeHidden();
    await expect(field(`restore-btn-${first.id}`)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(field("restore-dialog")).toBeVisible();
    await field("restore-confirm").click();
    await expect(field("restore-dialog")).toBeHidden();
    await expect(field(`row-${first.id}`)).toBeVisible();

    monitor.assertClean();
  });

  for (const variant of [
    { language: "fa" as const, mobile: false, label: "Persian desktop" },
    { language: "en" as const, mobile: false, label: "English desktop" },
    { language: "fa" as const, mobile: true, label: "Persian mobile (390x844)" },
    { language: "en" as const, mobile: true, label: "English mobile (390x844)" },
  ]) {
    test(`T25, T053, T054, T057, T060: full workflow, field validation, warning/focus return, 25-cell matrix & download — ${variant.label}`, async ({
      page,
    }) => {
      test.setTimeout(150_000);
      const monitor = attachRuntimeMonitors(page);

      if (variant.mobile) {
        await page.setViewportSize({ width: 390, height: 844 });
      } else {
        await page.setViewportSize({ width: 1280, height: 800 });
      }

      await loginAs(page, E2E_USERS.admin);
      const adminCreds = await getE2ECredentials(page, E2E_USERS.admin);
      const adminHeaders = { Authorization: `Bearer ${adminCreds.access}` };
      const projectPath = await createProjectViaApi(page);
      const projectId = projectPath.split("/").pop()!;
      await setMemberPermission(
        page,
        projectId,
        adminCreds.user.id,
        adminHeaders,
        "export_stakeholders",
        true,
      );

      // Seed one complete-score stakeholder and one incomplete-score stakeholder for R05 matrix checks
      const seededComplete = await createStakeholderViaApi(page, projectId, adminHeaders, {
        name: variant.language === "fa" ? "تأمین‌کننده مصالح بتنی" : "Concrete Supplier Co",
        organization_name: variant.language === "fa" ? "بتن آماده البرز" : "Alborz ReadyMix",
        role: "supplier",
        status: "active",
        phone: "09123334455",
        email: "supply@example.com",
        influence: 5,
        interest: 4,
        communication_need: "برنامه ارسال هفتگی",
      });
      const seededIncomplete = await createStakeholderViaApi(page, projectId, adminHeaders, {
        name: variant.language === "fa" ? "ذی‌نفع ناقص امتیاز" : "Incomplete Score Holder",
        role: "consultant",
        status: "active",
        influence: 3,
      });

      // Allow only the intentional 400 validation & 409 duplicate warning calls in this test
      monitor.allowResponse(
        (status, url, method) =>
          (status === 400 || status === 409) &&
          method === "POST" &&
          url.endsWith(`/projects/${projectId}/stakeholders/`),
      );
      monitor.allowConsoleError(
        (text) => text.includes("status of 400") || text.includes("status of 409"),
      );

      await page.addInitScript(
        (lang) => localStorage.setItem("app-language", lang),
        variant.language,
      );
      await page.goto(`${projectPath}/stakeholders`);
      await expect(page.getByTestId("stakeholders-page")).toBeVisible();
      await expect(page.getByTestId(`stakeholder-row-${seededComplete.id}`)).toBeVisible();

      // Verify document direction matches locale & desktop vs mobile single-DOM rendering
      const dir = await page.evaluate(() => document.documentElement.dir);
      expect(dir).toBe(variant.language === "fa" ? "rtl" : "ltr");
      if (variant.mobile) {
        await expect(page.getByTestId("stakeholder-card-list")).toBeVisible();
        await expect(page.getByTestId("stakeholder-table")).toHaveCount(0);
      } else {
        await expect(page.getByTestId("stakeholder-table")).toBeVisible();
        await expect(page.getByTestId("stakeholder-card-list")).toHaveCount(0);
      }
      await expect(page.getByTestId(/^stakeholder-row-/)).toHaveCount(2);

      // T057: Open R05 5x5 matrix — verify all 25 positions rendered, sparse populated cell has public name only,
      // incomplete badge shows 1, and zero page overflow on both desktop & mobile
      await page.getByTestId("tab-r05-matrix").click();
      await expect(page.getByTestId("stakeholder-matrix-table")).toBeVisible();
      await expect(page.locator('[data-testid^="matrix-cell-"]')).toHaveCount(25);
      await expect(page.getByTestId("matrix-cell-5-4")).toContainText(
        String(seededComplete.name),
      );
      await expect(page.getByTestId("matrix-cell-5-4")).not.toContainText("09123334455");
      await expect(page.getByTestId("matrix-cell-5-4")).not.toContainText("supply@example.com");
      await expect(page.getByTestId("matrix-cell-1-1")).toContainText("—");
      await expect(page.getByTestId("matrix-complete-badge")).toContainText(
        variant.language === "fa" ? "۱" : "1",
      );
      await expect(page.getByTestId("matrix-incomplete-badge")).toContainText(
        variant.language === "fa" ? "۱" : "1",
      );
      const matrixOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(matrixOverflow, `Matrix horizontal overflow (${matrixOverflow}px)`).toBeLessThanOrEqual(2);

      // T057: Empty filtered matrix still renders all 25 empty cells + empty note
      await page.getByTestId("stakeholder-search").fill(String(seededIncomplete.name));
      await expect(page.getByTestId("matrix-empty-note")).toBeVisible();
      await expect(page.locator('[data-testid^="matrix-cell-"]')).toHaveCount(25);
      await expect(page.getByTestId("matrix-cell-5-4")).toContainText("—");
      await page.getByTestId("stakeholders-clear-filters").click();

      // T060 + T053: Shared strict single-address email validation (consecutive dots & single-label domain)
      const draftName = variant.language === "fa" ? "ذی‌نفع آزمون کامل" : "Full Workflow Holder";
      await page.getByTestId("stakeholder-name").fill(draftName);
      for (const badEmail of ["a..b@example.com", "user@localhost"]) {
        await page.getByTestId("stakeholder-email").fill(badEmail);
        await page.getByTestId("stakeholder-create-submit").click();
        await expect(page.getByTestId("stakeholder-email")).toHaveAttribute("aria-invalid", "true");
        await expect(page.getByTestId("stakeholder-email")).toBeFocused();
        const emailDescribedBy = await page
          .getByTestId("stakeholder-email")
          .getAttribute("aria-describedby");
        expect(emailDescribedBy).toBeTruthy();
        await expect(page.locator(`#${emailDescribedBy}`)).toBeVisible();
      }
      await page.getByTestId("stakeholder-email").fill("workflow@example.com");

      // T053: API field error mapping — identity_number without entity_type binds to entity_type, focuses it, preserves draft
      await page.getByTestId("stakeholder-identity-number").fill("1234567891");
      await page.getByTestId("stakeholder-create-submit").click();
      await expect(page.getByTestId("stakeholder-entity-type")).toHaveAttribute("aria-invalid", "true");
      await expect(page.getByTestId("stakeholder-entity-type")).toBeFocused();
      const entityDescribedBy = await page
        .getByTestId("stakeholder-entity-type")
        .getAttribute("aria-describedby");
      expect(entityDescribedBy).toBeTruthy();
      await expect(page.locator(`#${entityDescribedBy}`)).toContainText(
        variant.language === "fa" ? "نوع هویت" : "entity type",
      );
      await expect(page.getByTestId("stakeholder-name")).toHaveValue(draftName);
      await expect(page.getByTestId("stakeholder-identity-number")).toHaveValue("1234567891");

      // T053: API invalid_national_id binds to identity_number, focuses it, preserves draft
      await page.getByTestId("stakeholder-entity-type").selectOption("person");
      await page.getByTestId("stakeholder-identity-number").fill("1111111111");
      await page.getByTestId("stakeholder-create-submit").click();
      await expect(page.getByTestId("stakeholder-identity-number")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      await expect(page.getByTestId("stakeholder-identity-number")).toBeFocused();
      const idDescribedBy = await page
        .getByTestId("stakeholder-identity-number")
        .getAttribute("aria-describedby");
      expect(idDescribedBy).toBeTruthy();
      await expect(page.locator(`#${idDescribedBy}`)).toContainText(
        variant.language === "fa" ? "۱۰ رقمی" : "10-digit",
      );
      await expect(page.getByTestId("stakeholder-name")).toHaveValue(draftName);

      // T053: API invalid_relationship_owner binds to MemberOwnerSelect trigger, focuses it, preserves draft
      let failOwnerOnce = true;
      await page.route(`**/api/v1/projects/${projectId}/stakeholders/`, async (route) => {
        if (failOwnerOnce && route.request().method() === "POST") {
          failOwnerOnce = false;
          await route.fulfill({
            status: 400,
            contentType: "application/json",
            body: JSON.stringify({
              error: {
                code: "invalid_relationship_owner",
                message: "Relationship owner must be an active member of this project.",
                details: {
                  relationship_owner: [
                    "Relationship owner must be an active member of this project.",
                  ],
                },
              },
            }),
          });
          return;
        }
        await route.continue();
      });
      await page.getByTestId("stakeholder-identity-number").fill("1234567891");
      await page.getByTestId("stakeholder-phone").fill("09124445566");
      await page.getByTestId("stakeholder-influence").fill("2");
      await page.getByTestId("stakeholder-interest").fill("3");
      await page.getByTestId("stakeholder-create-submit").click();
      await expect(page.getByTestId("stakeholder-owner-select")).toHaveAttribute(
        "aria-invalid",
        "true",
      );
      await expect(page.getByTestId("stakeholder-owner-select")).toBeFocused();
      const ownerDescribedBy = await page
        .getByTestId("stakeholder-owner-select")
        .getAttribute("aria-describedby");
      expect(ownerDescribedBy).toBeTruthy();
      await expect(page.locator(`#${ownerDescribedBy}`)).toContainText(
        variant.language === "fa" ? "عضو فعال" : "active member",
      );
      await expect(page.getByTestId("stakeholder-name")).toHaveValue(draftName);
      await page.unroute(`**/api/v1/projects/${projectId}/stakeholders/`);

      // Submit again cleanly -> created
      const createdRespPromise = page.waitForResponse(
        (r) => r.url().endsWith("/stakeholders/") && r.request().method() === "POST",
      );
      await page.getByTestId("stakeholder-create-submit").click();
      const created = (await (await createdRespPromise).json()) as { id: string };
      await expect(page.getByTestId(`stakeholder-row-${created.id}`)).toBeVisible();

      // Warning cancel + focus return + confirm workflow
      await page.getByTestId("stakeholder-name").fill(draftName);
      await page.getByTestId("stakeholder-phone").fill("09124445566");
      await page.getByTestId("stakeholder-create-submit").click();
      await expect(page.getByTestId("stakeholder-duplicate-warning")).toBeVisible();
      await page.getByTestId("stakeholder-duplicate-cancel").click();
      await expect(page.getByTestId("stakeholder-duplicate-warning")).toBeHidden();
      await expect(page.getByTestId("stakeholder-create-submit")).toBeFocused();
      await expect(page.getByTestId("stakeholder-name")).toHaveValue(draftName);
      await page.getByTestId("stakeholder-create-submit").click();
      await expect(page.getByTestId("stakeholder-duplicate-warning")).toBeVisible();
      await page.getByTestId("stakeholder-duplicate-confirm").click();
      await expect(page.getByTestId("stakeholder-duplicate-warning")).toBeHidden();

      // Edit workflow
      await page.getByTestId(`stakeholder-edit-${created.id}`).click();
      await expect(page.getByTestId("stakeholder-edit-form")).toBeVisible();
      await page
        .getByTestId("stakeholder-organization")
        .fill(variant.language === "fa" ? "گروه مهندسی تست" : "Test Engineering Group");
      await page.getByTestId("stakeholder-edit-submit").click();
      await expect(page.getByTestId("stakeholder-edit-form")).toBeHidden();
      await expect(page.getByTestId(`stakeholder-row-${created.id}`)).toContainText(
        variant.language === "fa" ? "گروه مهندسی تست" : "Test Engineering Group",
      );

      // Delete cancel (focus return) + confirm workflow
      await page.getByTestId(`stakeholder-delete-${created.id}`).click();
      await expect(page.getByTestId("stakeholder-delete-dialog")).toBeVisible();
      await page.getByTestId("stakeholder-delete-cancel").click();
      await expect(page.getByTestId("stakeholder-delete-dialog")).toBeHidden();
      await expect(page.getByTestId(`stakeholder-delete-${created.id}`)).toBeFocused();
      await page.getByTestId(`stakeholder-delete-${created.id}`).click();
      await page.getByTestId("stakeholder-delete-confirm").click();
      await expect(page.getByTestId(`stakeholder-row-${created.id}`)).toHaveCount(0);

      // Real XLSX download in both fa & en on both desktop & mobile
      const dlPromise = page.waitForEvent("download");
      await page.getByTestId("export-stakeholders-xlsx").click();
      const dl = await dlPromise;
      expect(dl.suggestedFilename()).toMatch(/^stakeholders-.*\.xlsx$/);
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "velora-a3-resp-"));
      const dlPath = path.join(tmpDir, "export.xlsx");
      await dl.saveAs(dlPath);
      const inspected = inspectXlsxFile(dlPath);
      expect(inspected.right_to_left).toBe(variant.language === "fa");
      expect(inspected.headers).toHaveLength(13);
      expect(inspected.xml_blob).not.toContain("1234567891");
      fs.rmSync(tmpDir, { recursive: true, force: true });

      // Final horizontal overflow assertion
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `Horizontal overflow detected (${overflow}px)`).toBeLessThanOrEqual(2);

      monitor.assertClean();
    });
  }

  test("T054: in-app project switch during delayed request never displays transient stale rows", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const monitor = attachRuntimeMonitors(page);

    await loginAs(page, E2E_USERS.admin);
    const adminCreds = await getE2ECredentials(page, E2E_USERS.admin);
    const adminHeaders = { Authorization: `Bearer ${adminCreds.access}` };

    const projectAPath = await createProjectViaApi(page);
    const projectAId = projectAPath.split("/").pop()!;
    const projectBPath = await createProjectViaApi(page);
    const projectBId = projectBPath.split("/").pop()!;

    const uniqueAName = "STALE-PROJ-A-SENTINEL-9911";
    const uniqueBName = "TARGET-PROJ-B-VALID-2244";
    await createStakeholderViaApi(page, projectAId, adminHeaders, {
      name: uniqueAName,
      role: "contractor",
      status: "active",
    });
    const rowB = await createStakeholderViaApi(page, projectBId, adminHeaders, {
      name: uniqueBName,
      role: "consultant",
      status: "active",
    });

    await page.addInitScript(() => localStorage.setItem("app-language", "en"));

    // Allow intentional abort of Project A's delayed request when leaving Project A
    monitor.allowRequestFailure(
      (url, err) => url.includes(`/projects/${projectAId}/`) && err.includes("ERR_ABORTED"),
    );

    // Load Project A first
    await page.goto(`${projectAPath}/stakeholders`);
    await expect(page.getByTestId("stakeholders-page")).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("body")).toContainText(uniqueAName);

    // Intercept Project A's next /stakeholders/ request and hold it open until after we switch in-app to Project B
    let releaseDelayedA!: () => void;
    let delayedRequestSeen!: () => void;
    const delayedSeenPromise = new Promise<void>((resolve) => {
      delayedRequestSeen = resolve;
    });
    const delayGate = new Promise<void>((resolve) => {
      releaseDelayedA = resolve;
    });

    await page.route(`**/api/v1/projects/${projectAId}/stakeholders/**`, async (route) => {
      const url = route.request().url();
      if (url.includes("q=STALE")) {
        delayedRequestSeen();
        await delayGate;
      }
      try {
        await route.continue();
      } catch {
        // Request may already be aborted by AbortSignal on project unmount
      }
    });

    // Trigger delayed search request on Project A
    await page.getByTestId("stakeholder-search").fill("STALE");
    await delayedSeenPromise;

    // Install a MutationObserver before in-app navigation to catch ANY transient Project A text after URL switches to Project B
    await page.evaluate(
      ({ bId, sentinel }) => {
        const w = window as unknown as {
          __staleSightings: string[];
          __staleObserver?: MutationObserver;
        };
        w.__staleSightings = [];
        const check = () => {
          if (window.location.pathname.includes(bId)) {
            const txt = document.body?.innerText ?? "";
            if (txt.includes(sentinel)) {
              w.__staleSightings.push(`Found ${sentinel} at ${window.location.pathname}`);
            }
          }
        };
        w.__staleObserver = new MutationObserver(check);
        w.__staleObserver.observe(document.body, {
          childList: true,
          subtree: true,
          characterData: true,
        });
      },
      { bId: projectBId, sentinel: uniqueAName },
    );

    // Switch projects IN-APP via React Router client-side navigation (Breadcrumb -> Projects list -> Project B -> Stakeholders)
    await page.getByRole("link", { name: /Projects/i }).first().click();
    await expect(page).toHaveURL(/\/projects$/);
    // Navigate in-app to Project B via its visible link inside the projects list
    const projectBLink = page.locator(`a[href*="${projectBId}"]:visible`).first();
    await expect(projectBLink).toBeVisible({ timeout: 15_000 });
    await projectBLink.click();
    await expect(page).toHaveURL(new RegExp(`/projects/${projectBId}`));
    const stakeholdersNavLink = page
      .locator(`a[href="/projects/${projectBId}/stakeholders"]:visible`)
      .first();
    if (!(await stakeholdersNavLink.isVisible())) {
      await page.getByRole("button", { name: /Settings|تنظیمات/i }).first().click();
    }
    await expect(stakeholdersNavLink).toBeVisible({ timeout: 10_000 });
    await stakeholdersNavLink.click();
    await expect(page).toHaveURL(new RegExp(`/projects/${projectBId}/stakeholders`));

    // Release delayed Project A request AFTER Project B is active
    releaseDelayedA();

    await expect(page.getByTestId(`stakeholder-row-${rowB.id}`)).toBeVisible();
    await expect(page.locator("body")).toContainText(uniqueBName);
    await expect(page.locator("body")).not.toContainText(uniqueAName);

    const sightings = await page.evaluate(() => {
      const w = window as unknown as {
        __staleSightings?: string[];
        __staleObserver?: MutationObserver;
      };
      w.__staleObserver?.disconnect();
      return w.__staleSightings ?? [];
    });
    expect(sightings, `Transient stale rows detected: ${sightings.join("; ")}`).toEqual([]);

    await page.unrouteAll({ behavior: "ignoreErrors" });
    monitor.assertClean();
  });

  test("T055: mid-session contact revocation scrubs open edit modal and downgrades live export with unchanged count", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const monitor = attachRuntimeMonitors(page);

    await loginAs(page, E2E_USERS.admin);
    const adminCreds = await getE2ECredentials(page, E2E_USERS.admin);
    const adminHeaders = { Authorization: `Bearer ${adminCreds.access}` };

    const projectPath = await createProjectViaApi(page);
    const projectId = projectPath.split("/").pop()!;
    await reportApproverHeaders(page, projectId);
    const approverCreds = await getE2ECredentials(page, E2E_USERS.approver);

    // Grant full stakeholder permissions including S and X initially
    for (const perm of [
      "view_project",
      "edit_project",
      "view_sensitive_contacts",
      "export_stakeholders",
    ]) {
      await setMemberPermission(page, projectId, approverCreds.user.id, adminHeaders, perm, true);
    }

    const row = await createStakeholderViaApi(page, projectId, adminHeaders, {
      name: "ذی‌نفع محرمانه زنده",
      role: "contractor",
      status: "active",
      entity_type: "person",
      identity_number: "1234567891",
      phone: "09128887766",
      email: "live-secret@example.com",
    });

    await loginAs(page, E2E_USERS.approver);
    await page.addInitScript(() => localStorage.setItem("app-language", "en"));
    await page.goto(`${projectPath}/stakeholders`);
    await expect(page.getByTestId(`stakeholder-row-${row.id}`)).toBeVisible();
    await expect(page.getByTestId("tab-r03-coverage")).toBeVisible();
    await expect(page.locator("body")).toContainText("09128887766");
    await expect(page.locator("body")).toContainText("live-secret@example.com");

    // Step 1: Open edit modal showing sensitive phone/email/ID
    await page.getByTestId(`stakeholder-edit-${row.id}`).click();
    await expect(page.getByTestId("stakeholder-edit-form")).toBeVisible();
    await expect(page.getByTestId("stakeholder-phone")).toHaveValue("09128887766");
    await expect(page.getByTestId("stakeholder-email")).toHaveValue("live-secret@example.com");
    await expect(page.getByTestId("stakeholder-identity-number")).toHaveValue("1234567891");

    // Revoke view_sensitive_contacts mid-session while Edit modal is OPEN (row count unchanged = 1!)
    monitor.allowResponse(
      (status, url, method) =>
        status === 403 && method === "PATCH" && url.endsWith(`/stakeholders/${row.id}/`),
    );
    // T055 intentionally cancels in-flight stakeholder queries via AbortSignal upon permission revocation/downgrade
    monitor.allowRequestFailure(
      (url, err) =>
        err === "net::ERR_ABORTED" && url.includes(`/projects/${projectId}/stakeholders`),
    );
    monitor.allowConsoleError((text) => text.includes("status of 403"));
    await setMemberPermission(
      page,
      projectId,
      approverCreds.user.id,
      adminHeaders,
      "view_sensitive_contacts",
      false,
    );

    // Attempt to save while modal still holds sensitive values -> 403 triggers live permission refresh & immediate scrubbing!
    await page.getByTestId("stakeholder-edit-submit").click();
    await expect(page.getByTestId("stakeholder-redacted-edit-notice")).toBeVisible();
    await expect(page.getByTestId("stakeholder-phone")).toHaveValue("");
    await expect(page.getByTestId("stakeholder-email")).toHaveValue("");
    await expect(page.getByTestId("stakeholder-identity-number")).toHaveValue("");
    await expect(page.getByTestId("stakeholder-phone")).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("stakeholder-edit-form")).toBeHidden();
    await expect(page.getByTestId(`stakeholder-redacted-${row.id}`)).toBeVisible();
    await expect(page.getByTestId("tab-r03-coverage")).toHaveCount(0);

    // Step 2: Re-grant S, reload so client has S=true, then revoke S right before clicking Export
    // (row count stays 1 -> exportedCount === listData.count, downgrade detected via confidentiality header!)
    await setMemberPermission(
      page,
      projectId,
      approverCreds.user.id,
      adminHeaders,
      "view_sensitive_contacts",
      true,
    );
    await page.goto(`${projectPath}/stakeholders`);
    await expect(page.getByTestId("tab-r03-coverage")).toBeVisible();
    await expect(page.locator("body")).toContainText("09128887766");

    await setMemberPermission(
      page,
      projectId,
      approverCreds.user.id,
      adminHeaders,
      "view_sensitive_contacts",
      false,
    );

    const dlPromise = page.waitForEvent("download");
    await page.getByTestId("export-stakeholders-xlsx").click();
    const dl = await dlPromise;
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "velora-a3-t055-"));
    const dlPath = path.join(tmpDir, "downgraded.xlsx");
    await dl.saveAs(dlPath);
    const xlsx = inspectXlsxFile(dlPath);
    expect(xlsx.headers).toHaveLength(11); // Public 11-column profile!
    expect(xlsx.xml_blob).not.toContain("09128887766");
    expect(xlsx.xml_blob).not.toContain("live-secret@example.com");
    expect(xlsx.xml_blob).not.toContain("1234567891");
    fs.rmSync(tmpDir, { recursive: true, force: true });

    // UI must immediately refresh permissions and show redacted contacts even though row count stayed 1!
    await expect(page.getByTestId(`stakeholder-redacted-${row.id}`)).toBeVisible();
    await expect(page.getByTestId("tab-r03-coverage")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("09128887766");
    await expect(page.locator("body")).not.toContainText("live-secret@example.com");

    monitor.assertClean();
  });

  test("T058 & T059: separate error/retry states (no false zeros) and page 2 deletion/filter reconciliation", async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const monitor = attachRuntimeMonitors(page);

    await loginAs(page, E2E_USERS.admin);
    const adminCreds = await getE2ECredentials(page, E2E_USERS.admin);
    const adminHeaders = { Authorization: `Bearer ${adminCreds.access}` };
    const projectPath = await createProjectViaApi(page);
    const projectId = projectPath.split("/").pop()!;

    // Seed 3 active contractors so ?page_size=2 puts 2 rows on page 1 and 1 sole row on page 2
    const s1 = await createStakeholderViaApi(page, projectId, adminHeaders, {
      name: "Alpha Contractor",
      role: "contractor",
      status: "active",
      influence: 5,
      interest: 5,
    });
    const s2 = await createStakeholderViaApi(page, projectId, adminHeaders, {
      name: "Beta Contractor",
      role: "contractor",
      status: "active",
      influence: 4,
      interest: 4,
    });
    const s3 = await createStakeholderViaApi(page, projectId, adminHeaders, {
      name: "Gamma Contractor",
      role: "contractor",
      status: "active",
      influence: 3,
      interest: 3,
    });

    // T058: Simulate persistent 500 errors until Retry is clicked on analytics, matrix, plans, and picker members
    const shouldFail = {
      analytics: true,
      matrix: true,
      plans: true,
      members: true,
      membersSeen: 0,
    };

    monitor.allowResponse(
      (status, url) =>
        status === 500 &&
        (url.includes("/stakeholders/analytics/") ||
          url.includes("/stakeholders/matrix/") ||
          url.includes("/communication-plans/") ||
          url.includes(`/projects/${projectId}/members/`)),
    );
    monitor.allowConsoleError((text) => text.includes("status of 500"));

    await page.route(`**/api/v1/projects/${projectId}/stakeholders/analytics/**`, async (route) => {
      if (shouldFail.analytics) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: { code: "server_error", message: "Analytics failed" } }),
        });
        return;
      }
      await route.continue();
    });

    await page.route(`**/api/v1/projects/${projectId}/stakeholders/matrix/**`, async (route) => {
      if (shouldFail.matrix) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: { code: "server_error", message: "Matrix failed" } }),
        });
        return;
      }
      await route.continue();
    });

    await page.route(`**/api/v1/projects/${projectId}/communication-plans/**`, async (route) => {
      if (shouldFail.plans) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: { code: "server_error", message: "Plans failed" } }),
        });
        return;
      }
      await route.continue();
    });

    // Let the 1st /members/ call succeed (for usePermission), then fail subsequent calls until Retry!
    await page.route(`**/api/v1/projects/${projectId}/members/`, async (route) => {
      shouldFail.membersSeen += 1;
      if (shouldFail.membersSeen >= 2 && shouldFail.members) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: { code: "server_error", message: "Members failed" } }),
        });
        return;
      }
      await route.continue();
    });

    await page.addInitScript(() => localStorage.setItem("app-language", "en"));
    await page.goto(`${projectPath}/stakeholders?page_size=2`);
    await expect(page.getByTestId("stakeholders-page")).toBeVisible();

    // T058: Analytics error shows QueryErrorState & KPI shows '—' (NOT 0!) -> Retry recovers
    await expect(page.getByTestId("analytics-error-state")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("stakeholder-total-count")).toHaveText("—");
    shouldFail.analytics = false;
    await page.getByTestId("analytics-error-state").getByRole("button").click();
    await expect(page.getByTestId("analytics-error-state")).toHaveCount(0);
    await expect(page.getByTestId("stakeholder-total-count")).toHaveText("3");

    // T058: Matrix error shows QueryErrorState (NOT 0 badges or empty matrix) -> Retry recovers 25-cell grid
    await page.getByTestId("tab-r05-matrix").click();
    await expect(page.getByTestId("matrix-error-state")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("matrix-complete-badge")).toHaveCount(0);
    shouldFail.matrix = false;
    await page.getByTestId("matrix-error-state").getByRole("button").click();
    await expect(page.getByTestId("matrix-error-state")).toHaveCount(0);
    await expect(page.locator('[data-testid^="matrix-cell-"]')).toHaveCount(25);
    await expect(page.getByTestId("matrix-complete-badge")).toContainText("3");

    // T058: Plans error shows QueryErrorState & count badge shows '—' (NOT 0 or EmptyState) -> Retry recovers
    await expect(page.getByTestId("plans-error-state")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("comm-plans-count-badge")).toHaveText("—");
    shouldFail.plans = false;
    await page.getByTestId("plans-error-state").getByRole("button").click();
    await expect(page.getByTestId("plans-error-state")).toHaveCount(0);
    await expect(page.getByTestId("comm-plans-count-badge")).toHaveText("0");

    // T058: Members picker error shows inline error + Retry -> Retry recovers
    await expect(page.getByTestId("stakeholder-owner-load-error")).toBeVisible({ timeout: 15_000 });
    shouldFail.members = false;
    await page.getByTestId("stakeholder-owner-retry").click();
    await expect(page.getByTestId("stakeholder-owner-load-error")).toHaveCount(0);

    await page.unrouteAll({ behavior: "ignoreErrors" });

    // T059 Part 1: Navigate to page 2 (sole row = Gamma Contractor), delete it -> reconciles to page 1 (2 rows!)
    await expect(page.getByTestId(`stakeholder-row-${s1.id}`)).toBeVisible();
    await expect(page.getByTestId(`stakeholder-row-${s2.id}`)).toBeVisible();
    await page.getByTestId("stakeholder-page-next").click();
    await expect(page.getByTestId(`stakeholder-row-${s3.id}`)).toBeVisible();
    await expect(page.getByTestId(/^stakeholder-row-/)).toHaveCount(1);

    await page.getByTestId(`stakeholder-delete-${s3.id}`).click();
    await page.getByTestId("stakeholder-delete-confirm").click();
    await expect(page.getByTestId(`stakeholder-row-${s3.id}`)).toHaveCount(0);
    // Must automatically reconcile to page 1 showing s1 & s2 — NEVER empty state!
    await expect(page.getByTestId(`stakeholder-row-${s1.id}`)).toBeVisible();
    await expect(page.getByTestId(`stakeholder-row-${s2.id}`)).toBeVisible();
    await expect(page.getByTestId("stakeholder-pagination")).toContainText("Page 1 of 1");

    // T059 Part 2: Re-seed a 3rd contractor, filter role=contractor, go to page 2, reclassify sole row out of filter -> reconciles to page 1!
    const s4 = await createStakeholderViaApi(page, projectId, adminHeaders, {
      name: "Delta Contractor",
      role: "contractor",
      status: "active",
    });
    await selectRadixOption(page, "stakeholder-filter-role", "Contractor");
    await expect(page.getByTestId("stakeholder-page-next")).toBeEnabled();
    await page.getByTestId("stakeholder-page-next").click();
    await expect(page.getByTestId(`stakeholder-row-${s4.id}`)).toBeVisible();
    await expect(page.getByTestId(/^stakeholder-row-/)).toHaveCount(1);

    await page.getByTestId(`stakeholder-edit-${s4.id}`).click();
    await selectRadixOption(page, "stakeholder-role", "Consultant");
    await page.getByTestId("stakeholder-edit-submit").click();
    await expect(page.getByTestId("stakeholder-edit-form")).toBeHidden();
    // Sole row left the active contractor filter on page 2 -> reconciles to page 1 showing s1 & s2!
    await expect(page.getByTestId(`stakeholder-row-${s1.id}`)).toBeVisible();
    await expect(page.getByTestId(`stakeholder-row-${s2.id}`)).toBeVisible();
    await expect(page.getByTestId("stakeholder-pagination")).toContainText("Page 1 of 1");

    monitor.assertClean();
  });

  test("T057: full 25-position 5x5 matrix renders all populated positions cleanly on desktop and mobile", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const monitor = attachRuntimeMonitors(page);

    await loginAs(page, E2E_USERS.admin);
    const adminCreds = await getE2ECredentials(page, E2E_USERS.admin);
    const adminHeaders = { Authorization: `Bearer ${adminCreds.access}` };
    const projectPath = await createProjectViaApi(page);
    const projectId = projectPath.split("/").pop()!;

    // Seed all 25 (influence 1..5 x interest 1..5) coordinates
    for (let inf = 1; inf <= 5; inf += 1) {
      for (let intr = 1; intr <= 5; intr += 1) {
        await createStakeholderViaApi(page, projectId, adminHeaders, {
          name: `Cell-${inf}-${intr}`,
          role: "contractor",
          status: "active",
          influence: inf,
          interest: intr,
          phone: `0912000${inf}${intr}00`,
        });
      }
    }

    await page.addInitScript(() => localStorage.setItem("app-language", "en"));
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto(`${projectPath}/stakeholders`);
      await page.getByTestId("tab-r05-matrix").click();
      await expect(page.getByTestId("stakeholder-matrix-table")).toBeVisible();
      await expect(page.locator('[data-testid^="matrix-cell-"]')).toHaveCount(25);
      await expect(page.getByTestId("matrix-complete-badge")).toContainText("25");
      await expect(page.getByTestId("matrix-incomplete-badge")).toContainText("0");
      for (let inf = 1; inf <= 5; inf += 1) {
        for (let intr = 1; intr <= 5; intr += 1) {
          const cell = page.getByTestId(`matrix-cell-${inf}-${intr}`);
          await expect(cell).toContainText(`Cell-${inf}-${intr}`);
          await expect(cell).not.toContainText(`0912000${inf}${intr}00`);
        }
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `Full matrix overflow at ${vp.width}px (${overflow}px)`).toBeLessThanOrEqual(
        2,
      );
    }

    monitor.assertClean();
  });
});
