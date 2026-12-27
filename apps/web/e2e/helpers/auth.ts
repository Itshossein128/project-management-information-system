import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

const API_BASE = "http://127.0.0.1:8000/api";
export const E2E_AUTH_CACHE_PATH = path.join(os.tmpdir(), "velora-e2e-auth-cache.json");

export const E2E_USERS = {
  admin: { phone: "+10000000001", password: "devpass123" },
  visitor: { phone: "+10000000003", password: "devpass123" },
  approver: { phone: "+10000000010", password: "devpass123" }, // project_manager seeded by seed_e2e
} as const;

type CachedCredential = {
  access: string;
  refresh: string;
  user: { id: number; mobile: string; full_name: string };
};

const cachedTokens = new Map<string, CachedCredential>();

function readDiskCache(): Record<string, CachedCredential> {
  try {
    if (!fs.existsSync(E2E_AUTH_CACHE_PATH)) return {};
    return JSON.parse(fs.readFileSync(E2E_AUTH_CACHE_PATH, "utf8")) as Record<
      string,
      CachedCredential
    >;
  } catch {
    return {};
  }
}

function writeDiskCache(phone: string, cred: CachedCredential): void {
  try {
    const existing = readDiskCache();
    existing[phone] = cred;
    fs.writeFileSync(E2E_AUTH_CACHE_PATH, JSON.stringify(existing), "utf8");
  } catch {
    // Non-fatal: fall back to in-memory cache for this worker.
  }
}

export async function getE2ECredentials(
  page: Page,
  user: (typeof E2E_USERS)[keyof typeof E2E_USERS] = E2E_USERS.admin,
) {
  let data = cachedTokens.get(user.phone) ?? readDiskCache()[user.phone];
  if (data) {
    cachedTokens.set(user.phone, data);
    return data;
  }

  let res;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      res = await page.request.post(`${API_BASE}/auth/login/`, {
        data: { phone_number: user.phone, password: user.password },
      });
      if (res.ok()) break;
      if (attempt < 4 && (res.status() === 429 || res.status() >= 500)) {
        await new Promise((r) => setTimeout(r, (attempt + 1) * 2000));
        continue;
      }
      break;
    } catch (e) {
      if (attempt === 4) throw e;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  if (!res || !res.ok()) {
    throw new Error(`loginAs failed: ${res?.status()} ${await res?.text()}`);
  }
  data = (await res.json()) as CachedCredential;
  cachedTokens.set(user.phone, data);
  writeDiskCache(user.phone, data);
  return data;
}

export async function loginAs(
  page: Page,
  user: (typeof E2E_USERS)[keyof typeof E2E_USERS] = E2E_USERS.admin,
) {
  const data = await getE2ECredentials(page, user);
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

export async function loginViaUI(
  page: Page,
  user: (typeof E2E_USERS)[keyof typeof E2E_USERS] = E2E_USERS.admin,
) {
  await page.goto("/login", { waitUntil: "networkidle" });
  await expect(page.locator('button[type="submit"]')).toBeEnabled();
  await page.locator("#login-phone").fill(user.phone);
  await page.locator("#login-password").fill(user.password);
  await Promise.all([
    page.waitForURL(/\/projects\/?$/, { timeout: 15_000 }),
    page.locator('button[type="submit"]').click(),
  ]);
}
