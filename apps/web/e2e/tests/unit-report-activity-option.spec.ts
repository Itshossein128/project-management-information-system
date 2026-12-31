import { expect, test } from "@playwright/test";
import { E2E_USERS, getE2ECredentials, loginAs } from "../helpers/auth";
import { createProjectViaApi, createRootWbs, reportApproverHeaders } from "../helpers/project";
import { markToursSeen } from "../helpers/tour";

test("unit reporter creates a persistent WBS activity and saves its ID in the report", async ({ page }) => {
  test.setTimeout(90_000);
  await markToursSeen(page, "unit-report-buildings", "unit-report-activities", "department-buildings");
  await loginAs(page, E2E_USERS.admin);
  const project = await createProjectViaApi(page);
  await reportApproverHeaders(page, project.split("/").pop()!);
  const wbs = await createRootWbs(page, project, { name: "فونداسیون" });
  const second = await createRootWbs(page, project, { code: "2", name: "سقف" });
  const admin = await getE2ECredentials(page, E2E_USERS.admin);
  const reporter = await getE2ECredentials(page, E2E_USERS.visitor);
  const api = "http://127.0.0.1:8000/api/v1";
  const headers = { Authorization: `Bearer ${admin.access}` };
  const roles = await page.request.get(`${api}/roles/`, { headers });
  const role = (await roles.json()).find((r: { role_name: string }) => r.role_name === "buildings_reporter");
  const member = await page.request.post(`${api}${project}/members/`, {
    headers, data: { user_id: reporter.user.id, role_ids: [role.id] },
  });
  expect(member.ok(), await member.text()).toBeTruthy();

  await loginAs(page, E2E_USERS.visitor);
  await page.goto(`${project}/buildings?date=2026-06-15`);
  await page.locator("#button-createUnitReportDraft").click();
  const selectWbs = async (id: string) => {
    await page.locator("#select-unitActivityWbs").click();
    await page.locator(`#option-unitActivityWbs-${id}`).click();
  };
  await selectWbs(wbs);
  const field = page.locator("#select-unitActivityRef");
  const search = page.locator("#input-unitActivityRefSearch");
  const add = page.locator("#button-unitActivityRefAddCustom");
  await field.click();
  const name = "اجرای ستون آزمایشی";
  await search.fill(name);
  await page.route("**/activity-options/", (route) => route.fulfill({ status: 403, json: {} }), { times: 1 });
  await add.click();
  await expect(page.locator("#popover-unitActivityRef [role=alert]")).toBeVisible();
  await expect(search).toHaveValue(name);
  await expect(field).not.toContainText(name);

  const created = page.waitForResponse((res) => res.url().endsWith("/activity-options/") && res.status() === 201);
  await search.press("Enter");
  const option = await (await created).json();
  expect(option.wbs_id).toBe(wbs);
  await expect(field).toContainText(name);
  await selectWbs(second);
  await field.click();
  await expect(page.locator(`#option-unitActivityRef-${option.activity_id}`)).toHaveCount(0);
  await search.press("Escape");
  await selectWbs(wbs);
  await field.click();
  await page.locator(`#option-unitActivityRef-${option.activity_id}`).click();
  await page.locator("#input-unitActivityQuantity").fill("5");
  const saved = page.waitForResponse((res) => res.url().endsWith("/activities/") && res.request().method() === "POST");
  await page.locator("#button-saveUnitActivityRow").click();
  const response = await saved;
  expect(response.status(), await response.text()).toBe(201);
  expect((await response.json())[0].activity_ref).toBe(option.activity_id);
  await page.reload();
  await expect(page.getByTestId("unit-activity-row")).toContainText(name);
  await selectWbs(wbs);
  await field.click();
  const persisted = page.locator(`#option-unitActivityRef-${option.activity_id}`);
  await expect(persisted).toBeVisible();
  await page.context().setOffline(true);
  await expect(add).toBeDisabled();
  await persisted.click();
  await expect(field).toContainText(name);
  await page.context().setOffline(false);

  // The project manager corrects the name in Planning. The reporter then sees
  // the same activity ID with its corrected name when preparing another day.
  await loginAs(page, E2E_USERS.approver);
  await page.goto(`${project}/activities`);
  const gridRow = page.getByRole("row").filter({ hasText: name });
  await expect(gridRow).toHaveCount(1);
  await gridRow.getByRole("button", { name: new RegExp(option.activity_code) }).click();
  const corrected = "اجرای ستون فونداسیون";
  await page.locator("#act-name").fill(corrected);
  await page.getByRole("button", { name: "ذخیره", exact: true }).and(page.locator('button[data-variant="default"]')).click();
  await expect(page.getByRole("row").filter({ hasText: option.activity_code })).toContainText(corrected);

  await loginAs(page, E2E_USERS.visitor);
  await page.goto(`${project}/buildings?date=2026-06-16`);
  await page.locator("#button-createUnitReportDraft").click();
  await selectWbs(wbs);
  await field.click();
  await expect(persisted).toContainText(corrected);
  await expect(page.locator("#listbox-unitActivityRef [role=option]")).toHaveCount(1);
});
