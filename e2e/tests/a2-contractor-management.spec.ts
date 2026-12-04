import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Locator, type Page, type TestInfo } from "@playwright/test";

const api = process.env.A2_E2E_API;
const manifestPath = process.env.A2_E2E_FIXTURES;
const fixtures = manifestPath ? JSON.parse(readFileSync(manifestPath, "utf8")) : undefined;
const sessionByActor = new Map<string, Session>();
type Language = "fa" | "en";
type Session = { access: string; refresh: string; user: unknown };
const ui = {
  fa: {
    title: "پیمانکاران فرعی", search: "جست‌وجو", status: "وضعیت", risk: "فقط در خطر",
    clear: "پاک کردن فیلترها", add: "افزودن پیمانکار فرعی", edit: "ویرایش پرونده",
    contract: "قرارداد", company: "نام شرکت", save: "ذخیره", none: "بدون قرارداد",
    keep: "پیوند فعلی را نگه دار", unavailable: "پیوند قرارداد در دسترس نیست", invalid: "قرارداد انتخاب‌شده دیگر در دسترس نیست. قرارداد دیگری انتخاب کنید.",
    headers: ["شناسه", "نام شرکت", "رشته", "وضعیت", "نشان ریسک"],
    listExtras: ["آخرین نمره", "طلب معوق"],
    dossierExtras: ["مسئول", "تلفن", "مبلغ مؤثر قرارداد", "طلب معوق", "سپرده حسن انجام", "تاریخ آخرین نمره", "آخرین نمره"],
    active: "فعال", atRisk: "در خطر", scoreDate: "1402/10/11", warnings: "هشدارها",
  },
  en: {
    title: "Subcontractors", search: "Search", status: "Status", risk: "At risk only",
    clear: "Clear filters", add: "Add subcontractor", edit: "Edit record",
    contract: "Contract", company: "Company name", save: "Save", none: "No contract",
    keep: "Keep the current link", unavailable: "Contract link is unavailable", invalid: "The selected contract is no longer available. Choose another contract.",
    headers: ["ID", "Company", "Discipline", "Status", "Risk"],
    listExtras: ["Latest score", "Outstanding"],
    dossierExtras: ["Responsible person", "Phone", "Effective contract amount", "Outstanding", "Retention held", "Latest score date", "Latest score"],
    active: "Active", atRisk: "At risk", scoreDate: "2024-01-01", warnings: "Warnings",
  },
};

const webList = (project: string) => `/projects/${project}/subcontractors`;
const apiList = (project: string) => `${api}/v1/projects/${project}/subcontractors/`;

async function signIn(request: APIRequestContext, page: Page, username: string, language: Language) {
  let session = sessionByActor.get(username);
  if (!session) {
    const response = await request.post(`${api}/auth/login/`, {
      data: { username, password: fixtures.password },
    });
    expect(response.status()).toBe(200);
    session = (await response.json()) as Session;
    sessionByActor.set(username, session);
  }
  await page.context().addCookies([{
    name: "auth_token", value: session.access, url: process.env.A2_E2E_WEB!, sameSite: "Lax",
  }]);
  await page.addInitScript(({ session, language }) => {
    localStorage.setItem("app-language", language);
    localStorage.setItem("i18nextLng", language);
    localStorage.setItem("auth_access_token", session.access);
    localStorage.setItem("auth_refresh_token", session.refresh);
    localStorage.setItem("auth_user", JSON.stringify(session.user));
  }, { session, language });
  return { Authorization: `Bearer ${session.access}` };
}

async function selectLanguage(page: Page, language: Language) {
  const button = page.locator(`#button-language-${language}`);
  await expect(button).toBeVisible();
  if (await button.getAttribute("aria-checked") !== "true") await button.click();
  await expect(button).toHaveAttribute("aria-checked", "true");
}

