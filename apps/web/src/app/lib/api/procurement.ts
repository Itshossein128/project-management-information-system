import { client } from "./client";

// Types
export type RequisitionScope = 'block' | 'workshop';

export interface Block {
  id: string;
  project: string;
  block_code: string;
  block_name: string;
  wbs: string | null;
  wbs_code?: string | null;
  wbs_name?: string | null;
  budget: string;
  is_active: boolean;
  block_kind?: 'standard' | 'workshop';
  block_kind_display?: string;
  is_system?: boolean;
  created_at: string;
  updated_at: string;
}

export interface BlockPayload {
  block_code: string;
  block_name: string;
  wbs?: string | null;
  budget?: string | number;
  is_active?: boolean;
}

export interface RequisitionItem {
  id: string;
  line_number: number;
  material: string;
  material_name: string;
  material_code: string;
  wbs_node: string | null;
  activity?: string | null;
  activity_code?: string | null;
  activity_name?: string | null;
  reason?: string;
  requested_qty: string;
  approved_qty: string | null;
  purchased_qty: string;
  status: string;
  status_display: string;
  assigned_to: string | null;
  assigned_to_name: string | null;
  notes: string;
}

export type WorkflowStepState = "completed" | "current" | "pending" | "skipped" | "rejected";

export interface PartialApproveDetail {
  item_id: string;
  line_number: number;
  material_code: string;
  requested_qty: string;
  approved_qty: string;
  status: string;
}

export interface WorkflowStepEvent {
  action?: string;
  action_display?: string;
  performed_at?: string;
  performed_by_name?: string;
  details?: PartialApproveDetail[];
}

export interface WorkflowStep {
  code: string;
  label: string;
  required_role: string;
  required_role_label: string;
  state: WorkflowStepState;
  completed_at?: string | null;
  completed_by_name?: string | null;
  events?: WorkflowStepEvent[];
}

export interface NextApprover {
  role: string;
  role_label: string;
}

export interface ApprovalSummary {
  last_action?: {
    at: string;
    by_name: string | null;
    action: string;
    action_display: string;
    step_label: string;
  } | null;
  workflow_progress: string;
  workflow_step_label: string | null;
}

export interface RequisitionHeader {
  id: string;
  project: string;
  scope: RequisitionScope;
  scope_display?: string;
  block: string;
  block_code: string;
  block_name: string;
  requisition_number: string;
  requisition_type: string;
  requisition_type_display: string;
  priority: string;
  priority_display: string;
  urgency: string;
  status: string;
  status_display: string;
  requested_by: number;
  requested_by_name: string;
  request_date: string;
  required_by_date: string | null;
  is_grn_provisional: boolean;
  notes: string;
  items?: RequisitionItem[];
  item_count?: number;
  workflow_timeline?: WorkflowStep[];
  next_approver?: NextApprover | null;
  approval_summary?: ApprovalSummary;
  last_action_at?: string | null;
  last_action_by_name?: string | null;
  last_action_display?: string | null;
  next_approver_role?: string | null;
  next_approver_role_label?: string | null;
  workflow_progress?: string | null;
  workflow_step_label?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApprovalLog {
  id: string;
  requisition: string;
  requisition_number?: string;
  requisition_scope?: RequisitionScope;
  step_from: string;
  step_from_display: string;
  step_to: string;
  step_to_display: string;
  action: string;
  action_display: string;
  performed_by: number;
  performed_by_name: string;
  performed_at: string;
  comments: string;
  details?: PartialApproveDetail[];
  delay_hours?: number | null;
}

export interface InventoryAllocation {
  id: string;
  requisition_item: string;
  block: string;
  block_code: string;
  material: string;
  material_name: string;
  mr_tag: string;
  allocated_qty: string;
  received_qty: string;
  issued_qty: string;
  available_qty: number;
  created_at: string;
  updated_at: string;
}

export interface InternalTransfer {
  id: string;
  source_block: string;
  source_block_code: string;
  target_block: string;
  target_block_code: string;
  material: string;
  material_name: string;
  quantity: string;
  reason: string;
  approved_by: number | null;
  approved_at: string | null;
  status: string;
  status_display: string;
  cost_adjustment_notes: string;
  created_at: string;
  updated_at: string;
}

function normalizeList<T>(data: any): T[] {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.results)) return data.results;
  return [];
}

