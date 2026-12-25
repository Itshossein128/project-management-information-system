import { apiJson } from "@/app/lib/api-client";

export type ExecutionLocationType =
  | "parcel"
  | "phase"
  | "block"
  | "floor"
  | "unit"
  | "zone"
  | "space"
  | "outdoor";

export const EXECUTION_LOCATION_TYPES: readonly ExecutionLocationType[] = [
  "parcel",
  "phase",
  "block",
  "floor",
  "unit",
  "zone",
  "space",
  "outdoor",
] as const;

export const SUGGESTED_CHILD_LOCATION_TYPE: Record<
  ExecutionLocationType,
  ExecutionLocationType
> = {
  parcel: "block",
  phase: "block",
  block: "floor",
  floor: "unit",
  unit: "space",
  zone: "space",
  space: "space",
  outdoor: "zone",
};

export interface ExecutionLocationSpatialBreakdown {
  parcel: string | null;
  block: string | null;
  floor: string | null;
  zone: string | null;
}

export interface ExecutionLocation {
  id: string;
  project: string;
  parent: string | null;
  code: string;
  name: string;
  location_type: ExecutionLocationType;
  grid_axis: string;
  elevation: string;
  description: string;
  sort_order: number;
  is_active: boolean;
  is_effectively_active: boolean;
  depth: number;
  full_path: string;
  full_code_path: string;
  spatial_breakdown: ExecutionLocationSpatialBreakdown;
  children_count: number;
  usage_count: number;
  created_at: string;
  updated_at: string;
}

export interface ExecutionLocationListResponse {
  results: ExecutionLocation[];
  can_manage: boolean;
}

export interface ExecutionLocationPayload {
  parent?: string | null;
  code?: string;
  name: string;
  location_type: ExecutionLocationType;
  grid_axis?: string;
  elevation?: string;
  description?: string;
  sort_order?: number;
  is_active?: boolean;
}

export interface ListExecutionLocationsParams {
  activeOnly?: boolean;
  locationType?: ExecutionLocationType | "";
  search?: string;
  parent?: string;
}

function basePath(projectId: string | number): string {
  return `v1/projects/${projectId}/execution-locations/`;
}

export async function listExecutionLocations(
  projectId: string | number,
  params?: ListExecutionLocationsParams,
): Promise<ExecutionLocationListResponse> {
  const qs = new URLSearchParams();
  if (params?.activeOnly) qs.set("active_only", "true");
  if (params?.locationType) qs.set("location_type", params.locationType);
  if (params?.search) qs.set("search", params.search);
  if (params?.parent) qs.set("parent", params.parent);
  const query = qs.toString();
  const path = query ? `${basePath(projectId)}?${query}` : basePath(projectId);
  return apiJson<ExecutionLocationListResponse>(path);
}

export async function createExecutionLocation(
  projectId: string | number,
  payload: ExecutionLocationPayload,
): Promise<ExecutionLocation> {
  return apiJson<ExecutionLocation>(basePath(projectId), {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateExecutionLocation(
  projectId: string | number,
  locationId: string,
  payload: Partial<ExecutionLocationPayload>,
): Promise<ExecutionLocation> {
  return apiJson<ExecutionLocation>(`${basePath(projectId)}${locationId}/`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteExecutionLocation(
  projectId: string | number,
  locationId: string,
): Promise<void> {
  await apiJson<void>(`${basePath(projectId)}${locationId}/`, {
    method: "DELETE",
  });
}
