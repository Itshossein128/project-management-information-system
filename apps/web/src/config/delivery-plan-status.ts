import type { DeliveryPhase } from "../app/data/delivery-plan";

/**
 * Custom CSS classes applied to navigation entries and page containers
 * whose delivery-plan phases still have remaining tasks (visual-only disabled style).
 */
export const DELIVERY_INCOMPLETE_NAV_CLASS = "delivery-nav-incomplete";
export const DELIVERY_INCOMPLETE_PAGE_CLASS = "delivery-page-incomplete";

export type DeliveryPhaseId =
  | "R.0"
  | "A.6"
  | "A.7"
  | "A.1"
  | "A.8"
  | "A.2"
  | "A.3"
  | "A.4"
  | "A.9"
  | "A.3.C"
  | "A.5"
  | "A.10"
  | "A.11"
  | "A.12";

export interface RouteDeliveryRule {
  /** Normalized pathname pattern (leading slash, no trailing slash, no query/hash). */
  pattern: RegExp;
  /**
   * Delivery-plan phases that must all be 100% implemented for this route to be complete
   * (unless `taskIds` is provided to evaluate specific completed tasks within those phases).
   * An empty array marks an unmapped/secondary module as incomplete by default.
   */
  phases: readonly DeliveryPhaseId[];
  /**
   * Optional list of specific delivery-plan task IDs that govern completion for this route.
   * When present and non-empty, the route is complete as soon as all listed tasks are `implemented`.
   */
  taskIds?: readonly string[];
  /**
   * Explicitly marks a standalone module (outside `delivery-plan.ts` phases) as complete and enabled.
   */
  complete?: boolean;
}

export interface RouteDeliveryStatus {
  status: "complete" | "incomplete";
  incomplete: boolean;
  phases: readonly DeliveryPhaseId[];
  incompletePhases: readonly DeliveryPhaseId[];
}

/**
 * Authoritative route-to-delivery-phase mapping (most specific patterns first).
 * Completion is computed dynamically from `deliveryPlan.phases` so flipping a phase's
 * remaining tasks to `implemented` automatically enables its mapped pages.
 */
