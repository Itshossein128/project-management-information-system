import type { Page } from "@playwright/test";

export const A8_01_FIXTURE = {
  projectId: "a8010000-0000-0000-0000-000000000001",
  projectCode: "SIM-A8-01",
  projectName: "[SYNTHETIC A.8.01 RECONCILIATION] پروژه نمونه تطبیق",
  reportDate: "2027-05-22",
  reportDateJalali: "1406-03-01",
  users: {
    submitter: { phone: "+18880000001", password: "devpass123", id: "a8010000-0000-0000-0000-000000000002" },
    approver: { phone: "+18880000002", password: "devpass123", id: "a8010000-0000-0000-0000-000000000003" },
    controller: { phone: "+18880000003", password: "devpass123", id: "a8010000-0000-0000-0000-000000000004" },
    unauthorized: { phone: "+18880000004", password: "devpass123", id: "a8010000-0000-0000-0000-000000000005" },
    outside: { phone: "+18880000005", password: "devpass123", id: "a8010000-0000-0000-0000-000000000006" },
  },
  expected: {
    defaultProgressPct: 72.5,
    overrideProgressPct: 75.0,
    activityA: {
      id: "a8010000-0000-0000-0000-000000000010",
      code: "ACT-A8-A",
      duration: 1,
      cost: 300,
      totalQty: 2.0,
      approvedQty: 1.0,
    },
    activityB: {
      id: "a8010000-0000-0000-0000-000000000020",
      code: "ACT-A8-B",
      duration: 3,
      cost: 100,
      totalQty: 1.0,
      approvedQty: 1.0,
    },
  },
};

export async function loginAsA8User(page: Page, userKey: keyof typeof A8_01_FIXTURE.users) {
  const user = A8_01_FIXTURE.users[userKey];
  const res = await page.request.post("http://127.0.0.1:8000/api/auth/login/", {
    data: { phone_number: user.phone, password: user.password },
  });
  if (!res.ok()) {
    throw new Error(`loginAsA8User failed: ${res.status()} ${await res.text()}`);
  }
  const data = (await res.json()) as {
    access: string;
    refresh: string;
    user: { id: number; mobile: string; full_name: string };
  };
  await page.goto("/login");
  await page.evaluate(
    ({ access, refresh, user }) => {
      localStorage.setItem("auth_access_token", access);
      localStorage.setItem("auth_refresh_token", refresh);
      localStorage.setItem("auth_user", JSON.stringify(user));
      document.cookie = `auth_token=${encodeURIComponent(access)}; path=/; max-age=${7 * 24 * 60 * 60}; SameSite=Lax`;
    },
    { access: data.access, refresh: data.refresh, user: data.user },
  );
}
