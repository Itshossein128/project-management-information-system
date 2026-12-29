import { AUTH_STORAGE_KEYS } from "@/app/lib/auth-types";
/**
 * Silent cache warming for offline use (Sprint 4, Section 1.6).
 *
 * Fetches the project reference data the daily-report form needs and mirrors it
 * into IndexedDB. Every step is best-effort: a failure (e.g. an endpoint not yet
 * deployed) never blocks the others.
 */
import { apiJson } from "@/app/lib/api-client";
import { asList, fetchProjectContractors } from "@/app/lib/api/central-data";
import { fetchActivities } from "@/app/lib/api/activities";
import { listExecutionLocations } from "@/app/lib/api/execution-locations";
import { fetchProject } from "@/app/lib/api/projects";
import { fetchWBSFlat } from "@/app/lib/api/wbs";
import { PATHS } from "@/app/routeVars";
import {
  cacheActivities,
  cacheExecutionLocations,
  cacheManpowerTitles,
  cacheProject,
  cacheSubcontractors,
  cacheWBS,
  getCachedActivities,
  getCachedExecutionLocations,
  getCachedManpowerTitles,
  getCachedProject,
  getCachedSubcontractors,
  getCachedWBS,
  isOfflineDBAvailable,
  type CachedManpowerTitle,
} from "@/app/lib/offlineDB";
import {
  unitSupportsActivitiesSection,
  unitSupportsLaborSection,
  unitSupportsMaterialsSection,
  type CanonicalUnit,
} from "@/app/lib/api/unit-reports";

interface JobTitleDTO {
  id: string;
  category: "indirect" | "direct";
  title?: string;
  [key: string]: unknown;
}

function getStoredActorIdForCache(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEYS.user);
    const parsed = raw ? (JSON.parse(raw) as { id?: unknown } | null) : null;
    if (typeof parsed?.id === "string" || typeof parsed?.id === "number") {
      return String(parsed.id);
    }
  } catch {
    // ignore malformed storage
  }
  return null;
}

export async function warmProjectCache(
  projectId: string,
  actorId?: string | null,
): Promise<void> {
  if (!isOfflineDBAvailable() || !projectId) return;
  const resolvedActorId = actorId || getStoredActorIdForCache();

  await Promise.allSettled([
    fetchProject(projectId).then((project) =>
      cacheProject({ ...project, project_id: projectId }),
    ),
    fetchWBSFlat(projectId).then((nodes) =>
      cacheWBS(nodes.map((node) => ({ ...node, project_id: projectId }))),
    ),
    fetchActivities(projectId, { per_page: 500 }).then((res) =>
      cacheActivities(res.results.map((a) => ({ ...a, project_id: projectId }))),
    ),
    apiJson<JobTitleDTO[] | { results: JobTitleDTO[] }>(
      `/${PATHS.API_PROJECTS}/${projectId}/manpower/job-titles/`,
    ).then((data) => {
      const rows = Array.isArray(data) ? data : (data.results ?? []);
      cacheManpowerTitles(rows as unknown as CachedManpowerTitle[]);
    }),
    fetchProjectContractors(projectId).then((data) =>
      cacheSubcontractors(projectId, asList(data).map(({ id, name }) => ({ id, name }))),
    ),
    ...(resolvedActorId
      ? [
          listExecutionLocations(projectId, { activeOnly: true }).then((catalog) =>
            cacheExecutionLocations(projectId, resolvedActorId, catalog),
          ),
        ]
      : []),
  ]);
}

export async function warmUnitReferenceCache(
  projectId: string,
  _unit?: CanonicalUnit | string,
  actorId?: string,
): Promise<void> {
  return warmProjectCache(projectId, actorId);
}

export interface UnitPrerequisitesCheck {
  isReady: boolean;
  missing: string[];
}

/**
 * Check if the required offline reference data for a given canonical unit is cached.
 * Returns what is missing so the UI can explain without clearing any user edits.
 */
export async function checkUnitPrerequisites(
  projectId: string,
  unit: CanonicalUnit | string,
): Promise<UnitPrerequisitesCheck> {
  if (!isOfflineDBAvailable()) {
    return { isReady: false, missing: ["indexed_db_unavailable"] };
  }

  const missing: string[] = [];

  const project = await getCachedProject(projectId);
  if (!project) {
    missing.push("project_configuration");
  }

  if (unitSupportsActivitiesSection(unit)) {
    const activities = await getCachedActivities(projectId);
    if (!activities || activities.length === 0) {
      missing.push("activities");
    }
    const wbs = await getCachedWBS(projectId);
    if (!wbs || wbs.length === 0) {
      missing.push("wbs");
    }
  }

  if (unitSupportsLaborSection(unit)) {
    const titles = await getCachedManpowerTitles();
    if (!titles || titles.length === 0) {
      missing.push("manpower_job_titles");
    }
  }

  return {
    isReady: missing.length === 0,
    missing,
  };
}