// Blocks API
export async function fetchBlocks(
  projectId: string,
  options?: { standardOnly?: boolean; includeSystem?: boolean },
): Promise<Block[]> {
  const params: Record<string, string> = {};
  if (options?.includeSystem) {
    params.include_system = 'true';
  } else if (options?.standardOnly !== false) {
    params.exclude_system = 'true';
  }
  const { data } = await client.get<any>(`/v1/projects/${projectId}/blocks/`, { params });
  return normalizeList<Block>(data);
}

export async function createBlock(projectId: string, payload: BlockPayload): Promise<Block> {
  const { data } = await client.post<Block>(`/v1/projects/${projectId}/blocks/`, payload);
  return data;
}

export async function updateBlock(
  projectId: string,
  blockId: string,
  payload: Partial<BlockPayload>,
): Promise<Block> {
  const { data } = await client.patch<Block>(`/v1/projects/${projectId}/blocks/${blockId}/`, payload);
  return data;
}

export async function deleteBlock(projectId: string, blockId: string): Promise<void> {
  await client.delete(`/v1/projects/${projectId}/blocks/${blockId}/`);
}

// Requisitions API
export async function fetchRequisitions(projectId: string, params?: Record<string, any>): Promise<RequisitionHeader[]> {
  const { data } = await client.get<any>(`/v1/projects/${projectId}/requisitions/`, { params });
  return normalizeList<RequisitionHeader>(data);
}

export async function fetchRequisition(projectId: string, reqId: string): Promise<RequisitionHeader> {
  const { data } = await client.get<RequisitionHeader>(`/v1/projects/${projectId}/requisitions/${reqId}/`);
  return data;
}

export async function createRequisition(projectId: string, payload: any): Promise<RequisitionHeader> {
  const { data } = await client.post<RequisitionHeader>(`/v1/projects/${projectId}/requisitions/`, payload);
  return data;
}

// Approval Workflow API
export async function submitRequisition(projectId: string, reqId: string, comments: string = ""): Promise<RequisitionHeader> {
  const { data } = await client.post<RequisitionHeader>(`/v1/projects/${projectId}/requisitions/${reqId}/submit/`, { comments });
  return data;
}

export async function approveRequisition(projectId: string, reqId: string, comments: string = ""): Promise<RequisitionHeader> {
  const { data } = await client.post<RequisitionHeader>(`/v1/projects/${projectId}/requisitions/${reqId}/approve/`, { comments });
  return data;
}

export async function rejectRequisition(projectId: string, reqId: string, comments: string = ""): Promise<RequisitionHeader> {
  const { data } = await client.post<RequisitionHeader>(`/v1/projects/${projectId}/requisitions/${reqId}/reject/`, { comments });
  return data;
}

export async function returnRequisition(projectId: string, reqId: string, comments: string = ""): Promise<RequisitionHeader> {
  const { data } = await client.post<RequisitionHeader>(`/v1/projects/${projectId}/requisitions/${reqId}/return/`, { comments });
  return data;
}

export async function fetchApprovalLogs(projectId: string, reqId: string): Promise<ApprovalLog[]> {
  const { data } = await client.get<any>(`/v1/projects/${projectId}/requisitions/${reqId}/approval-logs/`);
  return normalizeList<ApprovalLog>(data);
}

// Procurement Operations API
export async function assignItems(projectId: string, reqId: string, assignments: any[]) {
  const { data } = await client.post(`/v1/projects/${projectId}/requisitions/${reqId}/assign-items/`, { assignments });
  return data;
}

export async function partialApprove(projectId: string, reqId: string, approvals: any[]) {
  const { data } = await client.post<any>(`/v1/projects/${projectId}/requisitions/${reqId}/partial-approve/`, { approvals });
  return data;
}

export async function holdRequisitionItem(projectId: string, itemId: string) {
  const { data } = await client.patch(`/v1/projects/${projectId}/requisition-items/${itemId}/hold/`);
  return data;
}

