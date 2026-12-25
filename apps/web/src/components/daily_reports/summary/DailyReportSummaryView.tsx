import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import {
  useDailyReportMaterialsReconciliation,
  useRefreshMaterialsReconciliation,
} from "@/app/hooks/queries";
import type {
  DailyReportContractHeader,
  DailyReportDetail,
  DerivedSourceItem,
  MaterialReconciliationItem,
  MaterialReconciliationStatus,
  MaterialRow,
} from "@/app/lib/api/daily-reports";
import { formatDisplayDate } from "@/app/lib/jalali-utils";
import { PATHS } from "@/app/routeVars";
import { findDepartmentBySlug } from "@/config/business-departments.config";
import { IncompletenessBanner } from "./IncompletenessBanner";
import { AttachmentCountLink } from "./AttachmentCountLink";
import { ConcreteQcDetails } from "../ConcreteTab";
import { UnsetQuantityBadge } from "../UnsetQuantityBadge";

function Section({
  title,
  children,
  testId,
}: {
  title: string;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <section
      className='mb-4 overflow-x-clip rounded-2xl border border-border/80 bg-card shadow-sm sm:mb-5'
      data-testid={testId}
      id={testId}
    >
      <div className='rounded-t-2xl border-b border-border/60 bg-muted/25 px-3.5 py-2.5 sm:px-5 sm:py-3'>
        <h2 className='text-sm font-bold tracking-tight text-foreground sm:text-base'>{title}</h2>
      </div>
      <div className='p-3.5 sm:p-5'>{children}</div>
    </section>
  );
}

