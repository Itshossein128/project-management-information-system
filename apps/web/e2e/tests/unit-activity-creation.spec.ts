import { expect, test, type Page } from "@playwright/test";
import { E2E_USERS, getE2ECredentials, loginAs } from "../helpers/auth";
import { createProjectViaApi, createRootWbs } from "../helpers/project";
import { markToursSeen } from "../helpers/tour";

const title = "لوله کشی تاسیسات برقی بلوک آزمایشی";
const date = "2026-12-28";

async function setup(page: Page) {
  await markToursSeen(page, "department-electrical", "unit-report-activities", "unit-report-measurement-error");
  await loginAs(page);
  const base = await createProjectViaApi(page);
  const api = "http://127.0.0.1:8000/api/v1" + base;
  const headers = { Authorization: `Bearer ${(await getE2ECredentials(page)).access}` };
  await createRootWbs(page, base, { code: "1", name: "بلوک قبلی" });
  const wbsId = await createRootWbs(page, base, { code: "2", name: "بلوک آزمایشی جدید" });
  const contractor = await page.request.post(api + "/stakeholders/", { headers, data: { name: "پیمانکار آزمایشی", role: "contractor" } });
  expect(contractor.ok(), await contractor.text()).toBeTruthy();
  return { base, api, headers, wbsId, contractorId: (await contractor.json()).id as string };
}

async function openDraft(page: Page, base: string, wbsId: string) {
  await page.goto(`${base}/electrical?date=${date}`, { waitUntil: "domcontentloaded" });
  await page.locator("#button-createUnitReportDraft").click();
  await expect(page.locator("#form-unitReportActivityRow")).toBeVisible();
  await page.locator("#select-unitActivityWbs").click();
  await page.locator(`#option-unitActivityWbs-${wbsId}`).click();
}

async function searchNewActivity(page: Page) {
  await page.locator("#select-unitActivityRef").click();
  await page.locator("#input-unitActivityRefSearch").fill(title);
}

test.setTimeout(120_000);

test("new electrical WBS: failed activity creation does not select text; retry saves the real UUID", async ({ page }) => {
  const { base, api, headers, wbsId, contractorId } = await setup(page);
  await openDraft(page, base, wbsId);
  await searchNewActivity(page);
  await page.route(api + "/units/electrical/daily-reports/*/activity-options/", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fulfill({ status: 503, json: { error: { code: "temporarily_unavailable", message: "Temporary failure" } } });
  }, { times: 1 });
  await page.locator("#button-unitActivityRefAddCustom").click();
  // Before the fix the failed request closes the popover and commits the typed name as a UUID.
  await expect(page.locator("#popover-unitActivityRef").getByRole("alert")).toBeVisible();
  await expect(page.locator("#input-unitActivityRefSearch")).toHaveValue(title);
  await expect(page.locator("#select-unitActivityRef")).not.toContainText(title);
  const createdResponse = page.waitForResponse(r => r.url().startsWith(api + "/units/electrical/daily-reports/") && r.url().endsWith("/activity-options/") && r.request().method() === "POST");
  await page.locator("#button-unitActivityRefAddCustom").click();
  const created = await createdResponse;
  expect(created.status(), await created.text()).toBe(201);
  const activity = await created.json();
  expect(activity.wbs_id).toBe(wbsId);
  await expect(page.locator("#select-unitActivityRef")).toContainText(title);
  await page.locator("#select-unitActivityContractor").click();
  await page.locator(`#option-unitActivityContractor-${contractorId}`).click();
  const savedResponse = page.waitForResponse(r => r.url().includes("/units/electrical/daily-reports/") && r.url().endsWith("/activities/") && r.request().method() === "POST");
  await page.locator("#button-saveUnitActivityRow").click();
  const saved = await savedResponse;
  expect(saved.request().postDataJSON().activity_ref).toBe(activity.activity_id);
  expect(saved.request().postDataJSON().activity_description).toBe(title);
  expect(saved.status(), await saved.text()).toBe(201);
  await expect(page.getByTestId("unit-activity-row")).toContainText(title);
  await page.reload();
  await expect(page.getByTestId("unit-activity-row")).toContainText(title);
  const catalog = await page.request.get(api + "/activities/", { headers });
  expect(catalog.ok()).toBeTruthy();
});

test("electrical reporter creates a real option within a draft without gaining planning access", async ({ page }) => {
  const { base, api, headers, wbsId, contractorId } = await setup(page);
  const reporter = await getE2ECredentials(page, E2E_USERS.visitor);
  const rolesResponse = await page.request.get("http://127.0.0.1:8000/api/v1/roles/", { headers });
  expect(rolesResponse.ok()).toBeTruthy();
  const role = ((await rolesResponse.json()) as { id: string; role_name: string }[]).find(r => r.role_name === "electrical_reporter");
  expect(role).toBeTruthy();
  const member = await page.request.post(api + "/members/", { headers, data: { user_id: reporter.user.id, role_ids: [role!.id] } });
  expect(member.ok(), await member.text()).toBeTruthy();
  await loginAs(page, E2E_USERS.visitor);
  await openDraft(page, base, wbsId);
  await searchNewActivity(page);
  const direct = await page.request.post(api + "/activities/", {
    headers: { Authorization: `Bearer ${reporter.access}` },
    data: { wbs_id: wbsId, activity_code: "ELEC-TEST", activity_name: title, status: "in_progress" },
  });
  expect(direct.status()).toBe(403);
  const createdResponse = page.waitForResponse(r =>
    r.url().startsWith(api + "/units/electrical/daily-reports/") &&
    r.url().endsWith("/activity-options/") && r.request().method() === "POST",
  );
  await page.keyboard.press("Enter");
  const created = await createdResponse;
  expect(created.status(), await created.text()).toBe(201);
  const activityId = (await created.json()).activity_id;
  await expect(page.locator("#select-unitActivityRef")).toContainText(title);
  await page.reload();
  await page.locator("#select-unitActivityWbs").click();
  await page.locator(`#option-unitActivityWbs-${wbsId}`).click();
  await page.locator("#select-unitActivityRef").click();
  await page.locator(`#option-unitActivityRef-${activityId}`).click();
  await page.locator("#select-unitActivityContractor").click();
  await page.locator(`#option-unitActivityContractor-${contractorId}`).click();
  const savedResponse = page.waitForResponse(r => r.url().includes("/units/electrical/daily-reports/") && r.url().endsWith("/activities/") && r.request().method() === "POST");
  await page.locator("#button-saveUnitActivityRow").click();
  const saved = await savedResponse;
  expect(saved.request().postDataJSON().activity_ref).toBe(activityId);
  expect(saved.status(), await saved.text()).toBe(201);
  await expect(page.getByTestId("unit-activity-row")).toContainText(title);
});
