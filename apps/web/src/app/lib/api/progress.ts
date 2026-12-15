export interface ReconciledEffectiveWeights {
  time_pct: number | string;
  cost_pct: number | string;
  is_override: boolean;
  origin: "default" | "contract_override";
  contract_number?: string;
  contract_type?: string;
}

export interface ReconciledSourceItem {
  daily_report_id: string;
  daily_report_version: number;
  daily_report_status?: string;
  daily_activity_id: string;
  source_row_id: string | null;
  source_row_kind?: string | null;
  source_report_id: string | null;
  source_report_version: number | null;
  unit: string | null;
  contribution_value: string | number | null;
  status: string;
  can_view_source: boolean;
  report_date: string;
  is_correction: boolean;
  original_report_date: string;
  actual_change_at: string | null;
  correction_reason: string | null;
  predecessor_report_id: string | null;
  predecessor_version: number | null;
}

export interface ReconciledActivityItem {
  activity_id: string;
  activity_code: string;
  activity_name: string;
  measurement_version_id?: string;
  planned_duration: number | null;
  planned_cost: string | number | null;
  time_share: number | string;
  cost_share: number | string | null;
  weight: number | string | null;
  approved_cumulative_quantity: string | number;
  total_approved_quantity: string | number | null;
  completion_pct: number | string;
  sources: ReconciledSourceItem[];
}

export type ReconciledProgress =
  | {
      status: "incomplete_basis" | "unavailable";
      reason: string;
      report_date?: string;
      timezone?: string;
      calendar?: string;
      approved_physical_progress_pct?: null;
      cost_redacted?: boolean;
      sources_redacted?: boolean;
      effective_weights?: ReconciledEffectiveWeights;
    }
  | {
      status: "available";
      report_date: string;
      timezone: string;
      calendar: string;
      approved_physical_progress_pct: number | string;
      cost_redacted: boolean;
      sources_redacted: boolean;
      effective_weights: ReconciledEffectiveWeights;
      basis: {
        baseline_schedule_id: string;
        baseline_schedule_version: string;
        budget_version_id: string | null;
        budget_version_name: string | null;
      };
      activities: ReconciledActivityItem[];
    };
import { PATHS } from "@/app/routeVars";
import { apiJson } from "@/app/lib/api-client";

const base = (projectId: string) => `/${PATHS.API_PROJECTS}/${projectId}/progress`;
const activitiesBase = (projectId: string) =>
  `/${PATHS.API_PROJECTS}/${projectId}/activities`;
const reportsBase = (projectId: string) =>
  `/${PATHS.API_PROJECTS}/${projectId}/progress-reports`;

export type MeasurementMethod =
  | "quantity_based"
  | "weighted_milestones"
  | "evidence_based"
  | "quantity"
  | "evidence_percent";
export type MeasurementStatus = "draft" | "approved" | "not_defined";

export interface ProgressSnapshot {
  as_of_date: string;
  reconciliation?: ReconciledProgress;
  can_edit_progress_weights?: boolean;
  planned_progress_pct: number;
  actual_progress_pct: number;
  schedule_variance_pct: number;
  spi: number | null;
  activities_total: number;
  activities_completed: number;
  activities_in_progress: number;
  activities_not_started: number;
  activities_behind_schedule: number;
  last_approved_report_date: string | null;
}

export interface SCurvePoint {
  date: string;
  planned_progress: number;
  actual_progress: number;
  variance: number;
}

export interface ActivityProgressRow {
  activity_id: string;
  activity_code: string;
  activity_name: string;
  wbs_id?: string | null;
  wbs_name: string;
  weight: number | null;
  period_progress_pct?: number;
  cumulative_progress_pct?: number;
  planned_progress_pct: number;
  actual_progress_pct: number;
  approved_progress_pct?: number;
  variance_pct: number;
  total_quantity: number | null;
  cumulative_quantity: number | null;
  period_quantity?: number | null;
  unit: string;
  status: string;
  is_behind: boolean;
  last_update_date: string | null;
  measurement_method?: MeasurementMethod | null;
  measurement_status?: MeasurementStatus;
  measurement_version_id?: string | null;
}