export const ROUTE_DELIVERY_RULES: readonly RouteDeliveryRule[] = [
  // Global workspace & administration routes
  { pattern: /^\/delivery-plan$/, phases: ["R.0"] },
  { pattern: /^\/home$/, phases: ["A.7"] },
  { pattern: /^\/projects$/, phases: ["A.7"] },
  { pattern: /^\/projects\/new$/, phases: ["A.7"] },
  { pattern: /^\/projects\/setup$/, phases: ["A.7"] },
  { pattern: /^\/portfolio\/dashboard$/, phases: ["A.10"] },
  { pattern: /^\/portfolio\/liquidity$/, phases: ["A.5", "A.10"] },
  { pattern: /^\/hr(?:\/(?:users|job-positions))?$/, phases: ["A.6"] },
  { pattern: /^\/settings\/org-refs$/, phases: ["A.7"] },
  { pattern: /^\/settings\/templates$/, phases: ["A.7"] },
  { pattern: /^\/settings\/roles$/, phases: ["A.6"] },
  { pattern: /^\/settings\/access-history$/, phases: ["A.6"] },

  // Project Overview & Reports
  { pattern: /^\/projects\/[^/]+\/overview$/, phases: ["A.7"] },
  { pattern: /^\/projects\/[^/]+\/dashboard$/, phases: ["A.10"] },
  { pattern: /^\/projects\/[^/]+\/standard-reports$/, phases: ["A.10"] },

  // Project Planning & Schedule
  { pattern: /^\/projects\/[^/]+\/wbs$/, phases: ["A.7"] },
  { pattern: /^\/projects\/[^/]+\/activities$/, phases: ["A.7"] },
  { pattern: /^\/projects\/[^/]+\/schedule\/gantt$/, phases: ["A.7"] },
  {
    pattern: /^\/projects\/[^/]+\/schedule\/status$/,
    phases: ["A.7", "A.8"],
    taskIds: ["A.7-available-1", "A.7-available-2", "A.7.04", "A.8-available-1", "A.8.01"],
  },
  {
    pattern: /^\/projects\/[^/]+\/progress$/,
    phases: ["A.8"],
    taskIds: ["A.8-available-1", "A.8.01"],
  },
  {
    pattern: /^\/projects\/[^/]+\/activity-log$/,
    phases: ["A.8"],
    taskIds: ["A.8-available-1", "A.8.01", "A.8.03"],
  },
  { pattern: /^\/projects\/[^/]+\/decision-support$/, phases: [] },

  // Project Field & Daily Operations
  { pattern: /^\/projects\/[^/]+\/daily-reports(?:\/.*)?$/, phases: ["A.1"] },
  { pattern: /^\/projects\/[^/]+\/execution-locations$/, phases: ["A.7", "A.1"] },
  {
    pattern: /^\/projects\/[^/]+\/sync-conflicts$/,
    phases: ["A.8"],
    taskIds: ["A.8-available-2", "A.8.02"],
  },
  {
    pattern: /^\/projects\/[^/]+\/concrete-operations$/,
    phases: ["A.1", "A.8"],
    taskIds: ["A.1.01", "A.1.02", "A.1.03", "A.1.04", "A.8-available-1", "A.8.01", "A.8.03"],
  },
  { pattern: /^\/projects\/[^/]+\/weather$/, phases: ["A.1"] },
  { pattern: /^\/projects\/[^/]+\/barriers$/, phases: ["A.1"] },
  { pattern: /^\/projects\/[^/]+\/risk-register$/, phases: [] },
  { pattern: /^\/projects\/[^/]+\/quality-hse$/, phases: [] },
  { pattern: /^\/projects\/[^/]+\/alerts$/, phases: [] },

  // Project Commercial, Documents & Finance
  {
    pattern: /^\/projects\/[^/]+\/contracts(?:\/.*)?$/,
    phases: ["A.2", "A.5"],
    taskIds: ["A.2-available-1", "A.2.04", "A.5-available-2"],
  },
  {
    pattern: /^\/projects\/[^/]+\/ipcs(?:\/.*)?$/,
    phases: ["A.5"],
    taskIds: ["A.5-available-2"],
  },
  { pattern: /^\/projects\/[^/]+\/subcontractors(?:\/.*)?$/, phases: ["A.2"] },
  { pattern: /^\/projects\/[^/]+\/documents$/, phases: ["A.4", "A.9"] },
  { pattern: /^\/projects\/[^/]+\/decisions-workflow$/, phases: ["A.9"] },
  { pattern: /^\/projects\/[^/]+\/cash-flow$/, phases: ["A.5"] },
  { pattern: /^\/projects\/[^/]+\/costs$/, phases: ["A.5"] },
  {
    pattern: /^\/projects\/[^/]+\/material-balance$/,
    phases: ["A.8"],
    taskIds: ["A.8-available-1", "A.8.03"],
  },
  { pattern: /^\/projects\/[^/]+\/procurement(?:\/.*)?$/, phases: [], complete: true },
  { pattern: /^\/projects\/[^/]+\/economic$/, phases: [] },

  // Project Resources (A.8 implemented reconciliation & operations pages)
  {
    pattern:
      /^\/projects\/[^/]+\/(?:equipment-utilization|equipment-log|labor-productivity|personnel-summary|manpower|labor-camp|resource-allocations|leave-requests|overtime-requests)$/,
    phases: ["A.8"],
    taskIds: ["A.8-available-1", "A.8.01", "A.8.03"],
  },

  // Project Specialty Departments / Unit Sub-reports (A.8 unit reporting tasks implemented)
  {
    pattern:
      /^\/projects\/[^/]+\/(?:buildings|mechanical|security|machinery|warehouse|electrical)$/,
    phases: ["A.8"],
    taskIds: ["A.8-available-1", "A.8.01", "A.8.02", "A.8.03"],
  },

  // Project Settings, Access & Stakeholders
  { pattern: /^\/projects\/[^/]+\/settings\/(?:members|access-history)$/, phases: ["A.6"] },
  { pattern: /^\/projects\/[^/]+\/settings$/, phases: ["A.7"] },
  {
    pattern: /^\/projects\/[^/]+\/stakeholders$/,
    phases: ["A.3", "A.3.C"],
    taskIds: [
      "A.3-available-1",
      "A.3.01",
      "A.3.02",
      "A.3.03",
      "A.3.04",
      "A.3.05",
      "A.3.C-available-1",
    ],
  },

  // Project Data Tables & Legacy Business Setup/Users
  { pattern: /^\/projects\/[^/]+\/(?:users|job-positions)$/, phases: ["A.6"] },
  { pattern: /^\/projects\/[^/]+\/(?:setup|tables\/[^/]+)$/, phases: ["A.7"] },
  { pattern: /^\/projects\/[^/]+$/, phases: ["A.7"] },
];

