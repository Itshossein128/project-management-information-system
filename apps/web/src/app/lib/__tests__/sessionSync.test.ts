import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { chromium, type Browser, type Page } from "@playwright/test";

const origin = process.env.OFFLINE_TEST_ORIGIN ?? "http://127.0.0.1:5198";
let browser: Browser;

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
});
after(async () => { await browser?.close(); });

async function run<T>(test: (page: Page) => Promise<T>) {
  const page = await browser.newPage();
  try {
    await page.route(origin + "/test-sync", route => route.fulfill({ contentType: "text/html", body: "<html></html>" }));
    await page.goto(origin + "/test-sync");
    await page.evaluate(() => {
      localStorage.setItem("auth_user", JSON.stringify({ id: "a" }));
      localStorage.setItem("auth_access_token", "old");
      localStorage.setItem("auth_refresh_token", "refresh");
    });
    return await test(page);
  } finally {
    await page.close();
  }
}

it("retries simultaneous multipart and binary requests with one fresh token", async () => {
  const result = await run(page => page.evaluate(async () => {
    const api = await import("/src/app/lib/api-client.ts");
    let refreshes = 0;
    const tokens: string[] = [];
    window.fetch = async (url, init) => {
      if (String(url).endsWith("/auth/token/refresh/")) {
        refreshes++;
        return Response.json({ access: "new" });
      }
      const headers = new Headers(init?.headers);
      if (headers.has("Content-Type")) throw Error("unexpected content type");
      const token = headers.get("Authorization")!;
      tokens.push(token);
      return Response.json({}, { status: token === "Bearer new" ? 200 : 401 });
    };
    await Promise.all([api.apiFormData("/submit", new FormData()), api.apiBlob("/download")]);
    return { refreshes, tokens };
  }));
  assert.deepEqual(result, { refreshes: 1, tokens: ["Bearer old", "Bearer old", "Bearer new", "Bearer new"] });
});

it("keeps a replacement session intact when the previous refresh finishes", async () => {
  const result = await run(page => page.evaluate(async () => {
    const api = await import("/src/app/lib/api-client.ts");
    let requests = 0;
    window.fetch = async url => {
      if (String(url).endsWith("/auth/token/refresh/")) {
        localStorage.setItem("auth_user", JSON.stringify({ id: "b" }));
        localStorage.setItem("auth_access_token", "b-token");
        localStorage.setItem("auth_refresh_token", "b-refresh");
        return Response.json({ access: "late" });
      }
      requests++;
      return new Response(null, { status: 401 });
    };
    await api.apiFetch("/write", { method: "POST" });
    return [requests, localStorage.auth_access_token, localStorage.auth_refresh_token];
  }));
  assert.deepEqual(result, [1, "b-token", "b-refresh"]);
});

it("matches reordered receipts and retains missing or duplicate results without replaying unrelated drafts", async () => {
  const result = await run(page => page.evaluate(async () => {
    const db = await import("/src/app/lib/offlineDB.ts");
    const sync = await import("/src/app/lib/syncService.ts");
    const ids = ["one", "two", "three", "four"];
    for (const id of ids) {
      await db.addToQueue({ actor_id: "a", project_id: "p", unit: "electrical", queue_id: id,
        local_id: id, entity_type: "daily_report", status: "pending", created_at: id, payload: {} });
    }
    await db.saveOfflineReport({ local_id: "foreign", actor_id: "b", project_id: "p", _dirty: true });
    let sent: string[] = [];
    window.fetch = async (_, init) => {
      sent = JSON.parse(String(init?.body)).map((row: any) => row.local_id);
      return Response.json({ results: ["two", "four", "four", "one"].map(local_id => ({
        local_id, server_id: local_id, status: local_id === "one" ? "error" : "merged",
      })) });
    };
    const stats = await sync.syncPendingQueue();
    return { stats, sent: sent.sort(), states: await Promise.all(ids.map(async id => (await db.getQueueItem(id))?.status)) };
  }));
  assert.deepEqual(result, { stats: { synced: 1, failed: 3, conflicts: 0 },
    sent: ["four", "one", "three", "two"], states: ["failed", undefined, "failed", "failed"] });
});

