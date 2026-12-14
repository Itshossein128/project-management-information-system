export const queryKeys = {
  businesses: () => ["businesses"] as const,
  business: (businessId: number | string) => ["businesses", businessId] as const,

  businessJobPositions: (
    businessId: number | string,
    params?: Record<string, unknown>,
  ) => ["businesses", businessId, "job-positions", params ?? {}] as const,

  businessAssignments: (businessId: number | string, params?: Record<string, unknown>) =>
    ["businesses", businessId, "assignments", params ?? {}] as const,

  authUsers: (params: Record<string, unknown>) => ["auth", "users", params] as const,

  userAssignments: (userId: number | string) =>
    ["auth", "users", userId, "assignments"] as const,

  departmentActivityRecords: (
    businessId: number | string,
    department: string,
    params?: Record<string, unknown>,
  ) =>
    [
      "businesses",
      businessId,
      "department-activity-records",
      department,
      params ?? {},
    ] as const,

  unitReportCurrent: (
    businessId: number | string,
    unit: string,
    date: string,
  ) => ["businesses", businessId, "unit-report", unit, "current", date] as const,

  unitReport: (businessId: number | string, unit: string, reportId: string) =>
    ["businesses", businessId, "unit-report", unit, reportId] as const,

  unitReportHistory: (businessId: number | string, unit: string, reportId: string) =>
    ["businesses", businessId, "unit-report", unit, reportId, "history"] as const,

  unitReportActivities: (businessId: number | string, unit: string, reportId: string) =>
    ["businesses", businessId, "unit-report", unit, reportId, "activities"] as const,

  unitReportLabor: (businessId: number | string, unit: string, reportId: string) =>
    ["businesses", businessId, "unit-report", unit, reportId, "labor"] as const,

  unitReportMachinery: (businessId: number | string, unit: string, reportId: string) =>
    ["businesses", businessId, "unit-report", unit, reportId, "machinery"] as const,

  unitReportMaterials: (businessId: number | string, unit: string, reportId: string) =>
    ["businesses", businessId, "unit-report", unit, reportId, "materials"] as const,

  effectiveReportingConfiguration: (
    businessId: number | string,
    reportDate: string,
  ) =>
    [
      "businesses",
      businessId,
      "reporting-configuration",
      reportDate,
    ] as const,

  executionLocationsRoot: (projectId: number | string) =>
    ["projects", String(projectId), "execution-locations"] as const,

  executionLocations: (
    projectId: number | string,
    params?: Record<string, unknown>,
  ) => ["projects", String(projectId), "execution-locations", params ?? {}] as const,

  activeExecutionLocations: (projectId: number | string) =>
    ["projects", String(projectId), "execution-locations", { activeOnly: true }] as const,
};

