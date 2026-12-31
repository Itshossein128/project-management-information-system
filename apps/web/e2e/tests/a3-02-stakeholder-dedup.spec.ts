import { expect, test } from "@playwright/test";
import { E2E_USERS, getE2ECredentials, loginAs } from "../helpers/auth";
import { createProjectViaApi, reportApproverHeaders } from "../helpers/project";

for (const language of ["fa", "en"]) {
  test(`stakeholder identity, warnings, history and redacted editing (${language})`, async ({
    page,
  }) => {
    test.setTimeout(90000);
    await loginAs(page);
    const project = await createProjectViaApi(page);
    const id = project.split("/").pop()!;
    const api = "http://127.0.0.1:8000/api/v1" + project;
    const headers = {
      Authorization: "Bearer " + (await getE2ECredentials(page)).access,
    };
    await reportApproverHeaders(page, id);
    const editor = await getE2ECredentials(page, E2E_USERS.approver);
    for (const permission_codename of [
      "view_sensitive_contacts",
      "view_deleted_stakeholders",
    ]) {
      const response = await page.request.post(
        api + "/members/" + editor.user.id + "/permissions/",
        {
          headers,
          data: { permission_codename, is_granted: false },
        },
      );
      expect(response.ok(), await response.text()).toBeTruthy();
    }
    await page.addInitScript(
      (lang) => localStorage.setItem("app-language", lang),
      language,
    );
    await page.goto(project + "/stakeholders");
    const field = (key: string) => page.getByTestId("stakeholder-" + key);
    const name = field("name");
    const identity = field("identity-number");
    const submit = field("create-submit");
    const error = field("duplicate-error");
    const create = async () => {
      const result = page.waitForResponse(
        (r) =>
          r.url().endsWith("/stakeholders/") && r.request().method() === "POST",
      );
      await submit.click();
      const response = await result;
      expect(response.status(), await response.text()).toBe(201);
      const data = await response.json();
      await expect(field("row-" + data.id)).toBeVisible();
      return data.id as string;
    };
    await name.fill("Kian");
    await field("entity-type").selectOption("person");
    await identity.fill("1111111111");
    await submit.click();
    await expect(error).toContainText(
      language === "fa" ? "۱۰ رقمی" : "10-digit",
    );
    await identity.fill("1234567891");
    await field("email").fill("kian@example.com");
    await field("phone").fill("09123456789");
    const first = await create();
    await name.fill("Other");
    await field("entity-type").selectOption("person");
    await identity.fill("۱۲۳۴۵۶۷۸۹۱");
    await submit.click();
    await expect(error).toContainText(language === "fa" ? "فعالی" : "active");
    await expect(field("duplicate-confirm")).toBeHidden();
    await expect(identity).toHaveValue("۱۲۳۴۵۶۷۸۹۱");
    await identity.fill("");
    await name.fill("Kian");
    await field("phone").fill("+989123456789");
    await submit.click();
    await expect(field("duplicate-warning")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(field("duplicate-warning")).toBeHidden();
    await expect(name).toHaveValue("Kian");
    await submit.click();
    await field("duplicate-confirm").click();
    await expect(page.getByTestId(/^stakeholder-row-/)).toHaveCount(2);
    const second = await page
      .getByTestId(/^stakeholder-row-/)
      .evaluateAll(
        (rows, firstId) =>
          rows
            .map((row) =>
              row.getAttribute("data-testid")!.slice("stakeholder-row-".length),
            )
            .find((key) => key !== firstId)!,
        first,
      );
    await field("edit-" + second).click();
    await identity.fill("1234567891");
    await field("edit-submit").click();
    await expect(error).toBeVisible();
    await identity.fill("");
    await name.fill("Separate");
    await field("edit-submit").click();
    await expect(field("row-" + second)).toContainText("Separate");
    await field("edit-" + second).click();
    await expect(field("edit-form")).toBeVisible();
    await name.fill("Kian");
    await field("edit-submit").click();
    await field("duplicate-cancel").click();
    await expect(name).toHaveValue("Kian");
    await field("edit-submit").click();
    await field("duplicate-confirm").click();
    await expect(field("row-" + second)).toContainText("Kian");
    await field("delete-" + first).click();
    await expect(field("delete-dialog")).toBeVisible();
    await field("delete-confirm").click();
    await expect(field("row-" + first)).toHaveCount(0);
    await name.fill("Replacement");
    await field("entity-type").selectOption("person");
    await identity.fill("1234567891");
    await field("email").fill("private@example.com");
    await field("phone").fill("09122222222");
    const replacement = await create();
    await expect(field("deleted-history-notice")).toBeVisible();
    await loginAs(page, E2E_USERS.approver);
    await page.goto(project + "/stakeholders");
    await field("edit-" + replacement).click();
    for (const key of ["identity-number", "phone", "email"])
      await expect(field(key)).toHaveValue("");
    await name.fill("Updated");
    const patch = page.waitForRequest(
      (r) => r.method() === "PATCH" && r.url().endsWith(replacement + "/"),
    );
    await field("edit-submit").click();
    const sent = (await patch).postDataJSON();
    for (const key of ["identity_number", "phone", "email"])
      expect(sent).not.toHaveProperty(key);
    await expect(field("row-" + replacement)).toContainText("Updated");
    await expect(field("deleted-history-notice")).toHaveCount(0);
    const saved = await page.request.get(
      api + "/stakeholders/" + replacement + "/",
      { headers },
    );
    expect(await saved.json()).toMatchObject({
      name: "Updated",
      identity_number: "1234567891",
      phone: "09122222222",
      email: "private@example.com",
    });
  });
}
