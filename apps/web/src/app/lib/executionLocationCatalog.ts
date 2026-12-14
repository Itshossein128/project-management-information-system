import type {
  ExecutionLocation,
  ExecutionLocationListResponse,
} from "./api/execution-locations.ts";

export interface ExecutionLocationCatalogQueryResult
  extends ExecutionLocationListResponse {
  fromCache?: boolean;
  cacheUnavailable?: boolean;
  cachedAt?: string | null;
}

export interface ExecutionLocationCacheRecord {
  results: unknown[];
  can_manage: boolean;
  cached_at: string;
}

export interface LoadActiveExecutionLocationCatalogParams {
  projectId: string;
  actorId: string | null;
  isOffline: boolean;
  fetchRemote: (projectId: string) => Promise<ExecutionLocationListResponse>;
  readCache: (
    projectId: string,
    actorId: string,
  ) => Promise<ExecutionLocationCacheRecord | undefined>;
  writeCache: (
    projectId: string,
    actorId: string,
    catalog: { results: unknown[]; can_manage: boolean },
  ) => Promise<string>;
  deleteCache: (projectId: string, actorId: string) => Promise<void>;
}

const ACCESS_DENIED_STATUSES = new Set([401, 403, 404]);

function getErrorStatus(error: unknown): number | null {
  if (!error || typeof error !== "object") return null;
  const status = (error as { status?: unknown }).status;
  return typeof status === "number" && Number.isFinite(status) ? status : null;
}

/** True when the backend explicitly denies project/location access (401, 403, 404). */
export function isExecutionLocationAccessDeniedError(error: unknown): boolean {
  const status = getErrorStatus(error);
  return status !== null && ACCESS_DENIED_STATUSES.has(status);
}

/**
 * True when an error represents connectivity loss or a transient server/gateway
 * failure where falling back to an actor-scoped offline cache is safe.
 * Explicit HTTP 4xx denials/errors must never silently fall back to cached data.
 */
export function isConnectivityOrTemporaryServiceError(error: unknown): boolean {
  const status = getErrorStatus(error);
  if (status === null) return true; // Network/fetch failure without HTTP status
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

/**
 * Load active execution locations for a project with strict access-denial handling:
 * - Offline: reads actor+project-scoped cache (or reports cacheUnavailable).
 * - Online 401/403/404: evicts actor+project cache and rethrows immediately.
 * - Online connectivity / 5xx / timeout failure: falls back to actor+project cache if present.
 */
export async function loadActiveExecutionLocationCatalog({
  projectId,
  actorId,
  isOffline,
  fetchRemote,
  readCache,
  writeCache,
  deleteCache,
}: LoadActiveExecutionLocationCatalogParams): Promise<ExecutionLocationCatalogQueryResult> {
  const loadFromOfflineCache =
    async (): Promise<ExecutionLocationCatalogQueryResult | null> => {
      if (!actorId) return null;
      try {
        const cached = await readCache(projectId, actorId);
        if (cached) {
          return {
            results: (cached.results as ExecutionLocation[]) ?? [],
            can_manage: Boolean(cached.can_manage),
            fromCache: true,
            cacheUnavailable: false,
            cachedAt: cached.cached_at,
          };
        }
      } catch {
        // IndexedDB read failure falls through
      }
      return null;
    };

  if (isOffline) {
    const cached = await loadFromOfflineCache();
    if (cached) return cached;
    return {
      results: [],
      can_manage: false,
      fromCache: true,
      cacheUnavailable: true,
      cachedAt: null,
    };
  }

  try {
    const res = await fetchRemote(projectId);
    let cachedAt: string | null = null;
    if (actorId) {
      try {
        cachedAt = await writeCache(projectId, actorId, res);
      } catch {
        // Best-effort offline cache mirror
      }
    }
    return {
      ...res,
      fromCache: false,
      cacheUnavailable: false,
      cachedAt,
    };
  } catch (err) {
    if (isExecutionLocationAccessDeniedError(err)) {
      if (actorId) {
        try {
          await deleteCache(projectId, actorId);
        } catch {
          // Best-effort cache eviction
        }
      }
      throw err;
    }

    if (isConnectivityOrTemporaryServiceError(err)) {
      const cached = await loadFromOfflineCache();
      if (cached) return cached;
    }

    throw err;
  }
}