export function normalizeRoutePath(path: string): string {
  const withoutQueryOrHash = path.split(/[?#]/, 1)[0] ?? "";
  const withLeadingSlash = `/${withoutQueryOrHash}`.replace(/\/+/g, "/");
  return withLeadingSlash.length > 1 ? withLeadingSlash.replace(/\/+$/, "") : "/";
}

export function isDeliveryPhaseComplete(
  phaseId: string,
  phases: readonly DeliveryPhase[],
): boolean {
  const phase = phases.find((item) => item.id === phaseId);
  return Boolean(
    phase &&
      phase.tasks.length > 0 &&
      phase.tasks.every((task) => task.status === "implemented"),
  );
}

export function isDeliveryTaskComplete(
  taskId: string,
  phases: readonly DeliveryPhase[],
): boolean {
  for (const phase of phases) {
    const task = phase.tasks.find((item) => item.id === taskId);
    if (task) return task.status === "implemented";
  }
  return false;
}

export function resolveRouteDeliveryRule(path: string): RouteDeliveryRule | undefined {
  const normalized = normalizeRoutePath(path);
  return ROUTE_DELIVERY_RULES.find((rule) => rule.pattern.test(normalized));
}

export function resolveRouteDeliveryPhases(path: string): readonly DeliveryPhaseId[] {
  return resolveRouteDeliveryRule(path)?.phases ?? [];
}

export function evaluateRouteDeliveryStatus(
  path: string,
  deliveryPhases: readonly DeliveryPhase[],
): RouteDeliveryStatus {
  const rule = resolveRouteDeliveryRule(path);
  const phases = rule?.phases ?? [];
  if (rule?.complete) {
    return {
      status: "complete",
      incomplete: false,
      phases,
      incompletePhases: [],
    };
  }
  if (phases.length === 0) {
    return {
      status: "incomplete",
      incomplete: true,
      phases: [],
      incompletePhases: [],
    };
  }
  if (rule?.taskIds && rule.taskIds.length > 0) {
    const hasIncompleteTask = rule.taskIds.some(
      (taskId) => !isDeliveryTaskComplete(taskId, deliveryPhases),
    );
    const incompletePhases = hasIncompleteTask
      ? phases.filter((phaseId) => !isDeliveryPhaseComplete(phaseId, deliveryPhases))
      : [];
    return {
      status: hasIncompleteTask ? "incomplete" : "complete",
      incomplete: hasIncompleteTask,
      phases,
      incompletePhases: hasIncompleteTask && incompletePhases.length === 0 ? phases : incompletePhases,
    };
  }
  const incompletePhases = phases.filter(
    (phaseId) => !isDeliveryPhaseComplete(phaseId, deliveryPhases),
  );
  const incomplete = incompletePhases.length > 0;
  return {
    status: incomplete ? "incomplete" : "complete",
    incomplete,
    phases,
    incompletePhases,
  };
}
