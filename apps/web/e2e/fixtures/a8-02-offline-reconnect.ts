/**
 * A.8.02 scenario fixture — identities from seed_a8_02_offline_reconnect_fixture.
 * Preparation uses server paths only (no browser queue / conflict injection).
 */
import { readFileSync } from "node:fs";
import type { APIRequestContext, Page } from "@playwright/test";

export const A802_API_BASE =
  process.env.A802_API_BASE_URL ?? "http://127.0.0.1:58000/api";

const credentialFile = process.env.A802_TEST_CREDENTIALS_FILE;
const passwords = credentialFile
  ? JSON.parse(readFileSync(credentialFile, "utf8")) as Record<string, unknown>
  : {};

function fixturePassword(actor: string): string {
  const password = passwords[actor];
  if (typeof password === "string" && password.length > 0) return password;
  if (!credentialFile && ["127.0.0.1", "localhost", "[::1]"].includes(new URL(A802_API_BASE).hostname)) {
    return "devpass123";
  }
  throw new Error(`A802_TEST_CREDENTIALS_FILE must supply a password for ${actor}`);
}

export const A8_02_FIXTURE = {
  projectId: "a8020000-0000-0000-0000-000000000001",
  projectCode: "SIM-A8-02",
  unit: "mechanical" as const,
  activityId: "a8020000-0000-0000-0000-000000000010",
  stakeholderId: "a8020000-0000-0000-0000-000000000020",
  control: {
    activityId: "a8020000-0000-0000-0000-000000000200",
    laborId: "a8020000-0000-0000-0000-000000000201",
    materialId: "a8020000-0000-0000-0000-000000000202",
    activityLabel: "A802-CONTROL-ACTIVITY",
    laborLabel: "A802-CONTROL-LABOR",
    materialLabel: "A802-CONTROL-MATERIAL",
  },
  scenarios: {
    us1: {
      reportId: "a8020000-0000-0000-0000-000000000100",
      reportDate: "2027-05-24",
    },
    us2: {
      reportId: "a8020000-0000-0000-0000-000000000101",
      reportDate: "2027-05-25",
    },
    us3: {
      reportId: "a8020000-0000-0000-0000-000000000102",
      reportDate: "2027-05-26",
    },
  },
  users: {
    registrar: { phone: "+18880000201", password: fixturePassword("registrar") },
    submitter: { phone: "+18880000202", password: fixturePassword("submitter") },
    approver: { phone: "+18880000203", password: fixturePassword("approver") },
    unauthorized: { phone: "+18880000204", password: fixturePassword("unauthorized") },
  },
} as const;

export type A802UserKey = keyof typeof A8_02_FIXTURE.users;

export async function loginAsA802User(page: Page, userKey: A802UserKey) {
  const user = A8_02_FIXTURE.users[userKey];
  const res = await page.request.post(`${A802_API_BASE}/auth/login/`, {
    data: { phone_number: user.phone, password: user.password },
  });
  if (!res.ok()) {
    throw new Error(`loginAsA802User(${userKey}) failed: ${res.status()} ${await res.text()}`);
  }
  const data = (await res.json()) as {
    access: string;
    refresh: string;
    user: { id: string | number; mobile: string; full_name: string };
  };
  await page.goto("/login");
  await page.evaluate(
    ({ access, refresh, user: authUser }) => {
      localStorage.setItem("auth_access_token", access);
      localStorage.setItem("auth_refresh_token", refresh);
      localStorage.setItem("auth_user", JSON.stringify(authUser));
      document.cookie = `auth_token=${encodeURIComponent(access)}; path=/; max-age=${7 * 24 * 60 * 60}; SameSite=Lax`;
    },
    { access: data.access, refresh: data.refresh, user: data.user },
  );
  return data;
}

export function unitReportPath(scenario: keyof typeof A8_02_FIXTURE.scenarios): string {
  const { projectId, unit, scenarios } = A8_02_FIXTURE;
  const { reportDate } = scenarios[scenario];
  return `/projects/${projectId}/${unit}?date=${reportDate}`;
}

/** Read unit report JSON via API (independent of browser IndexedDB). */
export async function fetchUnitReport(
  request: APIRequestContext,
  accessToken: string,
  scenario: keyof typeof A8_02_FIXTURE.scenarios,
) {
  const { projectId, unit, scenarios } = A8_02_FIXTURE;
  const { reportId } = scenarios[scenario];
  const res = await request.get(
    `${A802_API_BASE}/v1/projects/${projectId}/units/${unit}/daily-reports/${reportId}/`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!res.ok()) {
    throw new Error(`fetchUnitReport failed: ${res.status()} ${await res.text()}`);
  }
  return res.json();
}

/** Submit then approve via real workflow (US3 second session). */
export async function submitAndApproveUnitReport(
  request: APIRequestContext,
  opts: {
    submitterToken: string;
    approverToken: string;
    scenario: keyof typeof A8_02_FIXTURE.scenarios;
  },
) {
  const { projectId, unit, scenarios } = A8_02_FIXTURE;
  const { reportId } = scenarios[opts.scenario];
  const base = `${A802_API_BASE}/v1/projects/${projectId}/units/${unit}/daily-reports/${reportId}`;
  const submit = await request.post(`${base}/submit/`, {
    headers: { Authorization: `Bearer ${opts.submitterToken}` },
  });
  if (!submit.ok()) {
    throw new Error(`submit failed: ${submit.status()} ${await submit.text()}`);
  }
  const approve = await request.post(`${base}/approve/`, {
    headers: { Authorization: `Bearer ${opts.approverToken}` },
  });
  if (!approve.ok()) {
    throw new Error(`approve failed: ${approve.status()} ${await approve.text()}`);
  }
  return approve.json();
}