export async function approveTransfer(projectId: string, transferId: string): Promise<InternalTransfer> {
  const { data } = await client.post<InternalTransfer>(`/v1/projects/${projectId}/transfers/${transferId}/approve/`);
  return data;
}

export async function rejectTransfer(projectId: string, transferId: string, reason = ""): Promise<InternalTransfer> {
  const { data } = await client.post<InternalTransfer>(`/v1/projects/${projectId}/transfers/${transferId}/reject/`, { reason });
  return data;
}

// Block Inventory API
export async function fetchBlockStock(projectId: string, blockId: string): Promise<any[]> {
  const { data } = await client.get<any>(`/v1/projects/${projectId}/blocks/${blockId}/stock/`);
  return normalizeList<any>(data);
}

export async function recordGRN(projectId: string, blockId: string, payload: { requisition_item_id: string; received_qty: number }) {
  const { data } = await client.post<any>(`/v1/projects/${projectId}/blocks/${blockId}/grn/`, payload);
  return data;
}

export async function issueStock(projectId: string, blockId: string, payload: { allocation_id: string; issue_qty: number }) {
  const { data } = await client.post<any>(`/v1/projects/${projectId}/blocks/${blockId}/issue/`, payload);
  return data;
}

// Internal Transfers API
export async function fetchTransfers(projectId: string): Promise<InternalTransfer[]> {
  const { data } = await client.get<any>(`/v1/projects/${projectId}/transfers/`);
  return normalizeList<InternalTransfer>(data);
}

export async function createTransfer(projectId: string, payload: any): Promise<InternalTransfer> {
  const { data } = await client.post<InternalTransfer>(`/v1/projects/${projectId}/transfers/`, payload);
  return data;
}

export interface LiquidityStatusItem {
  block_code: string;
  block_name: string;
  budget: number;
  total_requested_value: number;
  remaining_liquidity: number;
}

export interface LiquidityOnHoldItem {
  requisition_number: string;
  scope?: RequisitionScope;
  block_code: string;
  block_name: string;
  material_code: string;
  material_name: string;
  requested_qty: number;
  status: string;
}

export interface LiquidityReportResponse {
  project_id: string;
  on_hold_count?: number;
  items?: LiquidityOnHoldItem[];
  liquidity_status: LiquidityStatusItem[];
}

export interface MaterialDeviationItem {
  block_code: string;
  block_name?: string;
  material_code?: string;
  material_name: string;
  estimated_qty: number | null;
  requested_qty: number;
  total_purchased?: number;
  total_issued?: number;
  deviation_qty: number;
  deviation_percent: number;
}

export interface MaterialDeviationReportResponse {
  project_id: string;
  deviation_data: MaterialDeviationItem[];
}

export interface AuditTrailSummary {
  total_actions: number;
  approved_actions: number;
  rejected_actions: number;
}

export interface AuditTrailReportResponse {
  project_id: string;
  count: number;
  summary: AuditTrailSummary;
  logs?: ApprovalLog[];
}

// Reports API
export async function fetchLiquidityReport(projectId: string): Promise<LiquidityReportResponse> {
  const { data } = await client.get<LiquidityReportResponse>(`/v1/projects/${projectId}/reports/liquidity/`);
  return data;
}

export async function fetchMaterialDeviationReport(projectId: string): Promise<MaterialDeviationReportResponse> {
  const { data } = await client.get<MaterialDeviationReportResponse>(`/v1/projects/${projectId}/reports/material-deviation/`);
  return data;
}

export async function fetchAuditTrailReport(projectId: string, params?: Record<string, any>): Promise<AuditTrailReportResponse> {
  const { data } = await client.get<AuditTrailReportResponse>(`/v1/projects/${projectId}/reports/audit-trail/`, { params });
  return data;
}

export async function fetchProcurementStatusReport(projectId: string) {
  const { data } = await client.get<any>(`/v1/projects/${projectId}/reports/procurement-status/`);
  return data;
}