export type EvmMeasureStatus = "registered" | "unregistered" | "incomplete";
export type EvmIndexStatus = "computable" | "not_computable";

export interface EvmMeasure {
  amount: number | null;
  status: EvmMeasureStatus;
  currency?: string | null;
}

export interface EvmIndex {
  value: number | null;
  status: EvmIndexStatus;
  reason?: string;
}

export interface EvmKpis {
  as_of_date: string;
  scope_type?: string;
  validity?: "valid" | "partial" | "invalid";
  warnings?: string[];
  schedule_baseline?: { locked: boolean; baseline_id?: string | null };
  budget_baseline?: {
    approved: boolean;
    is_control: boolean;
    version_id?: string | null;
    currency?: string | null;
  };
  bac: number;
  ev: EvmMeasure | number;
  pv: EvmMeasure | number;
  ac: EvmMeasure | number;
  sv: EvmIndex | number;
  cv: EvmIndex | number;
  spi: EvmIndex | number | null;
  cpi: EvmIndex | number | null;
  eac: EvmIndex | number | null;
  etc: EvmIndex | number | null;
  vac: EvmIndex | number | null;
  ev_legacy?: number;
  pv_legacy?: number;
  ac_legacy?: number;
  spi_legacy?: number | null;
  cpi_legacy?: number | null;
  eac_legacy?: number | null;
  etc_legacy?: number | null;
  vac_legacy?: number | null;
  actual_progress_pct: number;
  planned_progress_pct: number;
  approved_progress_pct?: number | null;
  schedule_variance_pct: number;
  budget_consumption_pct: number | null;
  meta?: {
    eac_method?: string;
    ev_basis?: string;
    bac_source?: string;
  };
}

export interface EvmPhaseRow {
  wbs_id: string;
  wbs_code: string;
  wbs_name: string;
  bac: number;
  pv: EvmMeasure;
  ev: EvmMeasure;
  ac: EvmMeasure;
  spi: EvmIndex;
  cpi: EvmIndex;
  eac: EvmIndex;
  etc: EvmIndex;
  vac: EvmIndex;
  roll_up?: string;
  aggregation?: string;
  warnings?: string[];
}

export interface EvmCbsRow {
  cbs_id: string;
  cbs_code: string;
  cbs_name: string;
  depth: number;
  bac: number;
  pv: EvmMeasure;
  ev: EvmMeasure;
  ac: EvmMeasure;
  spi: EvmIndex;
  cpi: EvmIndex;
  eac: EvmIndex;
  etc: EvmIndex;
  vac: EvmIndex;
  children_roll_up?: boolean;
  aggregation?: string;
  warnings?: string[];
}

export function evmMeasureAmount(m: EvmMeasure | number | null | undefined): number | null {
  if (m == null) return null;
  if (typeof m === "number") return m;
  if (m.status === "unregistered") return null;
  return m.amount;
}

export function evmIndexValue(
  i: EvmIndex | number | null | undefined,
  legacy?: number | null,
): number | null {
  if (legacy !== undefined && legacy !== null) return legacy;
  if (i == null) return null;
  if (typeof i === "number") return i;
  if (i.status === "not_computable") return null;
  return i.value;
}

export function evmIsNotComputable(i: EvmIndex | number | null | undefined): boolean {
  if (i == null) return true;
  if (typeof i === "number") return false;
  return i.status === "not_computable";
}

export function evmIsUnregistered(m: EvmMeasure | number | null | undefined): boolean {
  if (m == null) return true;
  if (typeof m === "number") return false;
  return m.status === "unregistered";
}

export interface ProgressHistoryRow {
  date: string;
  planned_pct: number;
  actual_pct: number;
  variance_pct: number;
  approved_by_name: string;
  report_id: string;
}

export interface ActivityMeasurement {
  id?: string;
  activity_id: string;
  activity_code?: string;
  activity_name?: string;
  method: MeasurementMethod;
  status: MeasurementStatus | "draft" | "approved";
  total_quantity: number | string | null;
  unit_id: string | null;
  unit_symbol?: string;
  unit_name?: string;
  milestones: { name: string; weight: number }[];
  evidence_rules: string;
  current_version_id: string | null;
  pending_change_reason?: string;
}