function ProvenanceCell({
  provenance,
  projectId,
  reportDate,
}: {
  provenance?: DerivedSourceItem[];
  projectId?: string;
  reportDate?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  if (!provenance || provenance.length === 0) {
    return <span className='text-xs text-muted-foreground'>—</span>;
  }

  const count = provenance.length;

  return (
    <div className='relative inline-block text-xs'>
      <button
        type='button'
        onClick={() => setOpen((prev) => !prev)}
        className='inline-flex items-center gap-1 rounded border border-border bg-muted/60 px-2 py-0.5 font-medium hover:bg-muted focus:outline-none focus:ring-1 focus:ring-ring'
        aria-expanded={open}
        aria-label={t("dailyReports.summary.viewSources", "منابع ({{count}})", {
          count,
        })}
      >
        <span>
          {t("dailyReports.summary.viewSources", "منابع ({{count}})", {
            count,
          })}
        </span>
      </button>

      {open && (
        <div className='absolute start-0 z-20 mt-1 min-w-[200px] max-w-[280px] rounded-md border border-border bg-popover p-2 shadow-md text-popover-foreground'>
          <div className='mb-1 text-[11px] font-semibold text-muted-foreground'>
            {t("dailyReports.summary.sourceListTitle", "واحدهای مبدأ:")}
          </div>
          <ul className='space-y-1.5'>
            {provenance.map((src, idx) => {
              const dept = findDepartmentBySlug(src.unit);
              const deptLabel = dept ? t(dept.labelI18nKey, src.unit) : src.unit;
              const targetUrl =
                src.can_view_source && dept && projectId && reportDate && src.report_id
                  ? `/${PATHS.BUSINESS}/${projectId}/${src.unit}?${new URLSearchParams({
                      date: reportDate,
                      reportVersion: src.report_id,
                    })}`
                  : null;

              return (
                <li
                  key={idx}
                  className='flex items-center justify-between gap-2 border-b border-border/40 pb-1 text-xs last:border-0 last:pb-0'
                >
                  {targetUrl ? (
                    <Link
                      to={targetUrl}
                      className='font-medium text-primary underline hover:text-primary/80'
                      title={t(
                        "dailyReports.summary.goToSource",
                        "مشاهده گزارش واحد",
                      )}
                    >
                      {deptLabel}{" "}
                      <span className='text-[10px] opacity-75'>
                        (v{src.report_version})
                      </span>
                    </Link>
                  ) : (
                    <span className='text-muted-foreground'>
                      {deptLabel}{" "}
                      <span className='text-[10px] opacity-75'>
                        (v{src.report_version})
                      </span>
                    </span>
                  )}
                  {src.contribution_value != null && (
                    <span className='font-mono text-[11px] text-muted-foreground'>
                      {src.contribution_value}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function SimpleTable({
  headers,
  rows,
  emptyLabel = "—",
}: {
  headers: string[];
  rows: React.ReactNode[][];
  emptyLabel?: string;
}) {
  if (rows.length === 0) {
    return <p className='text-sm text-muted-foreground'>{emptyLabel}</p>;
  }
  return (
    <div className='mobile-card-table-shell'>
    <div className='mobile-card-table-region rounded-xl border border-border/60'>
      <table
        style={
          Object.fromEntries(
            headers.map((h, idx) => [`--col-label-${idx + 1}`, `"${h.replace(/"/g, '\\"')}"`]),
          ) as React.CSSProperties
        }
        className='w-full min-w-[480px] text-sm'
      >
        <thead>
          <tr className='border-b border-border/70 bg-muted/35 text-xs text-muted-foreground'>
            {headers.map((h) => (
              <th key={h} className='px-3.5 py-2.5 text-start font-semibold'>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className='divide-y divide-border/50'>
          {rows.map((row, i) => (
            <tr key={i} className='transition-colors hover:bg-muted/25'>
              {row.map((cell, j) => (
                <td key={j} className='px-3.5 py-2.5 tabular-nums'>
                  {cell ?? "—"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </div>
  );
}

export function DailyReportSummaryView({
  report,
  workedShifts = [],
  projectId,
  projectName,
  contractNumber,
  employer,
  canEdit = false,
}: {
  report: DailyReportDetail;
  workedShifts?: DailyReportContractHeader["worked_shifts"];
  projectId?: string;
  projectName?: string;
  contractNumber?: string;
  employer?: string;
  canEdit?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const params = useParams();
  const resolvedProjectId =
    projectId ?? params.projectId ?? params.businessId ?? params.id;

  const indirect = report.labor.filter((r) => r.labor_category === "indirect");
  const direct = report.labor.filter((r) => r.labor_category === "direct");
  const recordedShifts = workedShifts.flatMap(({ shift_id, actual_duration_hours }) =>
    actual_duration_hours === null ? [] : [{
      shiftId: shift_id,
      duration: Number(actual_duration_hours),
    }],
  );
  const hasCompleteHours = workedShifts.length > 0 && workedShifts.length === recordedShifts.length;
  const actualHoursLabel = t("dailyReports.summary.actualPersonHours");
  const personHoursForShift = (
    rows: DailyReportDetail["labor"],
    { shiftId, duration }: (typeof recordedShifts)[number],
  ) => duration * rows.reduce((count, row) => count + row[`shift_${shiftId}_count`], 0);
  const hasUnassignedAttendance = (rows: DailyReportDetail["labor"]) =>
    rows.some((row) =>
      row.total_count > row.shift_1_count + row.shift_2_count + row.shift_3_count,
    );
  const formatActualHours = (rows: DailyReportDetail["labor"]) => {
    const workedShiftIds = new Set(recordedShifts.map((shift) => shift.shiftId));
    const hasMissingShift = rows.some((row) =>
      ([1, 2, 3] as const).some((id) => row[`shift_${id}_count`] > 0 && !workedShiftIds.has(id)),
    );
    if (!hasCompleteHours || hasUnassignedAttendance(rows) || hasMissingShift) {
      return t("dailyReports.referenceHeader.unknown");
    }
    const overtime = rows.reduce((hours, row) => hours + Number(row.overtime_hours ?? 0), 0);
    return recordedShifts.reduce(
      (hours, shift) => hours + personHoursForShift(rows, shift),
      overtime,
    ).toFixed(2);
  };
  const machineryRows = report.machinery?.rows ?? report.machinery_rows ?? [];
  const [showMaterialDetails, setShowMaterialDetails] = useState(false);
  const reconciliationQuery = useDailyReportMaterialsReconciliation(
    resolvedProjectId,
    report.report_id,
  );
  const refreshReconciliation = useRefreshMaterialsReconciliation(
    resolvedProjectId,
    report.report_id,
  );
  const isEditableReport = Boolean(
    report.is_current &&
      (report.status === "draft" || report.status === "rejected"),
  );
  const canRefreshReconciliation = Boolean(canEdit && isEditableReport);
  const reconciliationByEntryId = useMemo(() => {
    const map = new Map<string, MaterialReconciliationItem>();
    for (const item of reconciliationQuery.data?.items ?? []) {
      map.set(item.material_entry_id, item);
    }
    return map;
  }, [reconciliationQuery.data?.items]);
  const isEffectiveVerifiedReceipt = (r: MaterialRow) => {
    if (r.transaction_type !== "receipt") return false;
    if (!isEditableReport || !reconciliationQuery.data) {
      return r.receipt_resolved === true;
    }
    const live = reconciliationByEntryId.get(r.id);
    if (!live) return r.receipt_resolved === true;
    return live.receipt_resolved !== undefined
      ? live.receipt_resolved === true
      : live.status === "match";
  };
  const mainMaterials =
    !isEditableReport || !reconciliationQuery.data
      ? (report.materials_summary?.main_table ??
        report.materials.filter(
          (r) => r.transaction_type === "receipt" && r.receipt_resolved === true,
        ))
      : report.materials.filter(isEffectiveVerifiedReceipt);
  const detailMaterials =
    !isEditableReport || !reconciliationQuery.data
      ? (report.materials_summary?.details ??
        report.materials.filter(
          (r) =>
            !(r.transaction_type === "receipt" && r.receipt_resolved === true),
        ))
      : report.materials.filter((r) => !isEffectiveVerifiedReceipt(r));
  const groupedMaterials = (
    (isEditableReport ? reconciliationQuery.data?.grouped_summary : undefined)
      ?? report.materials_summary?.grouped_summary ?? []
  );
  const generalActivities = report.general_activities ?? [];
  const issues = report.issues ?? report.incidents.filter((row) => row.incident_type === "issue" || row.incident_type === "barrier");
  const visits = report.visits ?? [];
  const hseIncidents = report.hse_incidents ?? report.incidents.filter((row) => row.incident_type === "safety");

  function renderReconciliationPill(row: MaterialRow) {
    const live = reconciliationByEntryId.get(row.id);
    const useLive = isEditableReport && live != null;
    const status = useLive ? live.status : row.reconciliation_status;
    const reason = useLive ? live.discrepancy_reason : row.reconciliation_reason;
    const reportedQty = row.quantity ?? live?.recorded_qty ?? null;
    const documentQty = useLive ? live.document_qty : row.reconciliation_document_quantity;
    const reportedUnit = row.unit || live?.reported_unit || "";
    const documentUnit = useLive ? live.document_unit : row.reconciliation_document_unit;
    const globalBalance =
      live?.cross_check?.global_balance ?? live?.available_balance ?? null;

    const statusLabelFor = (s: string | null | undefined) =>
      s === "match"
        ? t("dailyReports.summary.reconciliationMatch", "مطابق با سند انبار")
        : s === "mismatch"
          ? t("dailyReports.summary.reconciliationMismatch", "مغایر با سند انبار")
          : t("dailyReports.summary.reconciliationInsufficientData", "اطلاعات ناکافی");

    const normalized: MaterialReconciliationStatus =
      status === "match" ||
      status === "mismatch" ||
      status === "insufficient_data"
        ? status
        : "insufficient_data";

    const label = statusLabelFor(normalized);

    const badgeClass =
      normalized === "match"
        ? "border-success-500/30 bg-success-500/10 text-success-700 dark:text-success-300"
        : normalized === "mismatch"
          ? "border-destructive/40 bg-destructive/10 text-destructive"
          : "border-warning-500/30 bg-warning-500/10 text-warning-700 dark:text-warning-300";

    const subtext =
      normalized === "mismatch" && documentQty != null
        ? t("dailyReports.summary.reconciliationMismatchComparison", {
            reported:
              reportedQty ?? t("dailyReports.summary.unsetQuantity", "ثبت‌نشده"),
            document: documentQty,
          })
        : normalized === "insufficient_data" && reason === "incompatible_unit"
          ? t("dailyReports.summary.reconciliationIncompatibleUnit", {
              reportedUnit: reportedUnit || "—",
              documentUnit: documentUnit || "—",
            })
          : normalized === "insufficient_data" && reason
            ? t(`dailyReports.summary.discrepancyReasons.${reason}`, reason)
            : null;

    const showLiveDrift = Boolean(!isEditableReport && live?.drift_detected);

    return (
      <div key={`reconcile-${row.id}`} className='space-y-1'>
        <span
          data-testid={`summary-material-reconciliation-${row.id}`}
          data-reconciliation-status={normalized}
          aria-label={subtext ? `${label}: ${subtext}` : label}
          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${badgeClass}`}
        >
          {label}
        </span>
        {subtext ? (
          <div
            className='text-[11px] text-muted-foreground'
            data-testid={`summary-material-reconciliation-reason-${row.id}`}
          >
            {subtext}
          </div>
        ) : null}
        {showLiveDrift && live ? (
          <div
            data-testid={`summary-material-live-drift-${row.id}`}
            role='status'
            className='rounded border border-warning-500/40 bg-warning-500/10 px-1.5 py-0.5 text-[11px] font-medium text-warning-800 dark:text-warning-300'
          >
            {t("dailyReports.summary.liveDriftNotice", {
              status: statusLabelFor(live.status),
            })}
            {live.document_qty != null
              ? ` (${live.document_qty}${live.document_unit ? ` ${live.document_unit}` : ""})`
              : ""}
          </div>
        ) : null}
        {globalBalance != null ? (
          <div
            className='text-[11px] text-muted-foreground'
            data-testid={`summary-material-advisory-balance-${row.id}`}
          >
            {t("dailyReports.summary.advisoryGlobalStock", {
              balance: globalBalance,
            })}
          </div>
        ) : null}
      </div>
    );
  }

  const shiftLabel =
    report.shift === "full"
      ? t("dailyReports.summary.shiftFull", "کامل (روز)")
      : report.shift;

  return (
    <div data-testid='daily-report-summary-view'>
      <IncompletenessBanner
        aggregation={report.aggregation}
        projectId={resolvedProjectId}
        reportDate={report.report_date}
        reportStatus={report.status}
      />

      {report.status !== "approved" &&
      (report.measurement_approval_blockers?.length ?? 0) > 0 ? (
        <div
          data-testid="daily-report-measurement-blockers-banner"
          className="mb-4 rounded-xl border border-warning-400/50 bg-warning-50/80 p-3 text-xs text-warning-950 dark:border-warning-500/35 dark:bg-warning-950/30 dark:text-warning-100 space-y-1.5"
        >
          <div className="font-semibold">
            {t(
              "dailyReports.summary.measurementBlockersTitle",
              "ردیف‌های در انتظار پیش از تأیید نهایی گزارش روزانه:",
            )}
          </div>
          <ul className="space-y-1">
            {report.measurement_approval_blockers!.map((b, idx) => (
              <li key={`${b.row_id}-${b.code}-${idx}`} className="flex flex-col gap-0.5">
                <span className="font-medium">
                  {b.activity_name ? `${b.activity_name}: ` : ""}
                  {b.message}
                </span>
                {b.next_action ? (
                  <span className="opacity-85">اقدام بعدی: {b.next_action}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <Section
        title={t("dailyReports.summary.header", "سربرگ گزارش روزانه")}
        testId='summary-section-header'
      >
        <dl className='grid gap-2 text-sm sm:grid-cols-2'>
          <div>
            <dt className='text-muted-foreground'>عنوان</dt>
            <dd>{t("dailyReports.summary.title", "گزارش روزانه")}</dd>
          </div>
          <div>
            <dt className='text-muted-foreground'>تاریخ</dt>
            <dd>
              {formatDisplayDate(report.report_date)} — {report.day_of_week}
            </dd>
          </div>
          <div>
            <dt className='text-muted-foreground'>پروژه</dt>
            <dd>{projectName ?? "—"}</dd>
          </div>
          <div>
            <dt className='text-muted-foreground'>
              {t("dailyReports.summary.contractNumber", "شماره قرارداد")}
            </dt>
            <dd>{contractNumber || "—"}</dd>
          </div>
          <div>
            <dt className='text-muted-foreground'>
              {t("dailyReports.summary.employer", "کارفرما")}
            </dt>
            <dd>{employer || "—"}</dd>
          </div>
          <div>
            <dt className='text-muted-foreground'>وضعیت کارگاه</dt>
            <dd>
              {report.site_status_label}
              {report.site_status === "inactive" && report.inactivity_reason_label
                ? ` (${report.inactivity_reason_label})`
                : ""}
              {report.aggregation?.site_status_source === "override"
                ? ` (${t("dailyReports.summary.override", "لغو خودکار")})`
                : ""}
            </dd>
          </div>
          <div>
            <dt className='text-muted-foreground'>شرایط جوی</dt>
            <dd className='flex items-center gap-1.5 flex-wrap'>
              <span>{report.weather_condition_label ?? "—"}</span>
              {report.aggregation?.weather_source === "overridden_by_manager" ||
              report.aggregation?.weather_source === "override" ||
              report.weather_override ? (
                <span
                  data-testid='weather-manager-override-badge'
                  className='inline-flex items-center rounded-full bg-warning-100 px-2 py-0.5 text-xs font-medium text-warning-800 dark:bg-warning-900/50 dark:text-warning-200'
                >
                  {t("dailyReports.summary.managerOverrideBadge", "بازنویسی توسط مدیر")}
                </span>
              ) : null}
            </dd>
          </div>
          <div>
            <dt className='text-muted-foreground'>دما</dt>
            <dd>
              {report.temp_max != null || report.temp_min != null
                ? `${report.temp_max ?? "—"} / ${report.temp_min ?? "—"} °C`
                : "—"}
            </dd>
          </div>
          {report.weather_impact_notes ? (
            <div className='sm:col-span-2'>
              <dt className='text-muted-foreground'>تأثیر شرایط جوی</dt>
              <dd className='whitespace-pre-wrap'>{report.weather_impact_notes}</dd>
            </div>
          ) : null}
        </dl>
      </Section>

      <Section
        title={t("dailyReports.summary.workHours", "ساعات کار / شیفت‌ها")}
        testId='summary-section-shifts'
      >
        <dl className='grid gap-2 text-sm sm:grid-cols-3'>
          <div>
            <dt className='text-muted-foreground'>شیفت</dt>
            <dd>{shiftLabel}</dd>
          </div>
          <div>
            <dt className='text-muted-foreground'>جبهه کار</dt>
            <dd>{report.work_front || "—"}</dd>
          </div>
          <div>
            <dt className='text-muted-foreground'>محل</dt>
            <dd>{report.location_notes || "—"}</dd>
          </div>
        </dl>
      </Section>

      <Section
        title={t("dailyReports.summary.indirectLabor", "نیروی انسانی غیرمستقیم (ستادی)")}
        testId='summary-indirect-labor'
      >
        <SimpleTable
          headers={[
            t("dailyReports.summary.colJobTitle", "عنوان شغلی"),
            t("dailyReports.summary.colContractor", "پیمانکار"),
            t("dailyReports.summary.colPresent", "حاضر"),
            t("dailyReports.summary.colLeave", "مرخصی"),
            t("dailyReports.summary.colOvertime", "اضافه‌کاری (ساعت)"),
            actualHoursLabel,
            t("dailyReports.summary.colDiscipline", "رشته"),
            t("dailyReports.summary.colSources", "منابع"),
          ]}
          rows={indirect.map((r) => [
            r.job_title,
            r.contractor_name || "—",
            r.present_count ?? r.shift_1_count,
            r.leave_count ?? r.absence_count ?? 0,
            r.overtime_hours ?? 0,
            r.man_hours_unknown
              ? t("dailyReports.summary.unknownPersonHours")
              : (r.man_hours ?? formatActualHours([r])),
            r.has_multiple_sources
              ? t("dailyReports.summary.multiUnit", "چند واحدی ({{count}})", {
                  count: r.source_count ?? r.provenance?.length ?? 2,
                })
              : (r.source_discipline ?? ""),
            <ProvenanceCell
              key={`prov-${r.id}`}
              provenance={r.provenance}
              projectId={resolvedProjectId}
              reportDate={report.report_date}
            />,
          ])}
        />
        {report.labor_summary?.totals?.indirect ? (
          <div
            className='mt-2 flex flex-wrap gap-4 border-t border-border/60 pt-2 text-xs text-muted-foreground'
            data-testid='summary-indirect-labor-totals'
          >
            <span className='font-medium text-foreground'>
              {t("dailyReports.summary.headcountSumLabel")}:
            </span>
            <span>
              {t("dailyReports.summary.colPresent", "حاضر")}:{" "}
              <strong className='font-mono text-foreground'>
                {report.labor_summary.totals.indirect?.present_count ?? 0}
              </strong>
            </span>
            <span>
              {t("dailyReports.summary.colLeave", "مرخصی")}:{" "}
              <strong className='font-mono text-foreground'>
                {report.labor_summary.totals.indirect?.leave_count ?? 0}
              </strong>
            </span>
            <span>
              {t("dailyReports.summary.colOvertime", "اضافه‌کاری (ساعت)")}:{" "}
              <strong className='font-mono text-foreground'>
                {report.labor_summary.totals.indirect?.overtime_hours ?? "0.00"}
              </strong>
            </span>
            <span>
              {actualHoursLabel}:{" "}
              <strong className='font-mono text-foreground'>
                {report.labor_summary.totals.indirect?.man_hours_unknown
                  ? t("dailyReports.summary.unknownPersonHours")
                  : (report.labor_summary.totals.indirect?.man_hours ??
                    formatActualHours(indirect))}
              </strong>
            </span>
          </div>
        ) : null}
      </Section>

      <Section
        title={t("dailyReports.summary.directLabor", "نیروی انسانی مستقیم")}
        testId='summary-direct-labor'
      >
        <SimpleTable
          headers={[
            t("dailyReports.summary.colJobTitle", "عنوان شغلی"),
            t("dailyReports.summary.colContractor", "پیمانکار"),
            t("dailyReports.summary.colPresent", "حاضر"),
            t("dailyReports.summary.colLeave", "مرخصی"),
            t("dailyReports.summary.colOvertime", "اضافه‌کاری (ساعت)"),
            actualHoursLabel,
            t("dailyReports.summary.colDiscipline", "رشته"),
            t("dailyReports.summary.colSources", "منابع"),
          ]}
          rows={direct.map((r) => [
            r.job_title,
            r.contractor_name || "—",
            r.present_count ?? r.shift_1_count,
            r.leave_count ?? r.absence_count ?? 0,
            r.overtime_hours ?? 0,
            r.man_hours_unknown
              ? t("dailyReports.summary.unknownPersonHours")
              : (r.man_hours ?? formatActualHours([r])),
            r.has_multiple_sources
              ? t("dailyReports.summary.multiUnit", "چند واحدی ({{count}})", {
                  count: r.source_count ?? r.provenance?.length ?? 2,
                })
              : (r.source_discipline ?? ""),
            <ProvenanceCell
              key={`prov-${r.id}`}
              provenance={r.provenance}
              projectId={resolvedProjectId}
              reportDate={report.report_date}
            />,
          ])}
        />
        {report.labor_summary?.totals ? (
          <div
            className='mt-2 flex flex-wrap gap-6 border-t border-border/60 pt-2 text-xs text-muted-foreground'
            data-testid='summary-direct-and-overall-labor-totals'
          >
            <div>
              <span className='font-medium text-foreground'>
                {t("dailyReports.summary.directTotal", "جمع مستقیم")} (
                {t("dailyReports.summary.headcountSumLabel")}):{" "}
              </span>
              {t("dailyReports.summary.colPresent", "حاضر")}{" "}
              <strong className='font-mono text-foreground'>
                {report.labor_summary.totals.direct?.present_count ?? 0}
              </strong>{" "}
              · {t("dailyReports.summary.colLeave", "مرخصی")}{" "}
              <strong className='font-mono text-foreground'>
                {report.labor_summary.totals.direct?.leave_count ?? 0}
              </strong>{" "}
              · {actualHoursLabel}{" "}
              <strong className='font-mono text-foreground'>
                {report.labor_summary.totals.direct?.man_hours_unknown
                  ? t("dailyReports.summary.unknownPersonHours")
                  : (report.labor_summary.totals.direct?.man_hours ??
                    formatActualHours(direct))}
              </strong>
            </div>
            <div>
              <span className='font-medium text-foreground'>
                {t("dailyReports.summary.overallLaborTotal", "جمع کل نیروی انسانی")} (
                {t("dailyReports.summary.headcountSumLabel")}):{" "}
              </span>
              {t("dailyReports.summary.colPresent", "حاضر")}{" "}
              <strong className='font-mono text-foreground'>
                {report.labor_summary.totals.overall?.present_count ?? 0}
              </strong>{" "}
              · {t("dailyReports.summary.colLeave", "مرخصی")}{" "}
              <strong className='font-mono text-foreground'>
                {report.labor_summary.totals.overall?.leave_count ?? 0}
              </strong>{" "}
              · {actualHoursLabel}{" "}
              <strong className='font-mono text-foreground'>
                {report.labor_summary.totals.overall?.man_hours_unknown
                  ? t("dailyReports.summary.unknownPersonHours")
                  : (report.labor_summary.totals.overall?.man_hours ??
                    formatActualHours(report.labor))}
              </strong>
            </div>
            {!hasCompleteHours && recordedShifts.map((shift) => {
              const shiftLabel = new Intl.NumberFormat(i18n.resolvedLanguage).format(shift.shiftId);
              return (
                <span key={shift.shiftId} data-testid={`summary-shift-person-hours-${shift.shiftId}`}>
                  {hasUnassignedAttendance(report.labor)
                    ? t("dailyReports.summary.unknownShiftPersonHours", { shift: shiftLabel })
                    : t("dailyReports.summary.knownShiftPersonHours", {
                      shift: shiftLabel,
                      hours: personHoursForShift(report.labor, shift).toFixed(2),
                    })}
                </span>
              );
            })}
          </div>
        ) : null}
      </Section>

      <Section
        title={t("dailyReports.summary.machinery", "وضعیت ماشین‌آلات و تجهیزات")}
        testId='summary-machinery'
      >
        <SimpleTable
          headers={[
            t("dailyReports.summary.colEquipmentType", "نوع ماشین‌آلات"),
            t("dailyReports.summary.colEquipmentRef", "شناسه تجهیز"),
            t("dailyReports.summary.colStatusTotal", "کل"),
            t("dailyReports.summary.colStatusActive", "فعال"),
            t("dailyReports.summary.colStatusReady", "آماده به کار"),
            t("dailyReports.summary.colStatusInactive", "غیرفعال"),
            t("dailyReports.summary.colStatusUnderRepair", "در حال تعمیر"),
            t("dailyReports.summary.colOperatingHours", "ساعت کارکرد"),
            t("dailyReports.summary.colStoppageHours", "ساعت توقف"),
            t("dailyReports.summary.colRepairHours", "ساعت تعمیر"),
            t("dailyReports.summary.colStoppageReason", "علت توقف"),
            t("dailyReports.summary.colSources", "منابع"),
          ]}
          rows={machineryRows.map((r) => {
            const isFa = (i18n.language || "fa").startsWith("fa");
            const reasonLabel = r.stoppage_reason
              ? isFa
                ? r.stoppage_reason.label_fa || r.stoppage_reason.label
                : r.stoppage_reason.label || r.stoppage_reason.label_fa
              : isFa
                ? r.stoppage_reason_label_fa ||
                  r.stoppage_reason_label ||
                  r.stoppage_reason_code
                : r.stoppage_reason_label ||
                  r.stoppage_reason_label_fa ||
                  r.stoppage_reason_code;

            const eqLabel = r.equipment_code
              ? `${r.equipment_code}${r.equipment_name ? ` — ${r.equipment_name}` : ""}`
              : r.equipment_ref || "—";

            const flags = r.conflict_flags ?? [];
            const hasConflict = Boolean(r.has_conflict || flags.length > 0);
            const conflictSummary = flags
              .map((flag) =>
                t(
                  `dailyReports.summary.machineryConflicts.${flag}`,
                  flag,
                ),
              )
              .join(" • ");

            return [
              <div key={`mach-type-${r.id}`} className='space-y-1'>
                <div>{r.equipment_type}</div>
                {hasConflict ? (
                  <span
                    data-testid={`summary-machinery-conflict-${r.id}`}
                    className='inline-flex items-center rounded-md border border-warning-500/40 bg-warning-500/15 px-1.5 py-0.5 text-[11px] font-medium text-warning-800 dark:text-warning-300'
                    title={conflictSummary}
                  >
                    {conflictSummary || t("dailyReports.summary.machineryIncomplete")}
                  </span>
                ) : null}
              </div>,
              eqLabel,
              r.status_total,
              r.status_active,
              r.status_ready,
              r.status_inactive,
              r.status_under_repair,
              <span
                key={`mach-op-${r.id}`}
                data-testid={`summary-machinery-hours-${r.id}-operating`}
              >
                <UnsetQuantityBadge quantity={r.operating_hours} />
              </span>,
              <span
                key={`mach-stop-${r.id}`}
                data-testid={`summary-machinery-hours-${r.id}-stoppage`}
              >
                <UnsetQuantityBadge quantity={r.stoppage_hours} />
              </span>,
              <span
                key={`mach-rep-${r.id}`}
                data-testid={`summary-machinery-hours-${r.id}-repair`}
              >
                <UnsetQuantityBadge quantity={r.repair_hours} />
              </span>,
              reasonLabel || "—",
              <ProvenanceCell
                key={`prov-${r.id}`}
                provenance={r.provenance}
                projectId={resolvedProjectId}
                reportDate={report.report_date}
              />,
            ];
          })}
        />
        {report.machinery?.type_summaries?.length ? (
          <div
            data-testid='summary-machinery-type-summaries'
            className='mt-3 flex flex-wrap gap-2 border-t border-border/60 pt-3 text-xs'
          >
            {report.machinery.type_summaries.map((ts) => (
              <div
                key={ts.equipment_type}
                data-testid={`summary-machinery-type-${ts.equipment_type}`}
                className='flex flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-muted/20 px-2.5 py-1.5'
              >
                <span className='font-semibold text-foreground'>
                  {ts.equipment_type}
                </span>
                <span className='font-mono text-muted-foreground'>
                  {ts.status_total}
                </span>
                <span className='text-muted-foreground'>
                  {t("dailyReports.summary.colOperatingHours")}:{" "}
                  <UnsetQuantityBadge quantity={ts.operating_hours} />
                </span>
                {ts.hours_incomplete || ts.has_conflict ? (
                  <span
                    data-testid={`summary-machinery-type-flag-${ts.equipment_type}`}
                    className='inline-flex items-center rounded border border-warning-500/40 bg-warning-500/15 px-1.5 py-0.5 text-[11px] font-medium text-warning-800 dark:text-warning-300'
                  >
                    {t("dailyReports.summary.machineryIncomplete")}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </Section>

      <Section
        title={t("dailyReports.summary.materials", "مصالح وارده (دارای سند انبار)")}
        testId='summary-materials'
      >
        {canRefreshReconciliation ? (
          <div className='mb-3 flex justify-end'>
            <Button
              type='button'
              size='sm'
              variant='outline'
              data-testid='summary-materials-reconcile-refresh'
              disabled={refreshReconciliation.isPending}
              onClick={async () => {
                try {
                  await refreshReconciliation.mutateAsync();
                  toast.success(
                    t(
                      "dailyReports.summary.reconcileRefreshed",
                      "تطبیق مصالح به‌روزرسانی شد.",
                    ),
                  );
                } catch {
                  toast.error(
                    t(
                      "dailyReports.summary.reconcileRefreshFailed",
                      "به‌روزرسانی تطبیق مصالح انجام نشد.",
                    ),
                  );
                }
              }}
            >
              {t("dailyReports.summary.reconcileRefresh", "به‌روزرسانی تطبیق مصالح")}
            </Button>
          </div>
        ) : null}
        <div data-testid='summary-materials-verified'>
          <SimpleTable
            headers={[
              t("dailyReports.summary.colDescription", "شرح"),
              t("dailyReports.summary.colQuantity", "مقدار"),
              t("dailyReports.summary.colUnit", "واحد"),
              t("dailyReports.summary.colSupplier", "تأمین‌کننده"),
              t("dailyReports.summary.colWarehouseDocument", "شماره سند انبار"),
              t("dailyReports.summary.colReconciliationStatus", "وضعیت تطبیق"),
              t("dailyReports.summary.colSources", "منابع"),
            ]}
            rows={mainMaterials.map((r) => [
              r.material_code
                ? `${r.material_code} — ${r.material_description}`
                : r.material_description,
              <UnsetQuantityBadge
                key={`mat-qty-${r.id}`}
                quantity={r.quantity}
                quantityMeasured={undefined}
              />,
              r.unit,
              r.supplier || "—",
              r.warehouse_document_reference || "—",
              renderReconciliationPill(r),
              <ProvenanceCell
                key={`prov-${r.id}`}
                provenance={r.provenance}
                projectId={resolvedProjectId}
                reportDate={report.report_date}
              />,
            ])}
          />
        </div>

        <div className='mt-3 border-t border-border/60 pt-3'>
          <Button
            type='button'
            size='sm'
            variant='outline'
            data-testid='summary-materials-details-toggle'
            aria-expanded={showMaterialDetails}
            onClick={() => setShowMaterialDetails((prev) => !prev)}
            className='text-xs'
          >
            <span>
              {showMaterialDetails
                ? t(
                    "dailyReports.summary.hideMaterialDetails",
                    "بستن جزئیات مصرف مصالح و رسیدهای فاقد سند",
                  )
                : t(
                    "dailyReports.summary.showMaterialDetails",
                    "مشاهده جزئیات مصرف مصالح و سایر تراکنش‌ها ({{count}})",
                    { count: detailMaterials.length },
                  )}
            </span>
          </Button>

          {showMaterialDetails ? (
            <div
              className='mt-3 space-y-3 rounded-lg border border-border/60 bg-muted/15 p-3'
              data-testid='summary-materials-details-panel'
            >
              {groupedMaterials.length > 0 ? (
                <div
                  className='space-y-1.5 rounded-md border border-border/60 bg-background/80 p-2.5'
                  data-testid='summary-materials-grouped-summary'
                >
                  <div className='text-xs font-semibold text-foreground'>
                    {t(
                      "dailyReports.summary.groupedMaterialsTitle",
                      "جمع مصالح به تفکیک کالا",
                    )}
                  </div>
                  <div className='flex flex-wrap gap-2 text-xs'>
                    {groupedMaterials.map((g, idx) => (
                      <div
                        key={`${g.material_ref_id ?? g.material_description}-${g.unit}-${idx}`}
                        className='inline-flex flex-wrap items-center gap-1.5 rounded border border-border/70 bg-muted/30 px-2 py-1'
                      >
                        <span className='font-medium'>{g.material_description}</span>
                        <span className='text-muted-foreground'>({g.unit || "—"}):</span>
                        <span>
                          {t("dailyReports.summary.groupedReceived", "وارده")}{" "}
                          <span className='font-mono'>
                            <UnsetQuantityBadge quantity={g.total_received} />
                            {g.total_received != null && g.incomplete_kinds?.includes("received") ? " *" : null}
                          </span>
                        </span>
                        <span>
                          · {t("dailyReports.summary.groupedConsumed", "مصرفی")}{" "}
                          <span className='font-mono'>
                            <UnsetQuantityBadge quantity={g.total_consumed} />
                            {g.total_consumed != null && g.incomplete_kinds?.includes("consumed") ? " *" : null}
                          </span>
                        </span>
                        <span>
                          · {t("dailyReports.summary.groupedReturned", "برگشتی")}{" "}
                          <span className='font-mono'>
                            <UnsetQuantityBadge quantity={g.total_returned} />
                            {g.total_returned != null && g.incomplete_kinds?.includes("returned") ? " *" : null}
                          </span>
                        </span>
                        <span>
                          · {t("dailyReports.summary.groupedWaste", "ضایعات")}{" "}
                          <span className='font-mono'>
                            <UnsetQuantityBadge quantity={g.total_waste} />
                            {g.total_waste != null && g.incomplete_kinds?.includes("waste") ? " *" : null}
                          </span>
                        </span>
                        <span>
                          · {t("dailyReports.summary.groupedNet", "خالص")}{" "}
                          <span className='font-mono'>
                            <UnsetQuantityBadge quantity={g.net_quantity} />
                          </span>
                        </span>
                        {(g.unknown_quantity_count ?? 0) > 0 ? (
                          <span
                            data-testid={`summary-materials-grouped-unknown-${idx}`}
                            className='inline-flex items-center rounded border border-warning-500/40 bg-warning-500/10 px-1.5 py-0.5 text-[11px] font-medium text-warning-700 dark:text-warning-300'
                          >
                            {t("dailyReports.summary.groupedUnknownCount", {
                              count: g.unknown_quantity_count,
                            })}
                          </span>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <SimpleTable
                headers={[
                  t("dailyReports.summary.colTransactionType", "نوع تراکنش"),
                  t("dailyReports.summary.colDescription", "شرح"),
                  t("dailyReports.summary.colQuantity", "مقدار"),
                  t("dailyReports.summary.colUnit", "واحد"),
                  t("dailyReports.summary.colConsumptionLocation", "محل مصرف"),
                  t("dailyReports.summary.colWarehouseDocument", "شماره سند انبار"),
                  t("dailyReports.summary.colReconciliationStatus", "وضعیت تطبیق"),
                  t("dailyReports.summary.colSources", "منابع"),
                ]}
                rows={detailMaterials.map((r) => [
                  r.transaction_type === "receipt"
                    ? t("dailyReports.summary.txReceipt", "ورود (فاقد سند منطبق)")
                    : r.transaction_type === "issue"
                      ? t("dailyReports.summary.txConsumption", "مصرف")
                      : r.transaction_type === "waste"
                        ? t("dailyReports.summary.txWaste", "ضایعات")
                        : r.transaction_type === "return"
                          ? t("dailyReports.summary.txReturn", "برگشتی")
                          : t("dailyReports.summary.txUnknown", "نوع نامشخص"),
                  r.material_code
                    ? `${r.material_code} — ${r.material_description}`
                    : r.material_description,
                  <UnsetQuantityBadge
                    key={`mat-detail-qty-${r.id}`}
                    quantity={r.quantity}
                    quantityMeasured={undefined}
                  />,
                  r.unit,
                  r.consumption_location || "—",
                  r.warehouse_document_reference || "—",
                  renderReconciliationPill(r),
                  <ProvenanceCell
                    key={`prov-detail-${r.id}`}
                    provenance={r.provenance}
                    projectId={resolvedProjectId}
                    reportDate={report.report_date}
                  />,
                ])}
              />
            </div>
          ) : null}
        </div>
      </Section>

      <Section title={t("dailyReports.summary.concrete", "حجم بتن ریخته‌شده")} testId='summary-section-concrete'>
        <SimpleTable
          headers={[
            t("dailyReports.summary.colDescription", "شرح"),
            t("dailyReports.summary.colQuantity", "حجم (م۳)"),
            t("dailyReports.summary.concreteElement", "عضو سازه‌ای"),
            t("dailyReports.summary.colParcel", "پلاک / محدوده"),
            t("dailyReports.summary.concreteDelivery", "بچینگ / حواله"),
            t("dailyReports.summary.concreteSampling", "نمونه‌گیری / آزمون"),
            t("dailyReports.summary.concreteQc", "کنترل کیفیت"),
            t("dailyReports.summary.colSources", "منابع"),
          ]}
          emptyLabel={t("dailyReports.summary.noConcreteQcRecords", "رکوردی برای بتن و کنترل کیفیت ثبت نشده است.")}
          rows={report.concrete_logs.map((r) => [
            r.concrete_description,
            r.volume_m3,
            r.structural_element || [r.zone, r.block, r.floor].filter(Boolean).join(" / "),
            [r.parcel, r.zone, r.block, r.floor].filter(Boolean).join(" / ") || "—",
            [r.batching_plant, r.truck_delivery_note_number].filter(Boolean).join(" / ") || "—",
            [t(`dailyReports.referenceHeader.sampling.${
              r.sampling_state === "sampling_declared" || r.sampling_state === "not_sampled"
                ? r.sampling_state : "unknown"
            }`), r.lab_sample_code, r.test_sheet_count != null ? `${r.test_sheet_count}` : ""]
              .filter(Boolean).join(" / ") || "—",
            <div key={`qc-${r.id}`}>
              <ConcreteQcDetails row={r} />
              {r.qc_link ? <a className='underline text-primary' href={r.qc_link.href}>{t("dailyReports.summary.openQc", "مشاهده کنترل کیفیت")}</a> : null}
            </div>,
            <ProvenanceCell
              key={`prov-${r.id}`}
              provenance={r.provenance}
              projectId={resolvedProjectId}
              reportDate={report.report_date}
            />,
          ])}
        />
      </Section>

      <Section
        title={t("dailyReports.summary.activities", "فعالیت‌های اجرا شده کارگاه")}
        testId='summary-activities'
      >
        <SimpleTable
          headers={[
            t("dailyReports.summary.colDescription", "شرح"),
            t("dailyReports.summary.colShift", "شیفت"),
            t("dailyReports.summary.colContractor", "پیمانکار"),
            t("dailyReports.summary.colCrewName", "اکیپ"),
            t("dailyReports.summary.colHeadcount", "نفر"),
            t("dailyReports.summary.colParcel", "پلاک"),
            t("dailyReports.summary.colLocation", "محل"),
            t("dailyReports.summary.colQuantity", "مقدار"),
            t("dailyReports.summary.colUnit", "واحد"),
            t("dailyReports.summary.colDiscipline", "رشته"),
            t("common.status", "وضعیت اندازه‌گیری"),
            t("dailyReports.summary.colSources", "منابع"),
          ]}
          rows={report.activities.map((r) => [
            r.activity_code
              ? `${r.activity_code} — ${r.activity_description}`
              : r.activity_description,
            r.shift,
            r.contractor ?? (r.subcontractor_name || "—"),
            r.crew_name || "—",
            r.headcount ?? "—",
            r.parcel || "—",
            [r.location ?? r.zone, r.block, r.floor].filter(Boolean).join(" / ") || "—",
            <UnsetQuantityBadge
              key={`quantity-${r.id}`}
              quantity={r.quantity}
              quantityMeasured={r.quantity_measured}
            />,
            r.unit || "—",
            r.source_discipline ?? "",
            r.measurement_readiness_status &&
            r.measurement_readiness_status !== "ready" &&
            r.measurement_readiness_status !== "unlinked" ? (
              <div
                key={`readiness-${r.id}`}
                data-testid="daily-activity-measurement-readiness"
                data-readiness-status={r.measurement_readiness_status}
                className="space-y-0.5 text-xs"
              >
                <span
                  className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    r.measurement_readiness_status === "pending_measurement_approval"
                      ? "bg-warning-100 text-warning-900 dark:bg-warning-900/40 dark:text-warning-200"
                      : "bg-danger-100 text-danger-800 dark:bg-danger-900/40 dark:text-danger-200"
                  }`}
                >
                  {r.measurement_readiness_label || "در انتظار تأیید روش اندازه‌گیری"}
                </span>
                {r.next_action ? (
                  <p className="text-[11px] text-muted-foreground">{r.next_action}</p>
                ) : null}
              </div>
            ) : (
              <span key={`readiness-${r.id}`} className="text-xs text-muted-foreground">
                {r.measurement_readiness_label || "—"}
              </span>
            ),
            <ProvenanceCell
              key={`prov-${r.id}`}
              provenance={r.provenance}
              projectId={resolvedProjectId}
              reportDate={report.report_date}
            />,
          ])}
        />
      </Section>

      <Section
        title={t("dailyReports.summary.generalActivities", "فعالیت‌های عمومی کارگاه")}
        testId='summary-section-general'
      >
        <SimpleTable
          headers={[
            t("dailyReports.summary.colDescription", "شرح"),
            t("dailyReports.summary.colLocation", "محل"),
            t("dailyReports.summary.colQuantity", "مقدار"),
            t("dailyReports.summary.colUnit", "واحد"),
            t("dailyReports.summary.notes", "توضیحات"),
            t("dailyReports.summary.colSources", "منابع"),
          ]}
          rows={generalActivities.map((row) => [
            row.activity_description,
            row.location || "—",
            // General activities carry no measurable flag: nullability only.
            <UnsetQuantityBadge
              key={`general-quantity-${row.id}`}
              quantity={row.quantity}
              quantityMeasured={undefined}
            />,
            row.unit ?? "—",
            row.notes || "—",
            <ProvenanceCell key={`general-${row.id}`} provenance={row.provenance} projectId={resolvedProjectId} reportDate={report.report_date} />,
          ])}
        />
      </Section>

      <Section
        title={t("dailyReports.summary.issues", "ملاحظات / مسائل")}
        testId='summary-section-issues'
      >
        <SimpleTable
          headers={[
            t("dailyReports.summary.issueKind", "نوع"), t("dailyReports.summary.colDescription", "شرح"),
            t("dailyReports.summary.issueOwner", "مسئول پیگیری"), t("dailyReports.summary.issueDue", "مهلت"),
            t("dailyReports.summary.colSources", "منابع"),
          ]}
          rows={issues.map((row) => [
            row.incident_type, row.description, row.follow_up_owner_name || "—", row.due_date || "—",
            <ProvenanceCell key={`issue-${row.id}`} provenance={row.provenance} projectId={resolvedProjectId} reportDate={report.report_date} />,
          ])}
        />
      </Section>

      <Section
        title={t("dailyReports.summary.visits", "بازدیدها")}
        testId='summary-section-visits'
      >
        <SimpleTable
          headers={[t("dailyReports.summary.colDescription", "شرح بازدید"), t("dailyReports.summary.colSources", "منابع")]}
          rows={visits.map((row) => [
            row.text,
            <ProvenanceCell key={`visit-${row.id}`} provenance={row.provenance} projectId={resolvedProjectId} reportDate={report.report_date} />,
          ])}
        />
      </Section>

      <Section title={t("dailyReports.summary.hse", "رخدادهای HSE")} testId='summary-section-hse'>
        <SimpleTable
          headers={[
            t("dailyReports.summary.colDescription", "شرح"), t("dailyReports.summary.hseSeverity", "شدت"),
            t("dailyReports.summary.hseAction", "اقدام فوری"), t("dailyReports.summary.hseNotification", "شناسه اعلان"),
            t("dailyReports.summary.colSources", "منابع"),
          ]}
          rows={hseIncidents.map((row) => [
            row.description, row.severity || "—", row.corrective_action || "—", row.notification_id || "—",
            <ProvenanceCell key={`hse-${row.id}`} provenance={row.provenance} projectId={resolvedProjectId} reportDate={report.report_date} />,
          ])}
        />
      </Section>

      <Section title={t("dailyReports.summary.attachments", "تصاویر فعالیت‌ها")} testId='summary-section-attachments'>
        {report.attachment_counts?.length ? (
          <div className='space-y-2'>
            {report.attachment_counts.map((entry) => (
              <AttachmentCountLink
                key={entry.section}
                count={entry.count}
                links={entry.first_links}
                label={t("dailyReports.summary.attachmentsForSection", "تصاویر {{section}}", { section: entry.section })}
              />
            ))}
          </div>
        ) : (
          <p className='text-sm text-muted-foreground'>
            {t("dailyReports.summary.noActivityPhotos", "تصویری برای فعالیت‌ها ثبت نشده است.")}
          </p>
        )}
      </Section>

      <Section title={t("dailyReports.summary.managementOpinion", "نظر مدیریت")}>
        <pre className='whitespace-pre-wrap text-sm'>
          {report.management_opinion || "—"}
        </pre>
      </Section>
    </div>
  );
}
