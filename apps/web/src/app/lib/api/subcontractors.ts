import { PATHS } from "@/app/routeVars";
import { apiJson, downloadApiAttachment } from "@/app/lib/api-client";

const base = (projectId: string) => `/${PATHS.API_PROJECTS}/${projectId}`;

export interface FinancialSummary {
  outstanding: number | string;
  retention_held: number | string;
}

export interface FinancialStatus extends FinancialSummary {
  total_billed: number | string;
  total_paid: number | string;
  advance_paid: number | string;
  advance_recovered: number | string;
  advance_remaining: number | string;
}

export interface PerformanceScore {
  id: string;
  score_date: string;
  progress_score: number | null;
  quality_score: number | null;
  hse_score: number | null;
  payment_compliance_score: number | null;
  cooperation_score: number | null;
  overall_score: number | null;
  evaluator: string;
  notes: string;
}

export interface SubcontractorWarning {
  id: string;
  warning_date: string;
  warning_type: string;
  reason: string;
  issued_by: string;
  resolved: boolean;
  resolved_date: string | null;
  resolution_notes: string;
}

export interface RecentActivity {
  id: string;
  report_id: string;
  report_date: string;
  shift: string;
  zone: string | null;
  block: string | null;
  floor: string | null;
  activity_description: string;
  headcount: number | null;
  quantity: number | null;
  unit: string | null;
}

export interface SubcontractorRow {
  id: string;
  company_name: string;
  contract: string | null;
  contract_state?: "linked" | "unlinked" | "unavailable";
  discipline: string;
  responsible_person?: string | null;
  phone?: string | null;
  status: string;
  latest_score: number | string | null;
  latest_score_date?: string | null;
  financial_summary: FinancialSummary | null;
  risk_flag: boolean;
  risk_reasons: string[];
  warning_count: number;
  active_warning_types?: string[];
}

export interface SubcontractorDetail extends SubcontractorRow {
  contract_summary: {
    id: string;
    contract_number: string;
    counterparty: string;
    contract_type: string;
    original_amount: number | string | null;
    adjusted_amount: number | string | null;
    effective_amount?: number | string | null;
    status: string;
  } | null;
  financial_status: FinancialStatus | null;
  performance_history: PerformanceScore[];
  warnings: SubcontractorWarning[];
  recent_activities: RecentActivity[];
  average_overall: number | null;
  trend: "improving" | "declining" | "stable";
}

export interface ScoreListResponse {
  results: PerformanceScore[];
  average_overall: number | null;
  trend: string;
}

export interface ContractOption {
  id: string;
  contract_number: string;
  counterparty: string;
  status: string;
}

export interface HomonymMatch {
  id: string;
  company_name: string;
  discipline: string;
  status: string;
}

export interface DeleteDependencySummary {
  subcontractor_id: string;
  company_name: string;
  has_linked_contract: boolean;
  contract_state: "linked" | "unlinked" | "unavailable";
  open_warnings_count: number;
  scores_count: number;
  dossier_items_count: number;
  has_open_dependencies: boolean;
}

export type DossierSectionKey =
  | "identity"
  | "technical_capacity"
  | "hse_quality"
  | "commercial"
  | "scope";

export type DossierStageKey = "qualification" | "award";

export type DossierItemStatusKey =
  | "missing"
  | "pending_review"
  | "valid"
  | "deficient"
  | "expired";

export interface DossierItemVersion {
  id: number;
  version: number;
  status: DossierItemStatusKey;
  document_ref: string | null;
  evidence_url: string | null;
  expiry_date: string | null;
  deficiency_reason: string;
  notes: string;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  archived_by_name: string | null;
  archived_at: string;
}

export interface DossierItem {
  id: string;
  section: DossierSectionKey;
  stage: DossierStageKey;
  item_code: string;
  title: string;
  is_required: boolean;
  owner_unit: string;
  status: DossierItemStatusKey;
  effective_status: DossierItemStatusKey;
  version: number;
  expiry_date: string | null;
  document_ref: string | null;
  evidence_url: string | null;
  deficiency_reason: string;
  notes: string;
  reviewed_by: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  versions: DossierItemVersion[];
}

export interface DossierStageSummary {
  stage: DossierStageKey;
  status: "needs_configuration" | "incomplete" | "complete";
  required_total: number;
  required_valid: number;
  optional_total: number;
  optional_valid: number;
  completion_pct: number;
  is_complete: boolean;
  deficiencies: Array<{
    id: string;
    item_code: string;
    section: DossierSectionKey;
    title: string;
    status: DossierItemStatusKey;
    owner_unit: string;
    deficiency_reason: string;
    expiry_date: string | null;
  }>;
}

