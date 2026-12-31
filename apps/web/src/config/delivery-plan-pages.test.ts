import assert from "node:assert/strict";
import test from "node:test";
import { deliveryPlan } from "../app/data/delivery-plan.ts";
import {
  evaluateRouteDeliveryStatus,
  isDeliveryPhaseComplete,
  normalizeRoutePath,
} from "./delivery-plan-status.ts";

const PID = "11111111-1111-4111-8111-111111111111";

test("strict phase completion matches current delivery-plan.ts task statuses", () => {
  for (const id of ["R.0", "A.6", "A.7", "A.1", "A.2", "A.3"]) {
    assert.equal(isDeliveryPhaseComplete(id, deliveryPlan.phases), true, `${id} should be complete`);
  }
  for (const id of ["A.8", "A.4", "A.9", "A.3.C", "A.5", "A.10", "A.11", "A.12"]) {
    assert.equal(isDeliveryPhaseComplete(id, deliveryPlan.phases), false, `${id} should be incomplete`);
  }
});

test("pages with all required phases or route tasks implemented are enabled", () => {
  const completePaths = [
    "delivery-plan",
    "/delivery-plan",
    "/home",
    "projects",
    "/projects/new",
    "/projects/setup",
    "hr",
    "/hr/users",
    "/hr/job-positions",
    "settings/org-refs",
    "settings/templates",
    "settings/roles",
    "settings/access-history",
    `/projects/${PID}`,
    `/projects/${PID}/setup`,
    `/projects/${PID}/tables/custom_table`,
    `/projects/${PID}/overview`,
    `/projects/${PID}/wbs`,
    `/projects/${PID}/activities`,
    `/projects/${PID}/schedule/gantt`,
    `/projects/${PID}/schedule/status`,
    `/projects/${PID}/activity-log`,
    `/projects/${PID}/daily-reports`,
    `/projects/${PID}/daily-reports/new`,
    `/projects/${PID}/daily-reports/abc/edit?tab=manpower`,
    `/projects/${PID}/daily-reports/abc/view/`,
    `/projects/${PID}/execution-locations`,
    `/projects/${PID}/concrete-operations`,
    `/projects/${PID}/weather`,
    `/projects/${PID}/barriers`,
    `/projects/${PID}/progress`,
    `/projects/${PID}/sync-conflicts`,
    `/projects/${PID}/material-balance`,
    `/projects/${PID}/equipment-utilization`,
    `/projects/${PID}/equipment-log`,
    `/projects/${PID}/labor-productivity`,
    `/projects/${PID}/personnel-summary`,
    `/projects/${PID}/manpower`,
    `/projects/${PID}/labor-camp`,
    `/projects/${PID}/resource-allocations`,
    `/projects/${PID}/leave-requests`,
    `/projects/${PID}/overtime-requests`,
    `/projects/${PID}/contracts`,
    `/projects/${PID}/contracts/new`,
    `/projects/${PID}/contracts/c-1`,
    `/projects/${PID}/ipcs/i-1`,
    `/projects/${PID}/stakeholders`,
    `/projects/${PID}/subcontractors`,
    `/projects/${PID}/subcontractors/sub-1`,
    `/projects/${PID}/settings`,
    `/projects/${PID}/settings/members`,
    `/projects/${PID}/settings/access-history`,
    `/projects/${PID}/users`,
    `/projects/${PID}/job-positions`,
    `/projects/${PID}/buildings`,
    `/projects/${PID}/mechanical`,
    `/projects/${PID}/security`,
    `/projects/${PID}/machinery`,
    `/projects/${PID}/warehouse`,
    `/projects/${PID}/electrical`,
    `/projects/${PID}/procurement`,
    `/projects/${PID}/procurement/new`,
    `/projects/${PID}/procurement/req/req-1`,
    `/projects/${PID}/procurement/officer`,
    `/projects/${PID}/procurement/inventory`,
    `/projects/${PID}/procurement/reports`,
    `/projects/${PID}/procurement/blocks`,
    `/projects/${PID}/procurement/transfers`,
    `/projects/${PID}/procurement/quotes`,
    `/projects/${PID}/procurement/orders`,
  ];

  for (const path of completePaths) {
    const result = evaluateRouteDeliveryStatus(path, deliveryPlan.phases);
    assert.equal(result.incomplete, false, `${path} should be complete`);
    assert.equal(result.status, "complete");
    assert.deepEqual(result.incompletePhases, []);
  }
});