// ---------- Supplier Quotes (RFQ Comparison) ----------
export interface SupplierQuoteItem {
  id: string;
  requisition_item: string;
  line_number: number;
  material_code: string;
  material_name: string;
  offered_qty: string;
  unit_price: string;
  line_total: string;
  lead_time_days: number | null;
  notes: string;
}

export interface SupplierQuote {
  id: string;
  project: string;
  requisition: string;
  requisition_number: string;
  supplier: string;
  supplier_name: string;
  quote_number: string;
  quote_date: string;
  valid_until: string | null;
  currency: string;
  payment_terms: string;
  expected_delivery_date: string | null;
  status: 'received' | 'shortlisted' | 'selected' | 'rejected';
  status_display: string;
  is_selected: boolean;
  total_amount: string;
  notes: string;
  items: SupplierQuoteItem[];
  created_at: string;
}

export interface QuoteComparisonQuote {
  id: string;
  quote_number: string;
  supplier_id: string;
  supplier_name: string;
  quote_date: string;
  valid_until: string | null;
  currency: string;
  payment_terms: string;
  expected_delivery_date: string | null;
  status: string;
  is_selected: boolean;
  total_amount: number;
  quoted_item_count: number;
  is_lowest_total: boolean;
  is_fastest_delivery: boolean;
}

export interface QuoteComparisonOffer {
  quote_id: string;
  supplier_name: string;
  offered_qty: number | null;
  unit_price: number | null;
  line_total: number | null;
  lead_time_days: number | null;
  is_lowest_price: boolean;
}

export interface QuoteComparisonRow {
  requisition_item_id: string;
  line_number: number;
  material_code: string;
  material_name: string;
  requested_qty: number;
  approved_qty: number | null;
  activity_code: string | null;
  lowest_unit_price: number | null;
  offers: QuoteComparisonOffer[];
}

export interface QuoteComparisonResponse {
  requisition_id: string;
  requisition_number: string;
  quote_count: number;
  quotes: QuoteComparisonQuote[];
  items: QuoteComparisonRow[];
}

export async function fetchSupplierQuotes(
  projectId: string,
  params?: { requisition?: string; supplier?: string },
): Promise<SupplierQuote[]> {
  const { data } = await client.get<any>(`/v1/projects/${projectId}/quotes/`, { params });
  return normalizeList<SupplierQuote>(data);
}

export async function createSupplierQuote(
  projectId: string,
  payload: {
    requisition: string;
    supplier: string;
    quote_number?: string;
    quote_date: string;
    valid_until?: string | null;
    currency?: string;
    payment_terms?: string;
    expected_delivery_date?: string | null;
    notes?: string;
    items: Array<{
      requisition_item: string;
      offered_qty: string | number;
      unit_price: string | number;
      lead_time_days?: number | null;
      notes?: string;
    }>;
  },
): Promise<SupplierQuote> {
  const { data } = await client.post<SupplierQuote>(`/v1/projects/${projectId}/quotes/`, payload);
  return data;
}

export async function compareSupplierQuotes(
  projectId: string,
  requisitionId: string,
): Promise<QuoteComparisonResponse> {
  const { data } = await client.get<QuoteComparisonResponse>(
    `/v1/projects/${projectId}/quotes/compare/`,
    { params: { requisition: requisitionId } },
  );
  return data;
}

export async function selectSupplierQuote(
  projectId: string,
  quoteId: string,
): Promise<SupplierQuote> {
  const { data } = await client.post<SupplierQuote>(
    `/v1/projects/${projectId}/quotes/${quoteId}/select/`,
  );
  return data;
}

export async function createPOFromQuote(
  projectId: string,
  quoteId: string,
  payload?: { order_date?: string; expected_delivery_date?: string | null; notes?: string },
): Promise<ProcurementPO> {
  const { data } = await client.post<ProcurementPO>(
    `/v1/projects/${projectId}/quotes/${quoteId}/create-po/`,
    payload ?? {},
  );
  return data;
}

