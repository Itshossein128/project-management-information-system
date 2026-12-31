/**
 * Typed canonical unit-report API client (feature 032, US1).
 * Not the legacy hr-forms helpers — this targets the canonical unit-report
 * contract under `/projects/{id}/units/{unit}/daily-reports/`.
 */
import { apiBlob, apiFormData, apiJson, ApiRequestError, downloadApiAttachment } from "@/app/lib/api-client";
import type { Activity } from "@/app/lib/api/activities";
import { jalaliToIso } from "@/app/lib/jalali-utils";

export type CanonicalUnit =
  | "buildings"
  | "electrical"
  | "mechanical"
  | "machinery"
  | "warehouse"
  | "security";

export const EXECUTION_REPORT_UNITS: readonly CanonicalUnit[] = [
  "buildings",
  "electrical",
  "mechanical",
] as const;

export function isExecutionReportUnit(unit: CanonicalUnit | string): boolean {
  return (EXECUTION_REPORT_UNITS as readonly string[]).includes(unit);
}

export const ACTIVITY_ENABLED_UNITS: readonly CanonicalUnit[] =
  EXECUTION_REPORT_UNITS;

export function unitSupportsActivitiesSection(unit: CanonicalUnit | string): boolean {
  return (ACTIVITY_ENABLED_UNITS as readonly string[]).includes(unit);
}

export const LABOR_ENABLED_UNITS: readonly CanonicalUnit[] =
  EXECUTION_REPORT_UNITS;

export function unitSupportsLaborSection(unit: CanonicalUnit | string): boolean {
  return (LABOR_ENABLED_UNITS as readonly string[]).includes(unit);
}

export const MACHINERY_ENABLED_UNITS: readonly CanonicalUnit[] = [
  "machinery",
] as const;

export function unitSupportsMachinerySection(unit: CanonicalUnit | string): boolean {
  return (MACHINERY_ENABLED_UNITS as readonly string[]).includes(unit);
}

export const MATERIALS_ENABLED_UNITS: readonly CanonicalUnit[] = [
  "warehouse",
] as const;

export function unitSupportsConcreteSection(unit: CanonicalUnit | string): boolean {
  return isExecutionReportUnit(unit);
}

export function unitSupportsGeneralSection(_unit: CanonicalUnit | string): boolean {
  return true;
}

export function unitSupportsIssuesSection(unit: CanonicalUnit | string): boolean {
  return isExecutionReportUnit(unit) || unit === "security";
}

export function unitSupportsVisitsSection(unit: CanonicalUnit | string): boolean {
  return isExecutionReportUnit(unit) || unit === "security";
}

export function unitSupportsHseSection(unit: CanonicalUnit | string): boolean {
  return unit === "security";
}

export function unitSupportsMaterialsSection(unit: CanonicalUnit | string): boolean {
  return (MATERIALS_ENABLED_UNITS as readonly string[]).includes(unit);
}

export type UnitReportStatus = "draft" | "submitted" | "approved" | "rejected";

export interface UnitReportUserRef {
  id: string;
  display_name: string;
}

export interface UnitReportAudit {
  prepared_by: UnitReportUserRef | null;
  submitted_by: UnitReportUserRef | null;
  submitted_at: string | null;
  approved_by: UnitReportUserRef | null;
  approved_at: string | null;
  rejected_by: UnitReportUserRef | null;
  rejected_at: string | null;
  rejection_reason: string;
}

export interface UnitReportCapabilities {
  can_edit: boolean;
  can_submit: boolean;
  can_approve: boolean;
  can_reject: boolean;
  can_correct: boolean;
  can_delete: boolean;
  can_view_history: boolean;
}

export type MeasurementReadinessStatus =
  | "ready"
  | "pending_measurement_approval"
  | "unit_mismatch"
  | "invalid_milestone_reference"
  | "exceeds_ceiling"
  | "unlinked";

