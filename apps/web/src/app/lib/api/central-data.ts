import {
  apiJson,
  downloadApiAttachmentWithMeta,
  type DownloadAttachmentResult,
} from "@/app/lib/api-client";
import { PATHS } from "@/app/routeVars";

const projectBase = (projectId: string) => `/${PATHS.API_PROJECTS}/${projectId}`;

export interface PortfolioSummary {
  projects: Array<{
    project_id: string;
    project_code: string;
    project_name: string;
    currency: string;
    total_budget: number;
    total_commitment: number;
    total_actual: number;
  }>;
  totals_by_currency: Record<
    string,
    {
      total_budget: number;
      total_commitment: number;
      total_actual: number;
      project_count: number;
    }
  >;
  totals: { project_count: number; note?: string };
}

export function fetchPortfolioSummary() {
  return apiJson<PortfolioSummary>(`/v1/portfolio/summary/`);
}

export interface OrganizationUnit {
  id: string;
  code: string;
  name: string;
  parent?: string | null;
  status: string;
}

export function fetchOrganizationUnits() {
  return apiJson<OrganizationUnit[] | { results: OrganizationUnit[] }>(
    `/v1/organization-units/`,
  );
}

export function createOrganizationUnit(body: {
  code: string;
  name: string;
  parent?: string | null;
  status?: string;
}) {
  return apiJson<OrganizationUnit>(`/v1/organization-units/`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export interface ManagedContractType {
  id: string;
  code: string;
  name_fa: string;
  name_en: string;
  is_active: boolean;
}

export function fetchContractTypes() {
  return apiJson<ManagedContractType[] | { results: ManagedContractType[] }>(
    `/v1/contract-types/`,
  );
}

export interface MeasurementUnit {
  id: string;
  unit_name: string;
  unit_symbol: string;
  is_active?: boolean;
}

export function fetchMeasurementUnits() {
  return apiJson<MeasurementUnit[] | { results: MeasurementUnit[] }>(
    `/v1/measurement-units/`,
  );
}

export function createMeasurementUnit(body: { unit_name: string; unit_symbol?: string }) {
  return apiJson<MeasurementUnit>(`/v1/measurement-units/`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateMeasurementUnitAvailability(id: string, isActive: boolean) {
  return apiJson<MeasurementUnit>(`/v1/measurement-units/${id}/availability/`, {
    method: "PATCH",
    body: JSON.stringify({ is_active: isActive }),
  });
}

export function createContractType(body: {
  code: string;
  name_fa: string;
  name_en?: string;
  is_active?: boolean;
}) {
  return apiJson<ManagedContractType>(`/v1/contract-types/`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export interface IPCCollectionList {
  results: Array<{
    id: string;
    amount: string;
    collected_at: string;
    currency: string;
    reference: string;
  }>;
  collections_total: string;
  remaining_receivable: string;
  gross_amount: string;
  net_amount: string | null;
}

export function fetchIPCCollections(projectId: string, ipcId: string) {
  return apiJson<IPCCollectionList>(
    `${projectBase(projectId)}/ipcs/${ipcId}/collections/`,
  );
}

export function addIPCCollection(
  projectId: string,
  ipcId: string,
  body: { amount: string; collected_at: string; currency?: string; reference?: string },
) {
  return apiJson(`${projectBase(projectId)}/ipcs/${ipcId}/collections/`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export interface CBSNode {
  id: string;
  cbs_code: string;
  cbs_name: string;
  cost_type: string;
  depth: number;
}

export function fetchCBS(projectId: string) {
  return apiJson<CBSNode[]>(`${projectBase(projectId)}/cbs/`);
}

export function createCBSNode(
  projectId: string,
  body: { cbs_code: string; cbs_name: string; cost_type?: string; parent_id?: string },
) {
  return apiJson<CBSNode>(`${projectBase(projectId)}/cbs/`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export interface CommitmentRow {
  id: string;
  commitment_number: string;
  amount: string;
  remaining: number;
  status: string;
  counterparty: string;
  payment_terms?: string;
  contract?: string | null;
  requisition?: string | null;
}

export function fetchCommitments(projectId: string) {
  return apiJson<CommitmentRow[] | { results: CommitmentRow[] }>(
    `${projectBase(projectId)}/commitments/`,
  );
}

export function createCommitment(
  projectId: string,
  body: Record<string, unknown>,
) {
  return apiJson<CommitmentRow>(`${projectBase(projectId)}/commitments/`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export interface PaymentRow {
  id: string;
  commitment: string | null;
  actual_cost: string | null;
  amount: string;
  paid_at: string;
  document_ref: string;
  status: string;
  duplicate_exception_reason?: string;
}

export function fetchPayments(projectId: string) {
  return apiJson<PaymentRow[]>(`${projectBase(projectId)}/payments/`);
}

export function createPayment(
  projectId: string,
  body: Record<string, unknown>,
) {
  return apiJson<PaymentRow>(`${projectBase(projectId)}/payments/`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export interface LedgerRow {
  row_type: "commitment" | "actual" | "payment";
  id: string;
  amount: number;
  document_ref: string;
  status: string;
  commitment_id?: string | null;
}

export function fetchLedgerReport(projectId: string) {
  return apiJson<{ rows: LedgerRow[] }>(
    `${projectBase(projectId)}/costs/ledger-report/`,
  );
}

export function createCommitmentFromRequisition(
  projectId: string,
  requisitionId: string,
  body: Record<string, unknown>,
) {
  return apiJson<CommitmentRow>(
    `${projectBase(projectId)}/requisitions/${requisitionId}/create-commitment/`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

export type StakeholderEntityType = "" | "person" | "organization";

export type StakeholderIssueCode =
  | "missing_role"
  | "missing_owner"
  | "missing_scores"
  | "missing_need"
  | "no_contact"
  | "invalid_contact";

export type StakeholderOrdering =
  | "name"
  | "-name"
  | "role"
  | "-role"
  | "status"
  | "-status";

export interface DeletedStakeholderHistoryNotice {
  has_deleted_history: true;
  count: number;
  records: Array<{ id: string; name: string; role: string; deleted_at: string | null }>;
}

export interface StakeholderRow {
  entity_type: StakeholderEntityType;
  identity_number: string | null;
  deleted_history_notice?: DeletedStakeholderHistoryNotice | null;
  id: string;
  name: string;
  organization_name: string;
  role: string;
  email: string | null;
  phone: string | null;
  influence: number | null;
  interest: number | null;
  communication_need: string;
  relationship_owner: string | null;
  relationship_owner_name?: string | null;
  relationship_owner_active?: boolean | null;
  status: string;
  contacts_redacted?: boolean;
  quality_issues?: StakeholderIssueCode[];
  created_at?: string;
}

export interface StakeholderListParams {
  q?: string;
  role?: string;
  status?: string;
  entity_type?: string;
  relationship_owner?: string;
  issue?: StakeholderIssueCode | "";
  ordering?: StakeholderOrdering;
  page?: number;
  page_size?: number;
}

export interface StakeholderListResponse {
  results: StakeholderRow[];
  count: number;
  page?: number;
  page_size?: number;
}

export interface StakeholderMatrixCell {
  influence: number;
  interest: number;
  stakeholders: Array<{ id: string; name: string }>;
}

export interface StakeholderMatrixResponse {
  cells: StakeholderMatrixCell[];
  total_count: number;
  complete_count: number;
  incomplete_count: number;
}

export interface StakeholderRoleStatusBucket {
  role: string;
  normalized_role: string;
  active: number;
  inactive: number;
  total: number;
}

export interface StakeholderContactCoverage {
  active_total: number;
  with_valid_contact: number;
  coverage_pct: number | null;
  phone_only: number;
  email_only: number;
  both: number;
  neither: number;
  invalid_contact_count: number;
}

export interface StakeholderAnalyticsResponse {
  total_count: number;
  active_count: number;
  inactive_count: number;
  role_status_distribution: StakeholderRoleStatusBucket[];
  ownership_and_assessment: {
    active_total: number;
    missing_owner_count: number;
    missing_need_count: number;
    missing_role_count: number;
    missing_scores_count: number;
    public_deficient_count: number;
    deficient_count: number;
  };
  contact_coverage?: StakeholderContactCoverage;
}

export interface CommunicationPlanRow {
  id: string;
  audience: string;
  message: string;
  channel_type: string;
  frequency: string;
  owner: string | null;
  stakeholder: string | null;
  stakeholder_name?: string | null;
  status: string;
  created_at: string;
}

function buildStakeholderQueryString(
  params?: StakeholderListParams,
  { includePagination = true }: { includePagination?: boolean } = {},
): string {
  const sp = new URLSearchParams();
  if (!params) return "";
  if (params.q && params.q.trim()) sp.set("q", params.q.trim());
  if (params.role) sp.set("role", params.role);
  if (params.status) sp.set("status", params.status);
  if (params.entity_type) sp.set("entity_type", params.entity_type);
  if (params.relationship_owner) sp.set("relationship_owner", params.relationship_owner);
  if (params.issue) sp.set("issue", params.issue);
  if (params.ordering) sp.set("ordering", params.ordering);
  if (includePagination) {
    if (params.page != null && params.page >= 1) sp.set("page", String(params.page));
    if (params.page_size != null && params.page_size >= 1) sp.set("page_size", String(params.page_size));
  }
  return sp.toString();
}

export function fetchStakeholders(
  projectId: string,
  params?: StakeholderListParams,
  signal?: AbortSignal,
) {
  const qs = buildStakeholderQueryString(params, { includePagination: true });
  return apiJson<StakeholderListResponse>(
    `${projectBase(projectId)}/stakeholders/${qs ? `?${qs}` : ""}`,
    { signal },
  );
}

/** Active contractors registered on ذینفعان for پیمانکار pickers (unpaginated). */
export function fetchProjectContractors(projectId: string) {
  return fetchStakeholders(projectId, { role: "contractor", status: "active" });
}

export function fetchStakeholderMatrix(
  projectId: string,
  params?: StakeholderListParams,
  signal?: AbortSignal,
) {
  const qs = buildStakeholderQueryString(params, { includePagination: false });
  return apiJson<StakeholderMatrixResponse>(
    `${projectBase(projectId)}/stakeholders/matrix/${qs ? `?${qs}` : ""}`,
    { signal },
  );
}

export function fetchStakeholderAnalytics(
  projectId: string,
  params?: StakeholderListParams,
  signal?: AbortSignal,
) {
  const qs = buildStakeholderQueryString(params, { includePagination: false });
  return apiJson<StakeholderAnalyticsResponse>(
    `${projectBase(projectId)}/stakeholders/analytics/${qs ? `?${qs}` : ""}`,
    { signal },
  );
}

export interface StakeholderExportResult extends DownloadAttachmentResult {
  exportId: string | null;
  exportedCount: number | null;
  confidentiality: "public" | "with_contacts" | null;
  extractedAt: string | null;
}

export async function exportStakeholdersXlsx(
  projectId: string,
  params?: StakeholderListParams,
  language?: string,
  signal?: AbortSignal,
): Promise<StakeholderExportResult> {
  const sp = new URLSearchParams(buildStakeholderQueryString(params, { includePagination: false }));
  if (language) sp.set("lang", language.startsWith("en") ? "en" : "fa");
  const qs = sp.toString();
  const res = await downloadApiAttachmentWithMeta(
    `${projectBase(projectId)}/stakeholders/export.xlsx${qs ? `?${qs}` : ""}`,
    "stakeholders.xlsx",
    signal,
  );
  const countHeader = res.headers.get("X-Stakeholder-Export-Count");
  const parsedCount = countHeader != null && /^\d+$/.test(countHeader) ? Number(countHeader) : null;
  const confHeader = res.headers.get("X-Stakeholder-Export-Confidentiality");
  const confidentiality =
    confHeader === "public" || confHeader === "with_contacts" ? confHeader : null;
  return {
    ...res,
    exportId: res.headers.get("X-Stakeholder-Export-Id"),
    exportedCount: parsedCount,
    confidentiality,
    extractedAt: res.headers.get("X-Stakeholder-Export-Timestamp"),
  };
}

export function deleteStakeholder(projectId: string, id: string) {
  return apiJson<void>(`${projectBase(projectId)}/stakeholders/${id}/`, { method: "DELETE" });
}

export function restoreStakeholder(projectId: string, id: string) {
  return apiJson<StakeholderRow>(`${projectBase(projectId)}/stakeholders/${id}/restore/`, { method: "POST" });
}

type StakeholderWrite = Record<string, unknown> & { confirm_duplicate?: boolean };

export function createStakeholder(
  projectId: string,
  body: StakeholderWrite,
) {
  return apiJson<StakeholderRow>(`${projectBase(projectId)}/stakeholders/`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function updateStakeholder(
  projectId: string,
  stakeholderId: string,
  body: StakeholderWrite,
) {
  return apiJson<StakeholderRow>(
    `${projectBase(projectId)}/stakeholders/${stakeholderId}/`,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
  );
}

export function fetchCommunicationPlans(projectId: string, signal?: AbortSignal) {
  return apiJson<{ results: CommunicationPlanRow[] }>(
    `${projectBase(projectId)}/communication-plans/`,
    { signal },
  );
}

export function createCommunicationPlan(
  projectId: string,
  body: {
    audience: string;
    message: string;
    frequency: string;
    channel_type?: string;
    owner?: string | null;
    stakeholder?: string | null;
    status?: string;
  },
) {
  return apiJson<CommunicationPlanRow>(
    `${projectBase(projectId)}/communication-plans/`,
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
}

export function updateCommunicationPlan(
  projectId: string,
  planId: string,
  body: Partial<CommunicationPlanRow>,
  signal?: AbortSignal,
) {
  return apiJson<CommunicationPlanRow>(
    `${projectBase(projectId)}/communication-plans/${planId}/`,
    {
      method: "PATCH",
      body: JSON.stringify(body),
      signal,
    },
  );
}

export function deleteCommunicationPlan(projectId: string, planId: string) {
  return apiJson<void>(
    `${projectBase(projectId)}/communication-plans/${planId}/`,
    { method: "DELETE" },
  );
}

export function asList<T>(data?: T[] | { results?: T[] } | null): T[] {
  if (!data) return [];
  return Array.isArray(data) ? data : (data.results ?? []);
}
