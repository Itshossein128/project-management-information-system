import type { NavigationItem } from "../types/navigation";

// Match the read contract of each destination, not its module's enabled flag.
// Multiple codenames mean any one is sufficient, as on the owning screen/API.
const READ_PERMISSIONS: Record<string, readonly string[]> = {
  "": ["edit_project"],
  overview: ["view_project"],
  dashboard: ["view_dashboard"],
  "standard-reports": ["view_dashboard", "view_reports"],
  wbs: ["view_wbs"],
  activities: ["view_activities"],
  "schedule/gantt": ["view_activities"],
  "schedule/status": ["view_activities"],
  progress: ["view_dashboard"],
  "activity-log": ["view_reports"],
  "decision-support": ["view_decision_support"],
  "daily-reports": ["view_reports"],
  "execution-locations": ["edit_project", "view_reports"],
  "sync-conflicts": [
    "edit_reports",
    "edit_unit_buildings",
    "edit_unit_electrical",
    "edit_unit_mechanical",
    "edit_unit_machinery",
    "edit_unit_warehouse",
    "edit_unit_security",
  ],
  "concrete-operations": ["view_reports"],
  weather: ["view_reports"],
  barriers: ["view_reports"],
  "risk-register": ["view_reports"],
  "quality-hse": ["view_reports"],
  alerts: ["view_reports", "view_dashboard", "edit_project"],
  contracts: ["view_contracts"],
  subcontractors: ["view_contracts"],
  documents: ["view_documents"],
  "decisions-workflow": ["view_documents", "edit_project"],
  "cash-flow": ["view_cashflow"],
  costs: ["view_costs"],
  "material-balance": ["view_reports"],
  procurement: ["view_procurement"],
  economic: ["view_dashboard"],
  "equipment-utilization": ["view_reports"],
  "equipment-log": ["view_reports"],
  "labor-productivity": ["view_reports"],
  "personnel-summary": ["view_reports"],
  manpower: ["view_reports"],
  "labor-camp": ["view_reports"],
  "resource-allocations": ["view_hr"],
  "leave-requests": ["view_reports"],
  "overtime-requests": ["view_reports"],
  settings: ["edit_project", "approve_project"],
  "settings/members": ["manage_members", "edit_project"],
  "settings/access-history": ["manage_members", "edit_project"],
  stakeholders: ["edit_project", "manage_members", "view_contracts"],
  buildings: ["view_reports", "view_unit_buildings", "edit_unit_buildings"],
  mechanical: ["view_reports", "view_unit_mechanical", "edit_unit_mechanical"],
  security: ["view_reports", "view_unit_security", "edit_unit_security"],
  machinery: ["view_reports", "view_unit_machinery", "edit_unit_machinery"],
  warehouse: ["view_reports", "view_unit_warehouse", "edit_unit_warehouse"],
  electrical: ["view_reports", "view_unit_electrical", "edit_unit_electrical"],
};

function resolvePermissionsForProjectPath(path: string): readonly string[] | undefined {
  const match = path.match(/^\/?projects\/[^/]+(?:\/(.*))?$/);
  if (!match) return undefined;
  const subPath = (match[1] ?? "").replace(/\/+$/, "");
  if (subPath in READ_PERMISSIONS) {
    return READ_PERMISSIONS[subPath];
  }
  const parts = subPath.split("/").filter(Boolean);
  for (let len = parts.length - 1; len >= 1; len -= 1) {
    const candidate = parts.slice(0, len).join("/");
    if (candidate in READ_PERMISSIONS) {
      return READ_PERMISSIONS[candidate];
    }
  }
  return undefined;
}

/** True when a known project route path is permitted for the active project member. */
export function isProjectPathAllowed(
  path: string,
  has: (codename: string) => boolean,
): boolean {
  const permissions = resolvePermissionsForProjectPath(path);
  return permissions?.some(has) === true;
}

/**
 * Check direct URL navigation against READ_PERMISSIONS.
 * Returns true if the route is allowed OR not governed by READ_PERMISSIONS;
 * returns false if the route maps to a governed section the user lacks access to.
 */
export function isDirectProjectRouteAllowed(
  path: string,
  has: (codename: string) => boolean,
): boolean {
  const permissions = resolvePermissionsForProjectPath(path);
  if (!permissions) return true;
  return permissions.some(has);
}

export function filterProjectNavByPermissions(
  items: NavigationItem[],
  has: (codename: string) => boolean,
): NavigationItem[] {
  const allowed = (path: string) => {
    const match = path.match(/^\/?projects\/[^/]+(?:\/(.*))?$/);
    const subPath = match ? (match[1] ?? "").replace(/\/+$/, "") : null;
    const permissions = subPath !== null ? READ_PERMISSIONS[subPath] : undefined;
    // Unknown destinations are not implicitly authorized.
    return permissions?.some(has) === true;
  };
  return items.flatMap((item) => {
    if (!item.children) return allowed(item.path) ? [item] : [];
    const children = item.children.filter((child) => allowed(child.path));
    return children.length ? [{ ...item, children }] : [];
  });
}