export interface MeasurementApprovalBlocker {
  row_id: string;
  row_number?: number | null;
  activity_id?: string | null;
  activity_code?: string;
  activity_name?: string;
  code: string;
  message: string;
  next_action: string;
  correction_path: string;
  owner?: string;
  entered_quantity?: number | null;
  entered_unit?: string;
  expected_unit?: string;
  approved_total_quantity?: number;
  prior_approved_quantity?: number;
  proposed_cumulative_quantity?: number;
}

export interface UnitReport {
  id: string;
  lineage_id: string;
  version_number: number;
  is_current: boolean;
  project_id: string;
  unit: CanonicalUnit;
  sub_discipline?: string;
  report_date: string;
  status: UnitReportStatus;
  last_changed_at: string | null;
  sync_revision?: string | null;
  form_code?: string;
  weather_condition?: string | null;
  site_status?: string | null;
  notes?: string;
  _offline?: boolean;
  audit: UnitReportAudit;
  capabilities: UnitReportCapabilities;
  measurement_approval_blockers?: MeasurementApprovalBlocker[];
  content: {
    activity_records: unknown[];
    legacy_contributions: unknown[];
  };
}

export interface UnitReportVersion {
  id: string;
  version_number: number;
  status: UnitReportStatus;
  is_current: boolean;
  is_deleted?: boolean;
  created_at: string;
  supersedes: string | null;
  superseded_by: string | null;
}

export interface UnitReportEvent {
  event_type: string;
  from_status: string;
  to_status: string;
  actor: UnitReportUserRef | null;
  occurred_at: string;
  reason: string;
}

export interface UnitReportHistory {
  lineage_id: string;
  current_version_id: string;
  versions: UnitReportVersion[];
  events: UnitReportEvent[];
}

const base = (projectId: string, unit: CanonicalUnit) =>
  `/v1/projects/${projectId}/units/${unit}/daily-reports`;

export interface UnitSectionCreateOptions {
  idempotencyKey?: string;
}

export type IdempotentPayload<T> =
  | T
  | { payload: T; idempotencyKey?: string };

export function unwrapIdempotentPayload<T>(
  input: IdempotentPayload<T>,
): { payload: T; idempotencyKey?: string } {
  if (
    input !== null &&
    typeof input === "object" &&
    "payload" in input &&
    !Array.isArray(input)
  ) {
    const wrapped = input as { payload: T; idempotencyKey?: string };
    return { payload: wrapped.payload, idempotencyKey: wrapped.idempotencyKey };
  }
  return { payload: input as T };
}

export function generateIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function idempotencyHeaders(
  options?: UnitSectionCreateOptions,
): Record<string, string> | undefined {
  return options?.idempotencyKey
    ? { "Idempotency-Key": options.idempotencyKey }
    : undefined;
}

function withClientRowId<T extends object>(
  payload: T | T[],
  options?: UnitSectionCreateOptions,
): unknown {
  if (!options?.idempotencyKey || Array.isArray(payload)) {
    return payload;
  }
  const existing = (payload as Record<string, unknown>).client_row_id;
  return existing ? payload : { ...payload, client_row_id: options.idempotencyKey };
}

export function fetchCurrentUnitReport(
  projectId: string,
  unit: CanonicalUnit,
  date: string,
): Promise<UnitReport> {
  return apiJson<UnitReport>(
    `${base(projectId, unit)}/current/?date=${encodeURIComponent(date)}`,
  );
}

export function openUnitReport(
  projectId: string,
  unit: CanonicalUnit,
  reportDate: string,
  subDiscipline?: string,
): Promise<UnitReport> {
  return apiJson<UnitReport>(`${base(projectId, unit)}/open/`, {
    method: "POST",
    body: JSON.stringify({
      report_date: reportDate,
      ...(subDiscipline ? { sub_discipline: subDiscipline } : {}),
    }),
  });
}

export function fetchUnitReport(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
): Promise<UnitReport> {
  return apiJson<UnitReport>(`${base(projectId, unit)}/${reportId}/`);
}