export interface DossierSummary {
  overall_status: "needs_configuration" | "incomplete" | "complete";
  overall_completion_pct: number;
  required_total: number;
  required_valid: number;
  expired_count: number;
  deficient_count: number;
  qualification: DossierStageSummary;
  award: DossierStageSummary;
}

export interface ContractScopeItem {
  id: string;
  boq_code: string;
  description: string;
  quantity: string | null;
  unit_name: string | null;
  unit_price: string | null;
  total_amount: string | null;
  activity_id: string | null;
  activity_code: string | null;
  activity_name: string | null;
  wbs_code: string | null;
  needs_activity_link: boolean;
}

export interface ContractAssignmentRecord {
  id: number;
  contract_id: string | null;
  contract_number: string | null;
  counterparty: string | null;
  contract_status: string | null;
  contract_available: boolean;
  effective_from: string | null;
  effective_to: string | null;
  is_current: boolean;
  change_reason: string;
  assigned_by_name: string | null;
}

export interface ContractScopeOverview {
  contract_state: "linked" | "unlinked" | "unavailable";
  shared_subcontractor_count: number;
  shared_subcontractors: Array<{ id: string; company_name: string; status: string }>;
  scope_items: ContractScopeItem[];
  unlinked_scope_items_count: number;
  assignments: ContractAssignmentRecord[];
}

export interface SubcontractorDossierResponse {
  summary: DossierSummary;
  items: DossierItem[];
  contract_scope: ContractScopeOverview;
  created_count?: number;
}

export function fetchSubcontractors(
  projectId: string,
  params: Record<string, string> = {},
  signal?: AbortSignal,
) {
  const qs = new URLSearchParams(params).toString();
  return apiJson<{ results: SubcontractorRow[]; count: number }>(
    `${base(projectId)}/subcontractors/${qs ? `?${qs}` : ""}`,
    { signal },
  );
}

export function fetchContractOptions(projectId: string) {
  return apiJson<{ results: ContractOption[] }>(`${base(projectId)}/subcontractors/contract-options/`);
}

export function exportSubcontractorList(projectId: string, params: Record<string, string>) {
  const qs = new URLSearchParams(params).toString();
  return downloadApiAttachment(
    `${base(projectId)}/subcontractors/export.xlsx${qs ? `?${qs}` : ""}`,
    "subcontractors.xlsx",
  );
}

export function exportSubcontractorDossier(projectId: string, id: string) {
  return downloadApiAttachment(
    `${base(projectId)}/subcontractors/${id}/export.xlsx`,
    `subcontractor-${id}.xlsx`,
  );
}

export function exportSubcontractorActivities(
  projectId: string,
  id: string,
  params: { from?: string; to?: string } = {},
) {
  const clean: Record<string, string> = {};
  if (params.from) clean.from = params.from;
  if (params.to) clean.to = params.to;
  const qs = new URLSearchParams(clean).toString();
  return downloadApiAttachment(
    `${base(projectId)}/subcontractors/${id}/activities/export.xlsx${qs ? `?${qs}` : ""}`,
    `subcontractor-${id}-activities.xlsx`,
  );
}

export function fetchSubcontractorHomonyms(
  projectId: string,
  companyName: string,
  excludeId?: string,
) {
  const qs = new URLSearchParams({ company_name: companyName });
  if (excludeId) qs.set("exclude_id", excludeId);
  return apiJson<{ count: number; results: HomonymMatch[] }>(
    `${base(projectId)}/subcontractors/homonyms/?${qs.toString()}`,
  );
}

export function fetchSubcontractorDeleteCheck(projectId: string, id: string) {
  return apiJson<DeleteDependencySummary>(
    `${base(projectId)}/subcontractors/${id}/delete-check/`,
  );
}

export function deleteSubcontractor(projectId: string, id: string) {
  return apiJson<void>(`${base(projectId)}/subcontractors/${id}/`, {
    method: "DELETE",
  });
}

export function fetchSubcontractorDossier(projectId: string, id: string) {
  return apiJson<SubcontractorDossierResponse>(
    `${base(projectId)}/subcontractors/${id}/dossier/`,
  );
}

