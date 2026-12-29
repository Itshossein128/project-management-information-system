import { useProductTour } from "@/components/tour/useProductTour";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { PageHeader, Breadcrumb, LoadingSkeleton } from "@/components/layout/page-header";
import { ProjectProvider, useProject } from "~/contexts/project-context";
import {
  fetchLiquidityReport,
  fetchMaterialDeviationReport,
  fetchAuditTrailReport,
  fetchRequisitions,
  fetchDelayedPurchasesReport,
  fetchSupplierPerformanceReport,
  fetchPaymentObligationsReport,
  fetchUpcomingNeedsReport,
  fetchScheduleImpactReport,
  type ApprovalLog,
  type RequisitionScope,
} from "~/lib/api/procurement";
import { PATHS } from "~/routeVars";
import { formatDisplayDateTime } from "@/app/lib/jalali-utils";

function scopeLabel(scope: RequisitionScope | undefined, t: (key: string) => string): string {
  if (scope === "workshop") return t("pages.procurement.workshop.scopeWorkshop");
  if (scope === "block") return t("pages.procurement.workshop.scopeBlock");
  return "—";
}

function AuditLogTable({
  logs,
  projectId,
}: {
  logs: ApprovalLog[];
  projectId: string;
}) {
  const { t } = useTranslation();

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-sm text-start">
        <thead className="bg-muted/50">
          <tr>
            <th className="px-3 py-2 text-start">{t("pages.procurement.approval.auditColNumber")}</th>
            <th className="px-3 py-2 text-start">{t("pages.procurement.approval.auditColScope")}</th>
            <th className="px-3 py-2 text-start">{t("pages.procurement.approval.auditColFrom")}</th>
            <th className="px-3 py-2 text-start">{t("pages.procurement.approval.auditColTo")}</th>
            <th className="px-3 py-2 text-start">{t("pages.procurement.approval.auditColAction")}</th>
            <th className="px-3 py-2 text-start">{t("pages.procurement.approval.auditColUser")}</th>
            <th className="px-3 py-2 text-start">{t("pages.procurement.approval.auditColTime")}</th>
            <th className="px-3 py-2 text-start">{t("pages.procurement.approval.auditColDelay")}</th>
            <th className="px-3 py-2 text-start">{t("pages.procurement.approval.auditColComments")}</th>
          </tr>
        </thead>
        <tbody>
          {logs.map((log) => (
            <tr key={log.id} className="border-t border-border">
              <td className="px-3 py-2 font-medium">
                {log.requisition_number ? (
                  <Link
                    to={`/${PATHS.PROJECT}/${projectId}/procurement/req/${log.requisition}`}
                    className="text-primary hover:underline"
                  >
                    {log.requisition_number}
                  </Link>
                ) : (
                  "—"
                )}
              </td>
              <td className="px-3 py-2">{scopeLabel(log.requisition_scope, t)}</td>
              <td className="px-3 py-2">{log.step_from_display || "—"}</td>
              <td className="px-3 py-2">{log.step_to_display || "—"}</td>
              <td className="px-3 py-2">{log.action_display}</td>
              <td className="px-3 py-2">{log.performed_by_name}</td>
              <td className="px-3 py-2 whitespace-nowrap">{formatDisplayDateTime(log.performed_at)}</td>
              <td className="px-3 py-2">
                {log.delay_hours == null ? "—" : t("pages.procurement.approval.auditDelayHours", { hours: log.delay_hours })}
              </td>
              <td className="px-3 py-2 max-w-xs truncate" title={log.comments}>
                {log.comments || "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReportsDashboardContent() {
  const { t } = useTranslation();
  const { projectId, project } = useProject();
  const [activeTab, setActiveTab] = useState("liquidity");
  const [requisitionFilter, setRequisitionFilter] = useState("");
  const { startTour } = useProductTour({
    tourId: "procurement-reports",
    steps: [
      {
        element: "[data-tour='reports-liquidity-tab']",
        popover: {
          title: t("tour.procurementReports.step1Title"),
          description: t("tour.procurementReports.step1Desc"),
        },
        onHighlight: () => setActiveTab("liquidity"),
      },
      {
        element: "[data-tour='reports-on-hold']",
        popover: {
          title: t("tour.procurementReports.step5Title"),
          description: t("tour.procurementReports.step5Desc"),
        },
        onHighlight: () => setActiveTab("liquidity"),
      },
      {
        element: "[data-tour='reports-metrics']",
        popover: {
          title: t("tour.procurementReports.step2Title"),
          description: t("tour.procurementReports.step2Desc"),
        },
      },
      {
        element: "[data-tour='reports-deviation-tab']",
        popover: {
          title: t("tour.procurementReports.step3Title"),
          description: t("tour.procurementReports.step3Desc"),
        },
        onHighlight: () => setActiveTab("deviation"),
      },
      {
        element: "[data-tour='reports-audit-tab']",
        popover: {
          title: t("tour.procurementReports.step4Title"),
          description: t("tour.procurementReports.step4Desc"),
        },
        onHighlight: () => setActiveTab("audit"),
      },
    ],
  });

  const { data: liquidity, isLoading: loadL } = useQuery({
    queryKey: ["reportLiquidity", projectId],
    queryFn: () => fetchLiquidityReport(projectId),
    enabled: activeTab === "liquidity",
  });

  const { data: deviation, isLoading: loadD } = useQuery({
    queryKey: ["reportDeviation", projectId],
    queryFn: () => fetchMaterialDeviationReport(projectId),
    enabled: activeTab === "deviation",
  });

  const { data: requisitions = [] } = useQuery({
    queryKey: ["procurement", projectId, "audit-filter"],
    queryFn: () => fetchRequisitions(projectId),
    enabled: activeTab === "audit",
  });

  const { data: audit, isLoading: loadA } = useQuery({
    queryKey: ["reportAudit", projectId, requisitionFilter],
    queryFn: () =>
      fetchAuditTrailReport(projectId, requisitionFilter ? { requisition_id: requisitionFilter } : undefined),
    enabled: activeTab === "audit",
  });

  const { data: delayed, isLoading: loadDelayed } = useQuery({
    queryKey: ["reportDelayed", projectId],
    queryFn: () => fetchDelayedPurchasesReport(projectId),
    enabled: activeTab === "delayed",
  });

  const { data: suppliersRep, isLoading: loadSuppliers } = useQuery({
    queryKey: ["reportSuppliers", projectId],
    queryFn: () => fetchSupplierPerformanceReport(projectId),
    enabled: activeTab === "suppliers",
  });

  const { data: obligations, isLoading: loadObligations } = useQuery({
    queryKey: ["reportObligations", projectId],
    queryFn: () => fetchPaymentObligationsReport(projectId),
    enabled: activeTab === "obligations",
  });

  const { data: upcoming, isLoading: loadUpcoming } = useQuery({
    queryKey: ["reportUpcoming", projectId],
    queryFn: () => fetchUpcomingNeedsReport(projectId, 30),
    enabled: activeTab === "upcoming",
  });

  const { data: scheduleImpact, isLoading: loadSchedule } = useQuery({
    queryKey: ["reportScheduleImpact", projectId],
    queryFn: () => fetchScheduleImpactReport(projectId),
    enabled: activeTab === "schedule",
  });

  const sortedLogs = useMemo(() => {
    const logs = audit?.logs ?? [];
    return [...logs].sort(
      (a, b) => new Date(b.performed_at).getTime() - new Date(a.performed_at).getTime(),
    );
  }, [audit?.logs]);

  if (!project) return null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <PageHeader title={t("pages.procurement.approval.reportsTitle")} subtitle={project.project_name} />
        <ProductTourButton onClick={startTour} />
      </div>

      <div className="flex overflow-x-auto border-b border-border" data-tour="reports-tabs">
        {[
          { id: "liquidity", label: t("pages.procurement.approval.tabLiquidity") },
          { id: "deviation", label: t("pages.procurement.approval.tabDeviation") },
          { id: "audit", label: t("pages.procurement.approval.tabAudit") },
          { id: "delayed", label: "خریدهای تأخیردار" },
          { id: "suppliers", label: "تأمین‌کنندگان" },
          { id: "obligations", label: "تعهدات پرداخت" },
          { id: "upcoming", label: "نیازهای آتی مصالح" },
          { id: "schedule", label: "تأثیر بر زمان‌بندی" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-tour={`reports-${tab.id}-tab`}
            onClick={() => setActiveTab(tab.id)}
            className={`border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="pt-4" data-tour="reports-metrics">
        {activeTab === "liquidity" && (
          <div className="space-y-4">
            {loadL ? (
              <LoadingSkeleton rows={5} />
            ) : (
              <>
                <p className="text-sm font-medium" data-tour="reports-on-hold">
                  {t("pages.procurement.approval.onHoldCount", { count: liquidity?.on_hold_count ?? 0 })}
                </p>
                {(liquidity?.items?.length ?? 0) > 0 ? (
                  <div className="overflow-x-auto rounded-lg border border-warning-200">
                    <table className="w-full text-sm text-start">
                      <thead className="bg-warning-50">
                        <tr>
                          <th className="px-3 py-2 text-start">{t("pages.procurement.workshop.colNumber")}</th>
                          <th className="px-3 py-2 text-start">{t("pages.procurement.workshop.colBlock")}</th>
                          <th className="px-3 py-2 text-start">{t("pages.procurement.workshop.material")}</th>
                          <th className="px-3 py-2 text-start">{t("pages.procurement.workshop.quantity")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {liquidity?.items?.map((item, idx) => (
                          <tr key={`${item.requisition_number}-${idx}`} className="border-t border-border">
                            <td className="px-3 py-2">{item.requisition_number}</td>
                            <td className="px-3 py-2">{item.block_code}</td>
                            <td className="px-3 py-2">
                              {item.material_code} — {item.material_name}
                            </td>
                            <td className="px-3 py-2">{item.requested_qty}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {liquidity?.liquidity_status?.map((b) => (
                  <div key={b.block_code} className="rounded-lg border border-border bg-card p-4">
                    <h4 className="mb-2 font-semibold">
                      {b.block_name} ({b.block_code})
                    </h4>
                    <div className="space-y-1 text-sm">
                      <p className="flex justify-between">
                        <span>{t("pages.procurement.approval.liquidityBudget")}</span>
                        <span>{b.budget}</span>
                      </p>
                      <p className="flex justify-between">
                        <span>{t("pages.procurement.approval.liquidityRequested")}</span>
                        <span>{b.total_requested_value}</span>
                      </p>
                      <p className="flex justify-between font-medium">
                        <span>{t("pages.procurement.approval.liquidityRemaining")}</span>
                        <span className={b.remaining_liquidity < 0 ? "text-danger-600" : "text-success-600"}>
                          {b.remaining_liquidity}
                        </span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              </>
            )}
          </div>
        )}

        {activeTab === "deviation" && (
          <div className="space-y-4">
            {loadD ? (
              <LoadingSkeleton rows={5} />
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-sm text-start">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="px-3 py-2 text-start">{t("pages.procurement.approval.deviationColBlock")}</th>
                      <th className="px-3 py-2 text-start">{t("pages.procurement.approval.deviationColMaterial")}</th>
                      <th className="px-3 py-2 text-start">{t("pages.procurement.approval.deviationColEstimated")}</th>
                      <th className="px-3 py-2 text-start">{t("pages.procurement.approval.deviationColRequested")}</th>
                      <th className="px-3 py-2 text-start">{t("pages.procurement.approval.deviationColPurchased")}</th>
                      <th className="px-3 py-2 text-start">{t("pages.procurement.approval.deviationColConsumed")}</th>
                      <th className="px-3 py-2 text-start">{t("pages.procurement.approval.deviationColDelta")}</th>
                      <th className="px-3 py-2 text-start">{t("pages.procurement.approval.deviationColStatus")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deviation?.deviation_data?.map((d, idx) => (
                      <tr key={idx} className="border-t border-border">
                        <td className="px-3 py-2">{d.block_code}</td>
                        <td className="px-3 py-2">{d.material_name}</td>
                        <td className="px-3 py-2">{d.estimated_qty ?? "-"}</td>
                        <td className="px-3 py-2">{d.requested_qty}</td>
                        <td className="px-3 py-2">{d.total_purchased ?? "—"}</td>
                        <td className="px-3 py-2">{d.total_issued ?? "—"}</td>
                        <td className="px-3 py-2" dir="ltr">
                          {d.deviation_qty}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded px-2 py-1 text-xs ${
                              d.deviation_percent > 0 ? "bg-danger-100 text-danger-800" : "bg-success-100 text-success-800"
                            }`}
                          >
                            {d.deviation_percent > 0 ? "+" : ""}
                            {d.deviation_percent.toFixed(1)}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === "audit" && (
          <div className="space-y-4">
            {loadA ? (
              <LoadingSkeleton rows={5} />
            ) : (
              <div className="space-y-4">
                <div
                  className="grid grid-cols-2 gap-4 text-center md:grid-cols-4"
                  data-tour="reports-audit-summary"
                >
                  <div className="rounded-lg border border-border bg-card p-4">
                    <p className="text-sm text-muted-foreground">{t("pages.procurement.approval.auditTotal")}</p>
                    <p className="text-2xl font-bold">{audit?.summary?.total_actions ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-border bg-card p-4">
                    <p className="text-sm text-muted-foreground">{t("pages.procurement.approval.auditApproved")}</p>
                    <p className="text-2xl font-bold text-success-600">{audit?.summary?.approved_actions ?? 0}</p>
                  </div>
                  <div className="rounded-lg border border-border bg-card p-4">
                    <p className="text-sm text-muted-foreground">{t("pages.procurement.approval.auditRejected")}</p>
                    <p className="text-2xl font-bold text-danger-600">{audit?.summary?.rejected_actions ?? 0}</p>
                  </div>
                </div>

                <label
                  className="flex max-w-xs flex-col gap-1 text-sm"
                  data-tour="reports-audit-filter"
                >
                  <span>{t("pages.procurement.approval.auditFilterRequisition")}</span>
                  <select
                    className="rounded-md border px-3 py-2"
                    value={requisitionFilter}
                    onChange={(e) => setRequisitionFilter(e.target.value)}
                  >
                    <option value="">{t("pages.procurement.approval.auditFilterAll")}</option>
                    {requisitions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.requisition_number}
                      </option>
                    ))}
                  </select>
                </label>

                {sortedLogs.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    {t("pages.procurement.approval.auditEmpty")}
                  </p>
                ) : (
                  <AuditLogTable logs={sortedLogs} projectId={projectId} />
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === "delayed" && (
          <div className="space-y-4">
            {loadDelayed ? (
              <LoadingSkeleton rows={5} />
            ) : (delayed?.items?.length ?? 0) === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">خرید تأخیرداری ثبت نشده است.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-sm text-start">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="px-3 py-2 text-start">شماره PO</th>
                      <th className="px-3 py-2 text-start">تأمین‌کننده</th>
                      <th className="px-3 py-2 text-start">تحویل برنامه‌ای</th>
                      <th className="px-3 py-2 text-start">تحویل واقعی</th>
                      <th className="px-3 py-2 text-start">روز تأخیر</th>
                      <th className="px-3 py-2 text-start">علت تأخیر</th>
                    </tr>
                  </thead>
                  <tbody>
                    {delayed.items.map((row: any) => (
                      <tr key={row.po_id} className="border-t border-border">
                        <td className="px-3 py-2 font-medium">{row.po_number}</td>
                        <td className="px-3 py-2">{row.supplier_name}</td>
                        <td className="px-3 py-2">{row.expected_delivery_date}</td>
                        <td className="px-3 py-2">{row.actual_delivery_date || "تحویل‌نشده"}</td>
                        <td className="px-3 py-2 font-semibold text-danger-600 dark:text-danger-400">{row.delay_days}</td>
                        <td className="px-3 py-2">{row.delay_reason || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === "suppliers" && (
          <div className="space-y-4">
            {loadSuppliers ? (
              <LoadingSkeleton rows={5} />
            ) : (suppliersRep?.suppliers?.length ?? 0) === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">داده‌ای برای تأمین‌کنندگان موجود نیست.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-sm text-start">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="px-3 py-2 text-start">تأمین‌کننده</th>
                      <th className="px-3 py-2 text-start">تعداد استعلام</th>
                      <th className="px-3 py-2 text-start">تعداد PO</th>
                      <th className="px-3 py-2 text-start">جمع مبلغ PO</th>
                      <th className="px-3 py-2 text-start">تحویل به‌موقع</th>
                      <th className="px-3 py-2 text-start">میانگین تأخیر (روز)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {suppliersRep.suppliers.map((s: any) => (
                      <tr key={s.supplier_id} className="border-t border-border">
                        <td className="px-3 py-2 font-medium">{s.supplier_name}</td>
                        <td className="px-3 py-2">{s.quote_count}</td>
                        <td className="px-3 py-2">{s.po_count}</td>
                        <td className="px-3 py-2">{Number(s.total_po_amount).toLocaleString()}</td>
                        <td className="px-3 py-2">{s.on_time_delivery_rate == null ? "—" : `${s.on_time_delivery_rate}%`}</td>
                        <td className="px-3 py-2">{s.avg_delay_days}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === "obligations" && (
          <div className="space-y-4">
            {loadObligations ? (
              <LoadingSkeleton rows={5} />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                  <div className="rounded-lg border border-border bg-card p-4">
                    <p className="text-xs text-muted-foreground">مجموع سفارش‌ها</p>
                    <p className="text-lg font-bold">{Number(obligations?.total_po_amount ?? 0).toLocaleString()}</p>
                  </div>
                  <div className="rounded-lg border border-border bg-card p-4">
                    <p className="text-xs text-muted-foreground">متعهدشده (Commitment)</p>
                    <p className="text-lg font-bold">{Number(obligations?.total_committed_amount ?? 0).toLocaleString()}</p>
                  </div>
                  <div className="velora-kpi-card p-4">
                    <p className="text-xs text-muted-foreground">پرداخت‌شده</p>
                    <p className="text-lg font-bold tabular-nums text-success-600 dark:text-success-400">{Number(obligations?.total_paid_amount ?? 0).toLocaleString()}</p>
                  </div>
                  <div className="velora-kpi-card p-4">
                    <p className="text-xs text-muted-foreground">مانده تعهد پرداخت</p>
                    <p className="text-lg font-bold tabular-nums text-warning-600 dark:text-warning-400">{Number(obligations?.total_remaining_balance ?? 0).toLocaleString()}</p>
                  </div>
                </div>
                {(obligations?.items?.length ?? 0) > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-sm text-start">
                      <thead className="bg-muted/50">
                        <tr>
                          <th className="px-3 py-2 text-start">شماره PO</th>
                          <th className="px-3 py-2 text-start">تأمین‌کننده</th>
                          <th className="px-3 py-2 text-start">تعهد</th>
                          <th className="px-3 py-2 text-start">مبلغ کل</th>
                          <th className="px-3 py-2 text-start">پرداخت‌شده</th>
                          <th className="px-3 py-2 text-start">مانده</th>
                        </tr>
                      </thead>
                      <tbody>
                        {obligations.items.map((r: any) => (
                          <tr key={r.po_id} className="border-t border-border">
                            <td className="px-3 py-2 font-medium">{r.po_number}</td>
                            <td className="px-3 py-2">{r.supplier_name}</td>
                            <td className="px-3 py-2">{r.commitment_number || "—"}</td>
                            <td className="px-3 py-2">{Number(r.total_amount).toLocaleString()}</td>
                            <td className="px-3 py-2">{Number(r.paid_amount).toLocaleString()}</td>
                            <td className="px-3 py-2 font-semibold">{Number(r.remaining_balance).toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {activeTab === "upcoming" && (
          <div className="space-y-4">
            {loadUpcoming ? (
              <LoadingSkeleton rows={5} />
            ) : (upcoming?.items?.length ?? 0) === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">نیاز آتی مصالح در ۳۰ روز آینده ثبت نشده است.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-sm text-start">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="px-3 py-2 text-start">درخواست</th>
                      <th className="px-3 py-2 text-start">بلوک</th>
                      <th className="px-3 py-2 text-start">کالا</th>
                      <th className="px-3 py-2 text-start">فعالیت</th>
                      <th className="px-3 py-2 text-start">باقیمانده</th>
                      <th className="px-3 py-2 text-start">تاریخ نیاز</th>
                    </tr>
                  </thead>
                  <tbody>
                    {upcoming.items.map((r: any, idx: number) => (
                      <tr key={`${r.requisition_id}-${idx}`} className="border-t border-border">
                        <td className="px-3 py-2 font-medium">{r.requisition_number}</td>
                        <td className="px-3 py-2">{r.block_code}</td>
                        <td className="px-3 py-2">{r.material_name}</td>
                        <td className="px-3 py-2">{r.activity_code || "—"}</td>
                        <td className="px-3 py-2">{r.remaining_qty}</td>
                        <td className="px-3 py-2">{r.needed_date || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === "schedule" && (
          <div className="space-y-4">
            {loadSchedule ? (
              <LoadingSkeleton rows={5} />
            ) : (scheduleImpact?.items?.length ?? 0) === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">قلم خرید متصل به فعالیت زمان‌بندی‌شده وجود ندارد.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-sm text-start">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="px-3 py-2 text-start">سند</th>
                      <th className="px-3 py-2 text-start">کالا</th>
                      <th className="px-3 py-2 text-start">فعالیت</th>
                      <th className="px-3 py-2 text-start">تاریخ نیاز فعالیت</th>
                      <th className="px-3 py-2 text-start">تحویل برنامه‌ای/واقعی</th>
                      <th className="px-3 py-2 text-start">لغزش (روز)</th>
                      <th className="px-3 py-2 text-start">ریسک</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scheduleImpact.items.map((r: any, idx: number) => (
                      <tr key={idx} className="border-t border-border">
                        <td className="px-3 py-2 font-medium">{r.po_number}</td>
                        <td className="px-3 py-2">{r.material_name}</td>
                        <td className="px-3 py-2">{r.activity_code} — {r.activity_name}</td>
                        <td className="px-3 py-2">{r.activity_needed_date}</td>
                        <td className="px-3 py-2">{r.expected_or_actual_delivery || "—"}</td>
                        <td className={`px-3 py-2 font-semibold tabular-nums ${r.schedule_slip_days > 0 ? "text-danger-600 dark:text-danger-400" : "text-success-600 dark:text-success-400"}`}>
                          {r.schedule_slip_days}
                        </td>
                        <td className="px-3 py-2">
                          {r.critical_impact ? "بحرانی" : r.at_risk ? "در معرض تأخیر" : "ایمن"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ProcurementReportsPage() {
  const { projectId } = useParams();
  const { t } = useTranslation();

  return (
    <ProjectProvider projectId={projectId!}>
      <main className="page-main page-shell mx-auto px-4 py-8">
        <Breadcrumb
          items={[
            { label: t("project.title"), href: `/${PATHS.PROJECT}` },
            { label: t("pages.procurement.title"), href: `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_PROCUREMENT}` },
            { label: t("pages.procurement.approval.reportsBreadcrumb") },
          ]}
        />
        <ReportsDashboardContent />
      </main>
    </ProjectProvider>
  );
}