export function updateUnitReport(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  patch: Record<string, unknown>,
): Promise<UnitReport> {
  return apiJson<UnitReport>(`${base(projectId, unit)}/${reportId}/`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export function deleteUnitReport(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
): Promise<void> {
  return apiJson<void>(`${base(projectId, unit)}/${reportId}/`, {
    method: "DELETE",
  });
}

export function fetchUnitReportHistory(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
): Promise<UnitReportHistory> {
  return apiJson<UnitReportHistory>(`${base(projectId, unit)}/${reportId}/history/`);
}

function transition(projectId: string, unit: CanonicalUnit, reportId: string, action: string, body?: Record<string, unknown>): Promise<UnitReport> {
  return apiJson<UnitReport>(`${base(projectId, unit)}/${reportId}/${action}/`, {
    method: "POST",
    body: body ? JSON.stringify(body) : undefined,
  });
}

export const submitUnitReport = (p: string, u: CanonicalUnit, id: string) =>
  transition(p, u, id, "submit");

export const approveUnitReport = (p: string, u: CanonicalUnit, id: string) =>
  transition(p, u, id, "approve");

export const rejectUnitReport = (p: string, u: CanonicalUnit, id: string, rejectionReason: string) =>
  transition(p, u, id, "reject", { rejection_reason: rejectionReason });

export const correctUnitReport = (p: string, u: CanonicalUnit, id: string) =>
  transition(p, u, id, "correct");

export function fetchSubReportExcel(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
): Promise<Blob> {
  return apiBlob(`${base(projectId, unit)}/${reportId}/excel/`);
}

export function downloadUnitReportPdf(projectId: string, unit: CanonicalUnit, reportId: string) {
  return downloadApiAttachment(`${base(projectId, unit)}/${reportId}/pdf/`, `unit-daily-report-${unit}.pdf`);
}

export function downloadUnitReportExcel(projectId: string, unit: CanonicalUnit, reportId: string) {
  return downloadApiAttachment(`${base(projectId, unit)}/${reportId}/excel/`, `${unit}-subreport.xlsx`);
}

// ---------------------------------------------------------------------------
// Feature 033 §1 — Executed Activities Section CRUD & Validation Contract
// ---------------------------------------------------------------------------

export interface UnitReportActivityRow {
  location_detail?: string;
  id: string;
  row_number: number;
  shift: string;
  foreman_count: number | null;
  worker_count: number | null;
  headcount: number | null;
  activity_ref: string;
  activity_code?: string | null;
  activity_name?: string | null;
  activity_description: string;
  contractor_ref: string;
  contractor_name?: string | null;
  execution_location_ref?: string | null;
  execution_location_name?: string | null;
  execution_location_code?: string | null;
  execution_location_path?: string | null;
  execution_location_grid_axis?: string | null;
  execution_location_elevation?: string | null;
  execution_location_is_active?: boolean | null;
  parcel: string | null;
  zone: string | null;
  block: string | null;
  floor: string | null;
  quantity: string | null;
  unit: string | null;
  shift_hours?: string | number | null;
  notes: string;
  measurement_readiness_status?: MeasurementReadinessStatus;
  measurement_readiness_label?: string;
  next_action?: string;
  next_action_code?: string | null;
  next_action_owner?: string | null;
  approval_blockers?: MeasurementApprovalBlocker[];
}

export interface UnitReportActivityPayload {
  location_detail?: string;
  row_number?: number;
  shift: string;
  foreman_count?: number | null;
  worker_count?: number | null;
  activity_ref: string | null;
  activity_description: string;
  contractor_ref: string | null;
  execution_location_ref?: string | null;
  parcel?: string | null;
  zone?: string | null;
  block?: string | null;
  floor?: string | null;
  quantity?: string | number | null;
  unit?: string | null;
  shift_hours?: string | number | null;
  notes?: string;
}

export interface SectionFieldError {
  row?: number;
  field: string | null;
  code: string;
  message: string;
}

export interface ParsedSectionError {
  topCode: string | null;
  topMessage: string;
  fieldErrors: Record<string, SectionFieldError[]>;
  allErrors: SectionFieldError[];
}

export function extractSectionErrors(err: unknown): ParsedSectionError {
  const fieldErrors: Record<string, SectionFieldError[]> = {};
  const allErrors: SectionFieldError[] = [];
  let topCode: string | null = null;
  let topMessage = err instanceof Error ? err.message : String(err);

  if (err instanceof ApiRequestError) {
    topCode = err.code ?? null;
    topMessage = err.message;
    const details = err.details as { errors?: unknown[] } | undefined;
    if (details && Array.isArray(details.errors)) {
      for (const item of details.errors) {
        if (item && typeof item === "object") {
          const raw = item as Record<string, unknown>;
          const code = typeof raw.code === "string" ? raw.code : topCode ?? "invalid";
          const field = typeof raw.field === "string" ? raw.field : null;
          const message = typeof raw.message === "string" ? raw.message : topMessage;
          const entry: SectionFieldError = {
            row: typeof raw.row === "number" ? raw.row : 0,
            field,
            code,
            message,
          };
          allErrors.push(entry);
          if (field) {
            if (!fieldErrors[field]) fieldErrors[field] = [];
            fieldErrors[field].push(entry);
          }
        }
      }
    }
    if (allErrors.length === 0 && topCode) {
      allErrors.push({
        field: null,
        code: topCode,
        message: topMessage,
      });
    }
  }

  return {
    topCode,
    topMessage,
    fieldErrors,
    allErrors,
  };
}

export type ReportActivityOption = Pick<
  Activity, "activity_id" | "wbs_id" | "activity_code" | "activity_name" | "status"
>;

export function fetchReportActivityOptions(projectId: string) {
  return apiJson<ReportActivityOption[]>(`/v1/projects/${projectId}/activities/report-options/`);
}

export function createReportActivityOption(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  payload: { wbs_id: string; activity_name: string },
) {
  return apiJson<ReportActivityOption>(`${base(projectId, unit)}/${reportId}/activity-options/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchUnitReportActivities(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
): Promise<UnitReportActivityRow[]> {
  return apiJson<UnitReportActivityRow[]>(
    `${base(projectId, unit)}/${reportId}/activities/`,
  );
}

export function createUnitReportActivity(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  payload: UnitReportActivityPayload | UnitReportActivityPayload[],
  options?: UnitSectionCreateOptions,
): Promise<UnitReportActivityRow[]> {
  return apiJson<UnitReportActivityRow[]>(
    `${base(projectId, unit)}/${reportId}/activities/`,
    {
      method: "POST",
      headers: idempotencyHeaders(options),
      body: JSON.stringify(withClientRowId(payload, options)),
    },
  );
}

export function updateUnitReportActivity(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  rowId: string,
  payload: Partial<UnitReportActivityPayload>,
): Promise<UnitReportActivityRow> {
  return apiJson<UnitReportActivityRow>(
    `${base(projectId, unit)}/${reportId}/activities/${rowId}/`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

export function deleteUnitReportActivity(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  rowId: string,
): Promise<void> {
  return apiJson<void>(
    `${base(projectId, unit)}/${reportId}/activities/${rowId}/`,
    {
      method: "DELETE",
    },
  );
}

// ---------------------------------------------------------------------------
// Feature 033 §2 — Labor Section CRUD, Effective Catalog & Validation Contract
// ---------------------------------------------------------------------------

export type UnitLaborCategory = "indirect" | "direct";

export interface EffectiveLaborTitle {
  title_code: string;
  title_label: string;
  title_label_fa: string;
  category: UnitLaborCategory;
  display_order: number;
  legacy_alias?: string;
  source_catalog_version?: string;
}

export interface EffectiveReportingConfiguration {
  id?: string;
  project_id?: string;
  effective_from?: string;
  state?: string;
  required_units: string[];
  labor_titles?: EffectiveLaborTitle[];
  man_hours_rule?: {
    rule_code: string;
    parameters?: {
      standard_shift_hours?: string;
    };
  };
  stoppage_reasons?: Array<{
    reason_code: string;
    reason_label: string;
    reason_label_fa: string;
    display_order: number;
  }>;
}

export interface UnitReportLaborRow {
  id: string;
  labor_category: UnitLaborCategory;
  job_title: string;
  present_count: number;
  leave_count: number;
  overtime_hours: string;
  contractor_ref: string | null;
  contractor_name?: string | null;
  title_code: string;
  display_order: number;
}

export interface UnitReportLaborPayload {
  labor_category: string;
  job_title: string;
  custom_title?: string;
  present_count: number;
  leave_count: number;
  overtime_hours?: string | number;
  contractor_ref?: string | null;
}

export function fetchEffectiveReportingConfiguration(
  projectId: string,
  reportDate: string,
): Promise<EffectiveReportingConfiguration> {
  const effectiveDate = reportDate.includes("/") ? jalaliToIso(reportDate) : reportDate;
  return apiJson<EffectiveReportingConfiguration>(
    `/v1/projects/${projectId}/reporting-configuration/?date=${encodeURIComponent(effectiveDate)}`,
  );
}

export function fetchUnitReportLabor(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
): Promise<UnitReportLaborRow[]> {
  return apiJson<UnitReportLaborRow[]>(
    `${base(projectId, unit)}/${reportId}/labor/`,
  );
}

export function createUnitReportLabor(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  payload: UnitReportLaborPayload | UnitReportLaborPayload[],
  options?: UnitSectionCreateOptions,
): Promise<UnitReportLaborRow[]> {
  return apiJson<UnitReportLaborRow[]>(
    `${base(projectId, unit)}/${reportId}/labor/`,
    {
      method: "POST",
      headers: idempotencyHeaders(options),
      body: JSON.stringify(withClientRowId(payload, options)),
    },
  );
}

export function updateUnitReportLabor(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  rowId: string,
  payload: Partial<UnitReportLaborPayload>,
): Promise<UnitReportLaborRow> {
  return apiJson<UnitReportLaborRow>(
    `${base(projectId, unit)}/${reportId}/labor/${rowId}/`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

export function deleteUnitReportLabor(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  rowId: string,
): Promise<void> {
  return apiJson<void>(
    `${base(projectId, unit)}/${reportId}/labor/${rowId}/`,
    {
      method: "DELETE",
    },
  );
}

// ---------------------------------------------------------------------------
// Feature 033 §3 — Machinery Section CRUD & Validation Contract (T031)
// ---------------------------------------------------------------------------

export interface EffectiveStoppageReason {
  reason_code: string;
  reason_label: string;
  reason_label_fa: string;
  display_order?: number;
}

export interface UnitReportMachineryRow {
  id: string;
  row_number: number;
  equipment_type: string;
  equipment_ref: string | null;
  equipment_code?: string | null;
  equipment_name?: string | null;
  status_total: number;
  status_active: number;
  status_ready: number;
  status_inactive: number;
  status_under_repair: number;
  operating_hours: string | null;
  stoppage_hours: string | null;
  repair_hours: string | null;
  stoppage_reason_code: string;
  stoppage_reason_label?: string;
  stoppage_reason_label_fa?: string;
}

export interface UnitReportMachineryPayload {
  row_number?: number;
  equipment_type: string;
  equipment_ref?: string | null;
  status_total: number;
  status_active: number;
  status_ready: number;
  status_inactive: number;
  status_under_repair: number;
  operating_hours?: string | number | null;
  stoppage_hours?: string | number | null;
  repair_hours?: string | number | null;
  stoppage_reason_code?: string;
}

export function fetchUnitReportMachinery(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
): Promise<UnitReportMachineryRow[]> {
  return apiJson<UnitReportMachineryRow[]>(
    `${base(projectId, unit)}/${reportId}/machinery/`,
  );
}

export function createUnitReportMachinery(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  payload: UnitReportMachineryPayload | UnitReportMachineryPayload[],
  options?: UnitSectionCreateOptions,
): Promise<UnitReportMachineryRow[]> {
  return apiJson<UnitReportMachineryRow[]>(
    `${base(projectId, unit)}/${reportId}/machinery/`,
    {
      method: "POST",
      headers: idempotencyHeaders(options),
      body: JSON.stringify(withClientRowId(payload, options)),
    },
  );
}

export function updateUnitReportMachinery(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  rowId: string,
  payload: Partial<UnitReportMachineryPayload>,
): Promise<UnitReportMachineryRow> {
  return apiJson<UnitReportMachineryRow>(
    `${base(projectId, unit)}/${reportId}/machinery/${rowId}/`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

export function deleteUnitReportMachinery(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  rowId: string,
): Promise<void> {
  return apiJson<void>(
    `${base(projectId, unit)}/${reportId}/machinery/${rowId}/`,
    {
      method: "DELETE",
    },
  );
}

// ---------------------------------------------------------------------------
// Feature 033 §4 — Materials Section CRUD & Validation Contract (T038)
// ---------------------------------------------------------------------------

export type UnitMaterialTransactionType =
  | "receipt"
  | "consumption"
  | "return"
  | "waste";
export type UnitMaterialReceiptEvidence =
  | "resolved"
  | "unresolved_reference"
  | null;

export interface UnitReportMaterialRow {
  id: string;
  transaction_type: UnitMaterialTransactionType;
  material_ref: string | null;
  material_code?: string | null;
  material_name?: string | null;
  material_description: string;
  quantity: string | null;
  unit: string;
  supplier: string;
  warehouse_document_reference: string;
  consumption_location: string;
  receipt_evidence?: UnitMaterialReceiptEvidence;
  receipt_resolved?: boolean;
}

export interface UnitReportMaterialPayload {
  transaction_type: UnitMaterialTransactionType;
  material_ref?: string | null;
  material_description: string;
  quantity?: string | number | null;
  unit: string;
  supplier?: string;
  warehouse_document_reference?: string;
  consumption_location?: string;
}

export function fetchUnitReportMaterials(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
): Promise<UnitReportMaterialRow[]> {
  return apiJson<UnitReportMaterialRow[]>(
    `${base(projectId, unit)}/${reportId}/materials/`,
  );
}

export function createUnitReportMaterial(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  payload: UnitReportMaterialPayload | UnitReportMaterialPayload[],
  options?: UnitSectionCreateOptions,
): Promise<UnitReportMaterialRow[]> {
  return apiJson<UnitReportMaterialRow[]>(
    `${base(projectId, unit)}/${reportId}/materials/`,
    {
      method: "POST",
      headers: idempotencyHeaders(options),
      body: JSON.stringify(withClientRowId(payload, options)),
    },
  );
}

export function updateUnitReportMaterial(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  rowId: string,
  payload: Partial<UnitReportMaterialPayload>,
): Promise<UnitReportMaterialRow> {
  return apiJson<UnitReportMaterialRow>(
    `${base(projectId, unit)}/${reportId}/materials/${rowId}/`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

export interface UnitSectionRow {
  id: string;
  row_number?: number;
  text?: string;
  kind?: string;
  owner_user?: string | null;
  due_date?: string | null;
  severity?: string;
  immediate_action?: string;
  activity_description?: string;
  location?: string;
  quantity?: string | null;
  unit?: string | null;
  notes?: string;
  concrete_description?: string;
  volume_m3?: string;
  sampling_state?: string;
  lab_sample_code?: string;
  test_sheet_count?: number | null;
  batching_plant?: string;
  structural_element?: string;
  parcel?: string | null;
  zone?: string | null;
  block?: string | null;
  floor?: string | null;
  truck_delivery_note_number?: string;
}

export interface UnitReportAttachment {
  id: string;
  row_kind: string;
  row_id: string;
  declared_content_type?: string;
  size_bytes?: number | null;
  capture_date?: string | null;
  work_front?: string;
}

export function uploadUnitReportAttachment(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  { file, rowId, rowKind = "activity", captureDate, workFront }: {
    rowKind?: "activity" | "report";
    file: File;
    rowId: string;
    captureDate?: string;
    workFront?: string;
  },
): Promise<UnitReportAttachment> {
  const data = new FormData();
  data.append("file", file);
  data.append("row_kind", rowKind);
  data.append("row_id", rowId);
  data.append("declared_content_type", file.type);
  if (captureDate) data.append("capture_date", captureDate);
  if (workFront) data.append("work_front", workFront);
  return apiFormData<UnitReportAttachment>(`${base(projectId, unit)}/${reportId}/attachments/`, data);
}

export function fetchUnitSection(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  section: string,
): Promise<UnitSectionRow[]> {
  return apiJson<UnitSectionRow[]>(`${base(projectId, unit)}/${reportId}/${section}/`);
}

export function createUnitSection(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  section: string,
  payload: Record<string, unknown>,
): Promise<UnitSectionRow[]> {
  return apiJson<UnitSectionRow[]>(`${base(projectId, unit)}/${reportId}/${section}/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteUnitSection(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  section: string,
  rowId: string,
): Promise<void> {
  return apiJson<void>(`${base(projectId, unit)}/${reportId}/${section}/${rowId}/`, {
    method: "DELETE",
  });
}

export function deleteUnitReportMaterial(
  projectId: string,
  unit: CanonicalUnit,
  reportId: string,
  rowId: string,
): Promise<void> {
  return apiJson<void>(
    `${base(projectId, unit)}/${reportId}/materials/${rowId}/`,
    {
      method: "DELETE",
    },
  );
}

// ---------------------------------------------------------------------------
// Versioned offline sync v2 contract types and API (Feature 037)
// ---------------------------------------------------------------------------

export interface SyncV2Scope {
  kind: "unit" | "project_metadata";
  unit?: CanonicalUnit | string;
  report_date?: string;
  report_id?: string | null;
}

export interface SyncV2Target {
  kind: string;
  client_id?: string | null;
  server_id?: string | null;
}

export interface SyncV2Operation {
  operation_id: string;
  local_report_id: string;
  scope: SyncV2Scope;
  action: "create_report" | "create" | "update" | "delete" | string;
  target: SyncV2Target;
  base_revision: string | null;
  depends_on: string[];
  supersedes_operation_id?: string | null;
  payload: Record<string, unknown>;
}

export interface SyncV2Request {
  contract_version: 2;
  operations: SyncV2Operation[];
}

export type SyncV2Outcome =
  | "success"
  | "validation_error"
  | "conflict"
  | "retryable_failure";

export interface SyncV2TargetResult {
  supersedes?: string | null;
  kind?: string | null;
  client_id?: string | null;
  server_id?: string | null;
  report_id?: string | null;
  revision?: string | null;
}

export interface SyncV2Error {
  code: string;
  field?: string;
  message?: string;
}

export interface SyncV2ActivityLocation {
  execution_location_ref: string | null;
  execution_location_name: string | null;
  execution_location_code: string | null;
  execution_location_path: string | null;
  execution_location_grid_axis: string | null;
  execution_location_elevation: string | null;
  execution_location_is_active: boolean | null;
  parcel: string | null;
  block: string | null;
  floor: string | null;
  zone: string | null;
}

export interface SyncV2ResultItem {
  operation_id: string;
  outcome: SyncV2Outcome;
  status?: string;
  target?: SyncV2TargetResult;
  location?: SyncV2ActivityLocation | null;
  error?: SyncV2Error;
}

export interface SyncV2Response {
  contract_version: 2;
  synced_ids: string[];
  results: SyncV2ResultItem[];
}

export function syncOperationsV2(
  projectId: string,
  request: SyncV2Request,
): Promise<SyncV2Response> {
  return apiJson<SyncV2Response>(
    `/v1/projects/${projectId}/daily-reports/sync-operations/v2/`,
    {
      method: "POST",
      body: JSON.stringify(request),
    },
  );
}