test("pages with outstanding delivery requirements remain incomplete", () => {
  const incompleteCases: Array<[string, string[]]> = [
    ["/portfolio/dashboard", ["A.10"]],
    ["/portfolio/liquidity", ["A.5", "A.10"]],
    [`/projects/${PID}/dashboard`, ["A.10"]],
    [`/projects/${PID}/standard-reports`, ["A.10"]],
    [`/projects/${PID}/documents`, ["A.4", "A.9"]],
    [`/projects/${PID}/decisions-workflow`, ["A.9"]],
    [`/projects/${PID}/cash-flow`, ["A.5"]],
    [`/projects/${PID}/costs`, ["A.5"]],
  ];

  for (const [path, expectedIncompletePhases] of incompleteCases) {
    const result = evaluateRouteDeliveryStatus(path, deliveryPlan.phases);
    assert.equal(result.incomplete, true, `${path} should be incomplete`);
    assert.equal(result.status, "incomplete");
    assert.deepEqual(result.incompletePhases, expectedIncompletePhases);
  }
});

test("unmapped secondary modules and unknown routes default to incomplete", () => {
  const unmappedPaths = [
    `/projects/${PID}/decision-support`,
    `/projects/${PID}/risk-register`,
    `/projects/${PID}/quality-hse`,
    `/projects/${PID}/alerts`,
    `/projects/${PID}/economic`,
    `/projects/${PID}/some-future-page`,
  ];

  for (const path of unmappedPaths) {
    const result = evaluateRouteDeliveryStatus(path, deliveryPlan.phases);
    assert.equal(result.incomplete, true, `${path} should be incomplete`);
    assert.deepEqual(result.phases, []);
    assert.deepEqual(result.incompletePhases, []);
  }
});

test("completed pages still depend on their own tasks in partially delivered phases", () => {
  const cases = [
    ["progress", "A.8.01"],
    ["schedule/status", "A.8.01"],
    ["activity-log", "A.8.03"],
    ["concrete-operations", "A.8.03"],
    ["material-balance", "A.8.03"],
    ["equipment-utilization", "A.8.03"],
    ["labor-productivity", "A.8.03"],
    ["manpower", "A.8.03"],
    ["sync-conflicts", "A.8.02"],
    ["contracts", "A.2.04"],
    ["contracts/new", "A.5-available-2"],
    ["ipcs/i-1", "A.5-available-2"],
    ["stakeholders", "A.3.02"],
    ["stakeholders", "A.3.03"],
    ["stakeholders", "A.3.04"],
    ["stakeholders", "A.3.05"],
    ["stakeholders", "A.3.C-available-1"],
  ];
  for (const [route, taskId] of cases) {
    const phases = deliveryPlan.phases.map((phase) => ({
      ...phase,
      tasks: phase.tasks.map((task) =>
        task.id === taskId ? { ...task, status: "remaining" as const } : task,
      ),
    }));
    const path = `/projects/${PID}/${route}/?tab=overview#section`;
    assert.equal(evaluateRouteDeliveryStatus(path, phases).incomplete, true, taskId);
    assert.equal(evaluateRouteDeliveryStatus(`/projects/${PID}/wbs`, phases).incomplete, false);
  }
});

test("completing a phase in deliveryPlan dynamically enables its mapped pages", () => {
  const updatedPhases = deliveryPlan.phases.map((phase) =>
    phase.id === "A.5"
      ? {
          ...phase,
          tasks: phase.tasks.map((task) => ({ ...task, status: "implemented" as const })),
        }
      : phase,
  );

  assert.equal(
    evaluateRouteDeliveryStatus(`/projects/${PID}/costs`, updatedPhases).incomplete,
    false,
  );
  assert.equal(
    evaluateRouteDeliveryStatus(`/projects/${PID}/cash-flow`, updatedPhases).incomplete,
    false,
  );
  assert.equal(
    evaluateRouteDeliveryStatus(`/projects/${PID}/documents`, updatedPhases).incomplete,
    true,
  );

  // Reverting an A.8 specialty unit / resource task dynamically disables mapped routes again
  const revertedUnitPhases = deliveryPlan.phases.map((phase) =>
    phase.id === "A.8"
      ? {
          ...phase,
          tasks: phase.tasks.map((task) =>
            task.id === "A.8.01" ? { ...task, status: "remaining" as const } : task,
          ),
        }
      : phase,
  );
  assert.equal(
    evaluateRouteDeliveryStatus(`/projects/${PID}/buildings`, revertedUnitPhases).incomplete,
    true,
  );
  assert.equal(
    evaluateRouteDeliveryStatus(`/projects/${PID}/equipment-utilization`, revertedUnitPhases).incomplete,
    true,
  );
});

test("normalizeRoutePath strips query strings, hashes, duplicate slashes, and trailing slashes", () => {
  assert.equal(normalizeRoutePath("projects/123/costs/?x=1#top"), "/projects/123/costs");
  assert.equal(normalizeRoutePath("///delivery-plan/"), "/delivery-plan");
  assert.equal(normalizeRoutePath("/"), "/");
});