// ---------- Multi-item Purchase Orders ----------
export interface ProcurementPOItem {
  id: string;
  requisition_item: string | null;
  material: string;
  material_code: string;
  material_name: string;
  wbs_node: string | null;
  wbs_code: string | null;
  activity: string | null;
  activity_code: string | null;
  activity_name: string | null;
  activity_needed_date: string | null;
  ordered_qty: string;
  delivered_qty: string;
  unit_price: string;
  line_total: string;
  expected_delivery_date: string | null;
  actual_delivery_date: string | null;
  delay_days: number;
  delivery_status: string;
  delivery_status_display: string;
  delay_reason: string;
  notes: string;
}

export interface ProcurementPOFinancials {
  total_amount: number;
  committed_amount: number;
  paid_amount: number;
  remaining_balance: number;
  payment_status: 'unpaid' | 'partial' | 'paid';
}

export interface ProcurementPO {
  id: string;
  project: string;
  po_number: string;
  requisition: string | null;
  requisition_number: string | null;
  supplier: string;
  supplier_name: string;
  selected_quote: string | null;
  quote_number: string | null;
  contract: string | null;
  commitment: string | null;
  order_date: string;
  expected_delivery_date: string | null;
  actual_delivery_date: string | null;
  delay_days: number;
  currency: string;
  payment_terms: string;
  total_amount: string;
  payment_status: 'unpaid' | 'partial' | 'paid';
  payment_status_display: string;
  delivery_status: 'draft' | 'ordered' | 'partially_delivered' | 'delivered' | 'cancelled';
  delivery_status_display: string;
  delay_reason: string;
  notes: string;
  financials: ProcurementPOFinancials;
  items: ProcurementPOItem[];
  created_at: string;
}

export async function fetchPurchaseOrders(
  projectId: string,
  params?: { delivery_status?: string; supplier?: string; requisition?: string },
): Promise<ProcurementPO[]> {
  const { data } = await client.get<any>(`/v1/projects/${projectId}/purchase-orders/`, { params });
  return normalizeList<ProcurementPO>(data);
}

export async function recordPODelivery(
  projectId: string,
  poId: string,
  payload: {
    actual_delivery_date?: string;
    delay_reason?: string;
    post_grn?: boolean;
    deliveries: Array<{
      po_item_id: string;
      delivered_qty: string | number;
      actual_delivery_date?: string;
      delay_reason?: string;
    }>;
  },
): Promise<ProcurementPO> {
  const { data } = await client.post<ProcurementPO>(
    `/v1/projects/${projectId}/purchase-orders/${poId}/record-delivery/`,
    payload,
  );
  return data;
}

export async function createCommitmentFromPO(
  projectId: string,
  poId: string,
  payload: { commitment_number: string; commitment_date?: string; description?: string },
): Promise<any> {
  const { data } = await client.post(
    `/v1/projects/${projectId}/purchase-orders/${poId}/create-commitment/`,
    payload,
  );
  return data;
}

export async function fetchSuppliers(projectId: string): Promise<Array<{ id: string; supplier_name: string; supplier_code: string }>> {
  const { data } = await client.get<any>(`/v1/projects/${projectId}/suppliers/`);
  return normalizeList(data);
}

// ---------- Extended Module 17 Reports ----------
export async function fetchDelayedPurchasesReport(projectId: string) {
  const { data } = await client.get<any>(`/v1/projects/${projectId}/reports/delayed-purchases/`);
  return data;
}

export async function fetchSupplierPerformanceReport(projectId: string) {
  const { data } = await client.get<any>(`/v1/projects/${projectId}/reports/supplier-performance/`);
  return data;
}

export async function fetchScheduleImpactReport(projectId: string) {
  const { data } = await client.get<any>(`/v1/projects/${projectId}/reports/schedule-impact/`);
  return data;
}

export async function fetchPaymentObligationsReport(projectId: string) {
  const { data } = await client.get<any>(`/v1/projects/${projectId}/reports/payment-obligations/`);
  return data;
}

export async function fetchUpcomingNeedsReport(projectId: string, days = 30) {
  const { data } = await client.get<any>(`/v1/projects/${projectId}/reports/upcoming-needs/`, {
    params: { days },
  });
  return data;
}

export async function fetchProcurementOverviewReport(projectId: string) {
  const { data } = await client.get<any>(`/v1/projects/${projectId}/reports/procurement-overview/`);
  return data;
}