export function initializeSubcontractorDossier(projectId: string, id: string) {
  return apiJson<SubcontractorDossierResponse>(
    `${base(projectId)}/subcontractors/${id}/dossier/initialize/`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export function createDossierItem(
  projectId: string,
  subId: string,
  body: Record<string, unknown>,
) {
  return apiJson<DossierItem>(
    `${base(projectId)}/subcontractors/${subId}/dossier/items/`,
    { method: "POST", body: JSON.stringify(body) },
  );
}

export function updateDossierItem(
  projectId: string,
  subId: string,
  itemId: string,
  body: Record<string, unknown>,
) {
  return apiJson<DossierItem>(
    `${base(projectId)}/subcontractors/${subId}/dossier/items/${itemId}/`,
    { method: "PATCH", body: JSON.stringify(body) },
  );
}

export function deleteDossierItem(projectId: string, subId: string, itemId: string) {
  return apiJson<void>(
    `${base(projectId)}/subcontractors/${subId}/dossier/items/${itemId}/`,
    { method: "DELETE" },
  );
}

export function fetchSubcontractor(projectId: string, id: string) {
  return apiJson<SubcontractorDetail>(`${base(projectId)}/subcontractors/${id}/`);
}

export function createSubcontractor(projectId: string, body: Record<string, unknown>) {
  return apiJson<SubcontractorRow>(`${base(projectId)}/subcontractors/`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateSubcontractor(projectId: string, id: string, body: Record<string, unknown>) {
  return apiJson<SubcontractorDetail>(`${base(projectId)}/subcontractors/${id}/`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export function fetchScores(projectId: string, subId: string) {
  return apiJson<ScoreListResponse>(`${base(projectId)}/subcontractors/${subId}/scores/`);
}

export function createScore(projectId: string, subId: string, body: Record<string, unknown>) {
  return apiJson<PerformanceScore>(`${base(projectId)}/subcontractors/${subId}/scores/`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function createWarning(projectId: string, subId: string, body: Record<string, unknown>) {
  return apiJson<SubcontractorWarning>(`${base(projectId)}/subcontractors/${subId}/warnings/`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function resolveWarning(
  projectId: string,
  subId: string,
  warningId: string,
  body: Record<string, unknown>,
) {
  return apiJson<SubcontractorWarning>(
    `${base(projectId)}/subcontractors/${subId}/warnings/${warningId}/`,
    { method: "PATCH", body: JSON.stringify(body) },
  );
}

export function formatFaAmount(v: number | string | null | undefined, language?: string) {
  if (v == null || v === "") return "—";
  const raw = String(v);
  const digits = raw.replace(".", "").replace("-", "").replace(/^0+/, "");
  if (digits.length > 15) return raw;
  const n = Number(raw);
  if (!Number.isFinite(n)) return raw;
  const locale = language?.startsWith("en") ? "en-US" : "fa-IR";
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 8 }).format(n);
}

export function asScore(v: number | string | null | undefined): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export function formatScore(v: number | string | null | undefined): string {
  const n = asScore(v);
  if (n == null) return "—";
  const hundredths = Math.round((n + Number.EPSILON) * 100);
  return (hundredths / 100).toFixed(hundredths % 10 === 0 ? 1 : 2);
}

export const STATUS_LABELS: Record<string, string> = {
  active: "فعال",
  suspended: "تعلیق",
  completed: "تکمیل شده",
  terminated: "فسخ",
};

export const STATUS_COLORS: Record<string, string> = {
  active: "bg-success-100 text-success-800",
  suspended: "bg-warning-100 text-warning-800",
  completed: "bg-info-100 text-info-800",
  terminated: "bg-danger-100 text-danger-800",
};

export const WARNING_TYPE_LABELS: Record<string, string> = {
  verbal: "تذکر شفاهی",
  written: "اخطار کتبی",
  final: "اخطار نهایی",
  contract_suspension: "تعلیق قرارداد",
};

export const WARNING_TYPE_COLORS: Record<string, string> = {
  verbal: "bg-neutral-100 text-neutral-700",
  written: "bg-warning-100 text-warning-800",
  final: "bg-danger-100 text-danger-800",
  contract_suspension: "bg-danger-200 text-danger-900",
};

export function scoreColor(score: number | string | null | undefined): string {
  const value = asScore(score);
  if (value == null) return "text-muted-foreground";
  if (value >= 8) return "text-success-600";
  if (value >= 6) return "text-warning-600";
  return "text-danger-600";
}

export function scoreBg(score: number | string | null | undefined): string {
  const value = asScore(score);
  if (value == null) return "";
  if (value >= 8) return "bg-success-50";
  if (value >= 6) return "bg-warning-50";
  return "bg-danger-50";
}

export function computeOverallLive(scores: Record<string, number | null>): number | null {
  const progress = scores.progress_score;
  const hse = scores.hse_score;
  if (progress == null || hse == null) return null;
  const weights: [number | null, number][] = [
    [progress, 0.3],
    [scores.quality_score, 0.25],
    [hse, 0.25],
    [scores.payment_compliance_score, 0.1],
    [scores.cooperation_score, 0.1],
  ];
  let sum = 0;
  let wTotal = 0;
  for (const [val, w] of weights) {
    if (val != null) {
      sum += val * w;
      wTotal += w;
    }
  }
  return wTotal > 0 ? Math.round((sum / wTotal) * 100) / 100 : null;
}