async function assertRows(page: Page, ...keys: string[]) {
  await expect(page.getByTestId("subcontractor-count")).toHaveText(String(keys.length));
  const rows = page.getByTestId(/^subcontractor-row-/);
  await expect(rows).toHaveCount(keys.length);
  const ids = await rows.evaluateAll((elements) =>
    elements.map((row) => row.getAttribute("data-testid")!.replace("subcontractor-row-", "")),
  );
  expect(ids.sort()).toEqual(keys.map((key) => fixtures.records[key]).sort());
}

async function setFilters(page: Page, language: Language) {
  await page.getByRole("checkbox", { name: ui[language].risk, exact: true }).press("Space");
  await choose(page, ui[language].status, ui[language].active);
  const search = page.getByLabel(ui[language].search, { exact: true });
  await search.focus();
  await search.fill("شرق");
}

async function choose(page: Page, label: string, value: string) {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: value, exact: true }).click();
}

async function workbook(page: Page, button: Locator, info: TestInfo, file: string) {
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  expect(download.suggestedFilename()).toMatch(/^(subcontractors|subcontractor-[a-f0-9-]+)\.xlsx$/);
  const path = info.outputPath(file);
  await download.saveAs(path);
  await info.attach(file, { path, contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  return JSON.parse(execFileSync("apps/api/.venv/bin/python", ["e2e/fixtures/check_a2_workbook.py", path], { encoding: "utf8" }));
}

test.describe("A.2 contractor management", () => {
  test.skip(!fixtures, "Seed the isolated A.2 browser fixture");

  for (const language of ["fa", "en"] as const) {
    const label = ui[language];

    test(`search and bilingual workbook match for manager and base export observer [${language}]`, async ({ page, browser, request }, info) => {
      await signIn(request, page, fixtures.manager, language);
      await page.goto(webList(fixtures.project_a));
      await selectLanguage(page, language);
      await expect(page.getByRole("heading", { name: label.title, exact: true })).toBeVisible();
      await assertRows(page, "S-A1", "S-A2", "S-A3", "S-A4", "S-A5");
      const search = page.getByLabel(label.search, { exact: true });
      await search.fill("ندا");
      await assertRows(page, "S-A1");
      await expect(search).toBeFocused();
      await search.fill("09121111111");
      await assertRows(page);
      await search.fill("شرق");
      await assertRows(page, "S-A1", "S-A2", "S-A3", "S-A4");
      await page.reload();
      await expect(page.getByTestId(`subcontractor-row-${fixtures.records["S-A1"]}`)).toBeVisible();
      await setFilters(page, language);
      await assertRows(page, "S-A1", "S-A2");
      const listButton = page.getByTestId("export-subcontractor-list");
      const dossierButton = page.getByTestId("export-subcontractor-dossier");
      const list = await workbook(page, listButton, info, "manager-list.xlsx");
      expect(list.headers).toEqual([...label.headers, ...label.listExtras]);
      expect(list.rows.map((row: unknown[]) => row[0]).sort()).toEqual([fixtures.records["S-A1"], fixtures.records["S-A2"]].sort());
      const a1 = list.rows.find((row: unknown[]) => row[0] === fixtures.records["S-A1"]);
      expect(a1).toEqual([fixtures.records["S-A1"], "سازه شرق", null, label.active, label.atRisk, 8, 0]);
      await assertRows(page, "S-A1", "S-A2");
      await search.clear();
      await assertRows(page, "S-A1", "S-A2", "S-A5");
      await page.getByRole("button", { name: label.clear }).click();
      await assertRows(page, "S-A1", "S-A2", "S-A3", "S-A4", "S-A5");
      await search.fill("no match A2");
      await assertRows(page);
      expect(await workbook(page, listButton, info, "empty-list.xlsx")).toEqual({ headers: list.headers, rows: [] });
      await page.goto(`${webList(fixtures.project_a)}/${fixtures.records["S-A1"]}`);
      await expect(page.getByRole("cell", { name: label.scoreDate, exact: true })).toBeVisible();
      await page.getByRole("tab", { name: label.warnings, exact: true }).click();
      await expect(page.getByTestId("warning-date").first()).toHaveText(label.scoreDate);
      const dossier = await workbook(page, dossierButton, info, "manager-record.xlsx");
      expect(dossier.headers).toEqual([...label.headers, ...label.dossierExtras]);
      expect(dossier.rows).toEqual([[...a1.slice(0, 5), "ندا صادقی", "09121111111", 1000, 0, 0, label.scoreDate, 8]]);

      const observer = await browser.newPage({ baseURL: process.env.A2_E2E_WEB });
      try {
        await signIn(request, observer, fixtures.observer, language);
        await observer.goto(webList(fixtures.project_a));
        await selectLanguage(observer, language);
        await setFilters(observer, language);
        await assertRows(observer, "S-A1");
        await observer.getByLabel(label.search, { exact: true }).fill("ندا");
        await assertRows(observer);
        await observer.getByLabel(label.search, { exact: true }).fill("شرق");
        await assertRows(observer, "S-A1");
        const baseList = await workbook(observer, observer.getByTestId("export-subcontractor-list"), info, "observer-list.xlsx");
        expect(baseList).toEqual({ headers: label.headers, rows: [a1.slice(0, 5)] });
        await observer.goto(`${webList(fixtures.project_a)}/${fixtures.records["S-A1"]}`);
        await expect(observer.getByText("09121111111")).toHaveCount(0);
        const baseDossier = await workbook(observer, observer.getByTestId("export-subcontractor-dossier"), info, "observer-record.xlsx");
        expect(baseDossier).toEqual(baseList);
      } finally {
        await observer.close();
      }
    });

  }

  for (const language of ["fa", "en"] as const) {
    const label = ui[language];

    test(`contract selection refreshes after stale link and preserves inputs [${language}]`, async ({ page, request }) => {
      const headers = await signIn(request, page, fixtures.manager, language);
      await page.goto(webList(fixtures.project_a));
      await selectLanguage(page, language);
      await page.getByRole("button", { name: label.add }).click();
      const contract = page.getByRole("combobox", { name: label.contract, exact: true });
      const staleId = fixtures.contracts[`C-stale-${language}`];
      const company = `A2 recovery ${language}`;
      await page.getByLabel(label.company, { exact: true }).fill(company);
      await contract.click();
      for (const excluded of ["C-AX", "C-AM", "C-B1"]) {
        await expect(page.getByRole("option", { name: excluded, exact: true })).toHaveCount(0);
      }
      await page.getByRole("option", { name: "C-A1", exact: true }).click();
      const save = page.getByRole("button", { name: label.save, exact: true });
      await save.click();
      await expect(page.getByRole("heading", { name: company, exact: true })).toBeVisible();
      const detail = page.url();
      await page.getByRole("button", { name: label.edit }).click();
      await choose(page, label.contract, "C-A2");
      await save.click();
      await expect(page.getByText(`${label.contract}: C-A2`, { exact: true })).toBeVisible();
      await page.reload();
      await expect(page).toHaveURL(detail);
      await expect(page.getByText(`${label.contract}: C-A2`, { exact: true })).toBeVisible();
      await page.getByRole("button", { name: label.edit }).click();
      await choose(page, label.contract, `C-stale-${language}`);
      const projectContracts = `${api}/v1/projects/${fixtures.project_a}/contracts/`;
      const deleted = await request.delete(`${projectContracts}${staleId}/`, { headers });
      expect(deleted.status()).toBe(204);
      const revised = `${company} revised`;
      await page.getByLabel(label.company, { exact: true }).fill(revised);
      await save.click();
      await expect(page.getByText(label.invalid, { exact: true })).toBeVisible();
      await expect(page.getByLabel(label.company, { exact: true })).toHaveValue(revised);
      await contract.click();
      await expect(page.getByRole("option", { name: `C-stale-${language}`, exact: true })).toHaveCount(0);
      await page.getByRole("option", { name: label.none, exact: true }).click();
      await save.click();
      await expect(page.getByRole("heading", { name: revised, exact: true })).toBeVisible();
      await expect(page.getByText(label.none, { exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByText(label.none, { exact: true })).toBeVisible();

      const id = new URL(detail).pathname.split("/").at(-1);
      const record = apiList(fixtures.project_a) + id + "/";
      const legacy = fixtures.contracts[`C-legacy-${language}`];
      const linked = await request.patch(record, { headers, data: { contract: legacy } });
      expect(linked.status()).toBe(200);
      expect((await request.delete(`${projectContracts}${legacy}/`, { headers })).status()).toBe(204);
      await page.reload();
      await expect(page.getByText(label.unavailable, { exact: true })).toBeVisible();
      await page.getByRole("button", { name: label.edit }).click();
      await expect(contract).toHaveText(label.keep);
      expect((await request.delete(record, { headers })).status()).toBe(204);
    });
  }

  test("latest filter owns the downloadable result when responses finish in reverse order", async ({ page, request }, info) => {
    await signIn(request, page, fixtures.manager, "en");
    await page.goto(webList(fixtures.project_a));
    await selectLanguage(page, "en");
    await expect(page.getByTestId("export-subcontractor-list")).toBeEnabled();
    const search = page.getByLabel("Search", { exact: true });
    const button = page.getByTestId("export-subcontractor-list");

    const delayed = (query: string) => {
      let release!: () => void;
      let intercepted!: () => void;
      let completed!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const started = new Promise<void>((resolve) => { intercepted = resolve; });
      const finished = new Promise<void>((resolve) => { completed = resolve; });
      const routeReady = page.route(
        (url) => url.pathname.endsWith("/subcontractors/") && url.searchParams.get("q") === query,
        async (route) => {
          intercepted();
          try {
            const response = await route.fetch();
            await gate;
            await route.fulfill({ response });
          } finally {
            completed();
          }
        },
      );
      return { routeReady, started, release, finished };
    };

    const older = delayed("شرق");
    const newer = delayed("ندا");
    await Promise.all([older.routeReady, newer.routeReady]);
    try {
      await search.fill("شرق");
      await older.started;
      await expect(button).toBeDisabled();
      await search.fill("ندا");
      await newer.started;
      await expect(button).toBeDisabled();
      newer.release();
      await newer.finished;
      await assertRows(page, "S-A1");
      older.release();
      await older.finished;
      await assertRows(page, "S-A1");
      const file = await workbook(page, button, info, "latest-filter.xlsx");
      expect(file.rows.map((row: unknown[]) => row[0])).toEqual([fixtures.records["S-A1"]]);
    } finally {
      older.release();
      newer.release();
    }
  });

  test("base observer and project B member see only their permitted actions and rows", async ({ page, browser, request }) => {
    const headers = await signIn(request, page, fixtures.base, "en");
    await page.goto(webList(fixtures.project_a));
    await expect(page.getByTestId("subcontractor-count")).toBeVisible();
    await expect(page.getByTestId("export-subcontractor-list")).toHaveCount(0);
    await page.goto(`${webList(fixtures.project_a)}/${fixtures.records["S-A1"]}`);
    await expect(page.getByRole("heading", { name: "سازه شرق", exact: true })).toBeVisible();
    await expect(page.getByTestId("export-subcontractor-dossier")).toHaveCount(0);
    for (const endpoint of ["export.xlsx", `${fixtures.records["S-A1"]}/export.xlsx`]) {
      const denied = await request.get(apiList(fixtures.project_a) + endpoint, { headers });
      expect(denied.status()).toBe(403);
      expect(denied.headers()["content-disposition"]).toBeUndefined();
    }

    const member = await browser.newPage({ baseURL: process.env.A2_E2E_WEB });
    try {
      const memberHeaders = await signIn(request, member, fixtures.member_b, "fa");
      await member.goto(webList(fixtures.project_b));
      await setFilters(member, "fa");
      await assertRows(member, "S-B1");
      expect((await request.get(apiList(fixtures.project_a), { headers: memberHeaders })).status()).toBe(403);
      expect((await request.get(apiList(fixtures.project_a) + `${fixtures.records["S-B1"]}/`, { headers })).status()).toBe(404);
    } finally {
      await member.close();
    }
  });

  test("reference and operational identities remain independent in both projects", async ({ page, browser, request }) => {
    const projectB = await browser.newPage({ baseURL: process.env.A2_E2E_WEB });
    try {
      for (const [actorPage, side, actor] of [[page, "a", fixtures.manager], [projectB, "b", fixtures.member_b]] as const) {
        const headers = await signIn(request, actorPage, actor, "fa");
        const project = fixtures[`project_${side}`];
        const reference = `${api}/v1/projects/${project}/stakeholders/${fixtures.references[side]}/`;
        const before = await request.get(reference, { headers });
        expect(before.status()).toBe(200);
        const row = await before.json();
        await actorPage.goto(`/projects/${project}/stakeholders`);
        await expect(actorPage.getByTestId("stakeholders-page").getByText("سازه شرق", { exact: true }).first()).toBeVisible();
        await actorPage.goto(webList(project));
        await expect(actorPage.getByTestId(`subcontractor-row-${fixtures.records[side === "a" ? "S-A1" : "S-B1"]}`)).toBeVisible();
        expect(row.id).not.toBe(fixtures.records[side === "a" ? "S-A1" : "S-B1"]);
        const company = `A2 independent ${side}`;
        await actorPage.getByRole("button", { name: ui.fa.add }).click();
        await actorPage.getByLabel(ui.fa.company, { exact: true }).fill(company);
        await actorPage.getByRole("button", { name: ui.fa.save, exact: true }).click();
        await expect(actorPage.getByRole("heading", { name: company, exact: true })).toBeVisible();
        await actorPage.reload();
        await expect(actorPage.getByText(ui.fa.none, { exact: true })).toBeVisible();
        expect(await (await request.get(reference, { headers })).json()).toEqual(row);
      }
    } finally {
      await projectB.close();
    }
  });

  test("evaluation and warning changes persist after reload", async ({ page, request }) => {
    const project = fixtures.project_a;
    const id = fixtures.records["S-A3"];
    const headers = await signIn(request, page, fixtures.manager, "en");
    const detailApi = `${apiList(project)}${id}/`;
    const reason = "Synthetic written warning for browser verification";
    await page.goto(`${webList(project)}/${id}`);
    await selectLanguage(page, "en");
    await page.getByRole("button", { name: "Add evaluation", exact: true }).first().click();
    await page.getByLabel("Notes", { exact: true }).fill("Synthetic browser evaluation");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Evaluation saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("row").filter({ hasText: "7.0" })).toHaveCount(1);

    await page.getByRole("tab", { name: "Warnings" }).click();
    await page.getByRole("button", { name: "Issue warning", exact: true }).first().click();
    await page.getByLabel("Reason", { exact: true }).fill(reason);
    await page.getByRole("button", { name: "Submit", exact: true }).click();
    await expect(page.getByText(reason, { exact: true })).toBeVisible();
    const warning = await (await request.get(detailApi, { headers })).json();
    expect(warning.risk_flag).toBe(true);

    await page.getByRole("button", { name: "Save resolution", exact: true }).click();
    await page.getByLabel("Resolution notes", { exact: true }).fill("Synthetic resolution");
    await page.getByRole("button", { name: "Save resolution", exact: true }).last().click();
    await expect(page.getByTestId("warning-resolved-date")).toBeVisible();
    await page.reload();
    await page.getByRole("tab", { name: "Warnings" }).click();
    await expect(page.getByText(reason, { exact: true })).toBeVisible();
    await expect(page.getByTestId("warning-resolved-date")).toBeVisible();
    const resolved = await (await request.get(detailApi, { headers })).json();
    expect(resolved.risk_flag).toBe(false);
    expect(resolved.warnings).toEqual([
      expect.objectContaining({ reason, resolved: true, resolution_notes: "Synthetic resolution" }),
    ]);
  });
});
