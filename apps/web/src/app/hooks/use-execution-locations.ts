import { AUTH_STORAGE_KEYS } from "@/app/lib/auth-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createExecutionLocation,
  deleteExecutionLocation,
  listExecutionLocations,
  updateExecutionLocation,
  type ExecutionLocationPayload,
  type ListExecutionLocationsParams,
} from "@/app/lib/api/execution-locations";
import {
  isExecutionLocationAccessDeniedError,
  loadActiveExecutionLocationCatalog,
  type ExecutionLocationCatalogQueryResult,
} from "@/app/lib/executionLocationCatalog";
import {
  cacheExecutionLocations,
  deleteCachedExecutionLocations,
  getCachedExecutionLocations,
  isOfflineDBAvailable,
} from "@/app/lib/offlineDB";
import { queryKeys } from "@/app/lib/react-query-keys";

export type { ExecutionLocationCatalogQueryResult };

function getCurrentActorId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEYS.user);
    const parsed = raw ? (JSON.parse(raw) as { id?: unknown } | null) : null;
    if (typeof parsed?.id === "string" || typeof parsed?.id === "number") {
      return String(parsed.id);
    }
  } catch {
    // Ignore malformed localStorage entries
  }
  return null;
}

export function useExecutionLocationsQuery(
  projectId: string | number | undefined,
  params?: ListExecutionLocationsParams,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: queryKeys.executionLocations(
      projectId ?? "",
      params as Record<string, unknown> | undefined,
    ),
    queryFn: () => listExecutionLocations(projectId!, params),
    enabled: Boolean(projectId) && (options?.enabled ?? true),
    staleTime: 60_000,
  });
}

export function useActiveExecutionLocationsQuery(
  projectId: string | number | undefined,
  options?: { enabled?: boolean },
) {
  return useQuery<ExecutionLocationCatalogQueryResult>({
    networkMode: "always",
    queryKey: queryKeys.activeExecutionLocations(projectId ?? ""),
    enabled: Boolean(projectId) && (options?.enabled ?? true),
    staleTime: 60_000,
    retry: (failureCount, error) =>
      !isExecutionLocationAccessDeniedError(error) && failureCount < 2,
    queryFn: async () => {
      const pid = String(projectId!);
      const actorId = getCurrentActorId();
      const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
      const canUseCache = isOfflineDBAvailable();

      return loadActiveExecutionLocationCatalog({
        projectId: pid,
        actorId: canUseCache ? actorId : null,
        isOffline,
        fetchRemote: (id) => listExecutionLocations(id, { activeOnly: true }),
        readCache: getCachedExecutionLocations,
        writeCache: cacheExecutionLocations,
        deleteCache: deleteCachedExecutionLocations,
      });
    },
  });
}

export function useCreateExecutionLocation(projectId: string | number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: ExecutionLocationPayload) =>
      createExecutionLocation(projectId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: queryKeys.executionLocationsRoot(projectId),
      });
    },
  });
}

export function useUpdateExecutionLocation(projectId: string | number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      locationId,
      payload,
    }: {
      locationId: string;
      payload: Partial<ExecutionLocationPayload>;
    }) => updateExecutionLocation(projectId, locationId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: queryKeys.executionLocationsRoot(projectId),
      });
    },
  });
}

export function useDeleteExecutionLocation(projectId: string | number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (locationId: string) =>
      deleteExecutionLocation(projectId, locationId),
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: queryKeys.executionLocationsRoot(projectId),
      });
    },
  });
}