export interface FigureSourceItem {
  id: string;
  figure_id: string;
  source_type: string;
  source_id: string | null;
  daily_report_id: string | null;
  source_date: string | null;
  source_date_jalali: string;
  source_code: string;
  contributed_quantity: unknown;
  created_by: string | null;
  created_by_name: string;
  approved_by: string | null;
  approved_by_name: string;
}

export interface PeriodReportFigure {
  id: string;
  section: string;
  label_key: string;
  value: unknown;
  calculated_value?: unknown;
  is_overridden?: boolean;
  version: number;
  unit_of_measure?: string;
  value_status: "recorded" | "not_recorded";
  source_type: string;
  source_id: string | null;
  source_path: string;
  source_approved: boolean;
  last_updated_at: string | null;
  override_count?: number;
}

export interface PeriodReport {
  id: string;
  project_id: string;
  kind: "weekly" | "monthly";
  title: string;
  period_start: string;
  period_end: string;
  status: "generated" | "approved" | "superseded";
  serial_number?: string;
  warnings?: string[];
  generated_at: string;
  generated_by: string | null;
  approved_at?: string | null;
  approved_by?: string | null;
  superseded_by: string | null;
  figures?: PeriodReportFigure[];
}

export function updateProgressWeights(projectId: string, timePercent: string | null) {
  let payload: { time_pct: string | null; cost_pct: string | null };
  if (timePercent === null) {
    payload = { time_pct: null, cost_pct: null };
  } else {
    const parsed = Number(timePercent);
    const normalizedTime = Number.isFinite(parsed) ? parsed.toFixed(2) : timePercent;
    const normalizedCost = Number.isFinite(parsed) ? (100 - parsed).toFixed(2) : null;
    payload = { time_pct: normalizedTime, cost_pct: normalizedCost };
  }
  return apiJson<void>(`${base(projectId)}/`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function fetchProgressSnapshot(projectId: string, asOf?: string, reconciliation: boolean = false) {
  const params = new URLSearchParams();
  if (asOf) params.set('as_of', asOf);
  if (reconciliation) params.set('reconciliation', 'true');
  const qs = params.toString() ? `?${params.toString()}` : "";
  return apiJson<ProgressSnapshot>(`${base(projectId)}/${qs}`);
}

export function fetchSCurve(
  projectId: string,
  params: {
    date_from?: string;
    date_to?: string;
    interval?: "daily" | "weekly" | "monthly";
    force_refresh?: boolean;
  } = {},
) {
  const search = new URLSearchParams();
  if (params.date_from) search.set("date_from", params.date_from);
  if (params.date_to) search.set("date_to", params.date_to);
  if (params.interval) search.set("interval", params.interval);
  if (params.force_refresh) search.set("force_refresh", "true");
  const qs = search.toString();
  return apiJson<{ results: SCurvePoint[]; warning?: string }>(
    `${base(projectId)}/s-curve/${qs ? `?${qs}` : ""}`,
  );
}

export function fetchActivityProgress(
  projectId: string,
  params: {
    wbs_id?: string;
    status?: string;
    is_behind?: boolean;
    as_of?: string;
    period_start?: string;
    period_end?: string;
  } = {},
) {
  const search = new URLSearchParams();
  if (params.wbs_id) search.set("wbs_id", params.wbs_id);
  if (params.status) search.set("status", params.status);
  if (params.is_behind) search.set("is_behind", "true");
  if (params.as_of) search.set("as_of", params.as_of);
  if (params.period_start) search.set("period_start", params.period_start);
  if (params.period_end) search.set("period_end", params.period_end);
  const qs = search.toString();
  return apiJson<ActivityProgressRow[]>(
    `${base(projectId)}/activities/${qs ? `?${qs}` : ""}`,
  );
}

export function fetchProgressKpis(projectId: string, asOf?: string) {
  const qs = asOf ? `?as_of=${encodeURIComponent(asOf)}` : "";
  return apiJson<EvmKpis>(`${base(projectId)}/kpis/${qs}`);
}

export function fetchEvmByPhase(projectId: string, asOf?: string) {
  const qs = asOf ? `?as_of=${encodeURIComponent(asOf)}&force_refresh=1` : "?force_refresh=1";
  return apiJson<{ as_of_date: string; phases: EvmPhaseRow[]; validity?: string; warnings?: string[] }>(
    `${base(projectId)}/evm/by-phase/${qs}`,
  );
}

export function fetchEvmByCbs(projectId: string, asOf?: string) {
  const qs = asOf ? `?as_of=${encodeURIComponent(asOf)}&force_refresh=1` : "?force_refresh=1";
  return apiJson<{ as_of_date: string; nodes: EvmCbsRow[]; validity?: string; warnings?: string[] }>(
    `${base(projectId)}/evm/by-cbs/${qs}`,
  );
}

export function fetchProgressHistory(projectId: string) {
  return apiJson<ProgressHistoryRow[]>(`${base(projectId)}/history/`);
}

export function postManualProgress(
  projectId: string,
  body: {
    activity_id: string;
    report_date: string;
    actual_progress: number;
    cumulative_quantity?: number;
    notes?: string;
  },
) {
  return apiJson(`${base(projectId)}/manual/`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchActivityMeasurement(projectId: string, activityId: string) {
  return apiJson<ActivityMeasurement>(
    `${activitiesBase(projectId)}/${activityId}/measurement/`,
  );
}

export function updateActivityMeasurement(
  projectId: string,
  activityId: string,
  body: Partial<{
    method: MeasurementMethod;
    total_quantity: number | null;
    unit_id: string | null;
    milestones: { name: string; weight: number }[];
    evidence_rules: string;
  }>,
) {
  return apiJson<ActivityMeasurement>(
    `${activitiesBase(projectId)}/${activityId}/measurement/`,
    { method: "PATCH", body: JSON.stringify(body) },
  );
}

export function approveActivityMeasurement(
  projectId: string,
  activityId: string,
  reason?: string,
) {
  return apiJson<ActivityMeasurement>(
    `${activitiesBase(projectId)}/${activityId}/measurement/approve/`,
    { method: "POST", body: JSON.stringify(reason ? { reason } : {}) },
  );
}

export function changeActivityMeasurement(
  projectId: string,
  activityId: string,
  body: {
    reason: string;
    method?: MeasurementMethod;
    total_quantity?: number | null;
    unit_id?: string | null;
    milestones?: { name: string; weight: number }[];
    evidence_rules?: string;
  },
) {
  return apiJson<ActivityMeasurement>(
    `${activitiesBase(projectId)}/${activityId}/measurement/change/`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export function technicalApproveProgress(
  projectId: string,
  activityId: string,
  body: {
    report_date?: string;
    approved_progress_pct?: number;
    basis?: string;
    evidence_refs?: Record<string, unknown>;
  } = {},
) {
  return apiJson(`${base(projectId)}/${activityId}/technical-approve/`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchPeriodReports(
  projectId: string,
  params: { kind?: "weekly" | "monthly" } = {},
) {
  const search = new URLSearchParams();
  if (params.kind) search.set("kind", params.kind);
  const qs = search.toString();
  return apiJson<PeriodReport[]>(`${reportsBase(projectId)}/${qs ? `?${qs}` : ""}`);
}

export function generatePeriodReport(
  projectId: string,
  body: { kind: "weekly" | "monthly"; period_start: string; period_end: string },
) {
  return apiJson<PeriodReport>(`${reportsBase(projectId)}/`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function fetchPeriodReport(projectId: string, reportId: string) {
  return apiJson<PeriodReport>(`${reportsBase(projectId)}/${reportId}/`);
}

export function overridePeriodReportFigure(
  projectId: string,
  figureId: string,
  body: { new_value: unknown; reason: string; expected_version?: number },
) {
  return apiJson(`${reportsBase(projectId)}/figures/${figureId}/overrides/`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function approvePeriodReport(projectId: string, reportId: string) {
  return apiJson<PeriodReport>(`${reportsBase(projectId)}/${reportId}/approve/`, {
    method: "POST",
  });
}

export function fetchFigureSources(projectId: string, figureId: string) {
  return apiJson<FigureSourceItem[]>(`${reportsBase(projectId)}/figures/${figureId}/sources/`);
}