it("keeps a confirmed photo through partial failure and reuses it on retry", async () => {
  const result = await run(page => page.evaluate(async () => {
    const db = await import("/src/app/lib/offlineDB.ts");
    const sync = await import("/src/app/lib/syncService.ts");
    await db.savePendingPhoto({ photo_id: "picture", project_id: "p", filename: "a.jpg",
      content_type: "image/jpeg", data: new ArrayBuffer(16) });
    await db.addToQueue({ actor_id: "a", project_id: "p", unit: "electrical", queue_id: "q",
      local_id: "r", entity_type: "daily_report", status: "pending", created_at: "1",
      payload: { activities: [{ photo_file: "pending:picture" }] } });
    const files: string[] = [];
    let uploads = 0;
    window.fetch = async (url, init) => {
      const path = new URL(String(url), location.href).pathname;
      if (path === "/api/v1/projects/p/files/upload-url/") return Response.json({ file_id: "f", upload_url: "/put" });
      if (path === "/put") { uploads++; return new Response(); }
      if (path === "/api/v1/files/f/confirm/") return Response.json({ confirmed: true, id: "f" });
      files.push(JSON.parse(String(init?.body))[0].activities[0].photo_file);
      return Response.json({ results: [{ local_id: "r", status: "merged", server_id: "s",
        child_errors: files.length === 1 ? ["retry"] : [] }] });
    };
    await sync.syncPendingQueue();
    const retained = Boolean(await db.getPendingPhoto("picture"));
    await sync.retryFailedQueueItem("q");
    return { retained, uploads, files, removed: !(await db.getPendingPhoto("picture")) };
  }));
  assert.deepEqual(result, { retained: true, uploads: 1, files: ["f", "f"], removed: true });
});

it("does not turn a single row patch into an empty section replacement", async () => {
  const result = await run(page => page.evaluate(async () => {
    const db = await import("/src/app/lib/offlineDB.ts");
    const sync = await import("/src/app/lib/syncService.ts");
    const base = { actor_id: "a", project_id: "p", unit: "electrical", local_id: "r",
      status: "pending", created_at: "1", payload: {} };
    await db.addToQueue({ ...base, queue_id: "h", entity_type: "daily_report" });
    await db.addToQueue({ ...base, queue_id: "c", entity_type: "daily_activity",
      method: "PATCH", endpoint: "/v1/projects/p/daily-reports/r/activities/row/" });
    let requests = 0;
    window.fetch = async () => { requests++; return Response.json({}); };
    const stats = await sync.syncPendingQueue();
    return [requests, stats.failed, (await db.getQueueItem("c")).status];
  }));
  assert.deepEqual(result, [0, 2, "failed"]);
});

it("does not send a different actor's unit operations or apply contradictory acknowledgements", async () => {
  const result = await run(page => page.evaluate(async () => {
    const db = await import("/src/app/lib/offlineDB.ts");
    const sync = await import("/src/app/lib/syncService.ts");
    for (const actor of ["a", "b"]) {
      const base = { actor_id: actor, project_id: "p", unit: "electrical", local_report_id: actor };
      await db.saveLocalSnapshot({ ...base, report_date: "2026-01-01" });
      await db.saveOperation({ ...base, operation_id: actor, operation_kind: "create_report",
        target_type: "header", status: "pending", created_at: "1", predecessor_ids: [] });
    }
    const sent: string[] = [];
    window.fetch = async (_, init) => {
      const id = JSON.parse(String(init?.body)).operations[0].operation_id;
      sent.push(id);
      return Response.json({ synced_ids: [id], results: [
        { operation_id: id, outcome: "conflict" },
        { operation_id: id, outcome: "success", target: { server_id: "s" } },
      ] });
    };
    await sync.syncPendingUnitOperations("b");
    await sync.syncPendingUnitOperations("a");
    return [sent, (await db.getOperation("a")).status, (await db.getOperation("b")).status];
  }));
  assert.deepEqual(result, [["a"], "pending", "pending"]);
});

it("preserves credentials on temporary refresh failures", async () => {
  const result = await run(page => page.evaluate(async () => {
    const api = await import("/src/app/lib/api-client.ts");
    window.fetch = async url => new Response(null, {
      status: String(url).endsWith("/auth/token/refresh/") ? 503 : 401,
    });
    const profile = await api.restoreSessionFromServer();
    return [profile, localStorage.auth_access_token, localStorage.auth_refresh_token];
  }));
  assert.deepEqual(result, [null, "old", "refresh"]);
});
