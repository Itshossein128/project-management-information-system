import { getStoredActorId, requireStoredActorId } from "@/app/lib/auth-storage";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  History,
  Layers,
  Lock,
  Package,
  Send,
  ShieldAlert,
  Truck,
  User,
  Users,
} from "lucide-react";
import {
  downloadUnitReportPdf,
  downloadUnitReportExcel,
  fetchUnitReport,
  type CanonicalUnit,
  type UnitReport,
  type UnitReportStatus,
  unitSupportsActivitiesSection,
  unitSupportsConcreteSection,
  unitSupportsGeneralSection,
  unitSupportsHseSection,
  unitSupportsIssuesSection,
  unitSupportsLaborSection,
  unitSupportsMachinerySection,
  unitSupportsMaterialsSection,
  unitSupportsVisitsSection,
} from "@/app/lib/api/unit-reports";
import {
  useApproveUnitReport,
  useCorrectUnitReport,
  useCurrentUnitReportQuery,
  useDeleteUnitReport,
  useOpenUnitReport,
  useRejectUnitReport,
  useSubmitUnitReport,
  useUnitReportHistoryQuery,
} from "@/app/hooks/queries";
import { ApiRequestError } from "@/app/lib/api-client";
import { queryKeys } from "@/app/lib/react-query-keys";
import { Button, TextArea } from "@/components/form";
import { JalaliDatePicker } from "@/components/form/JalaliDatePicker";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Modal } from "@/components/overlay/modal";
import { syncSelectedUnitOperations } from "@/app/lib/syncService";
import { useToast } from "@/components/ui/toast";
import { queueUnitReportOperation } from "@/app/lib/offlineWrite";
import {
  getLocalSnapshotsByProject,
  getOperation,
  type LocalReportSnapshot,
} from "@/app/lib/offlineDB";
import { SectionActivities } from "./section-activities";
import { SectionConcrete } from "./section-concrete";
import { SectionGeneral } from "./section-general";
import { SectionHse } from "./section-hse";
import { SectionIssues } from "./section-issues";
import { SectionLabor } from "./section-labor";
import { SectionMachinery } from "./section-machinery";
import { SectionMaterials } from "./section-materials";
import { SectionVisits } from "./section-visits";

export interface UnitDailyReportPanelProps {
  businessId: string;
  unit: CanonicalUnit;
  onReportChange?: (report: UnitReport | null) => void;
  selectedDate?: string;
  reportVersion?: string | null;
  onDateChange?: (date: string) => void;
}

function statusToVariant(status: UnitReportStatus | string): "neutral" | "info" | "success" | "danger" {
  switch (status) {
    case "draft":
      return "neutral";
    case "submitted":
      return "info";
    case "approved":
      return "success";
    case "rejected":
      return "danger";
    default:
      return "neutral";
  }
}

function statusToLabelKey(status: UnitReportStatus | string): string {
  switch (status) {
    case "draft":
      return "businessDepartment.unitReport.statusDraft";
    case "submitted":
      return "businessDepartment.unitReport.statusSubmitted";
    case "approved":
      return "businessDepartment.unitReport.statusApproved";
    case "rejected":
      return "businessDepartment.unitReport.statusRejected";
    default:
      return "status.draft";
  }
}

const SUB_DISCIPLINE_OPTIONS: Record<string, { value: string; labelKey: string }[]> = {
  mechanical: [
    { value: "MECHANICAL", labelKey: "businessDepartment.unitReport.subDisciplines.mechanical" },
    { value: "PLUMBING", labelKey: "businessDepartment.unitReport.subDisciplines.plumbing" },
    { value: "HVAC", labelKey: "businessDepartment.unitReport.subDisciplines.hvac" },
  ],
};

export function UnitDailyReportPanel({
  businessId,
  unit,
  onReportChange,
  selectedDate: propDate,
  reportVersion,
  onDateChange,
}: UnitDailyReportPanelProps) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlDate = searchParams.get("date");
  const fallbackDate = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const activeDate = propDate || urlDate || fallbackDate;
  const onDateChangeRef = useRef(onDateChange);
  onDateChangeRef.current = onDateChange;

  useEffect(() => {
    if (reportVersion || !activeDate || searchParams.get("date") === activeDate) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("date", activeDate);
        return next;
      },
      { replace: true },
    );
    onDateChangeRef.current?.(activeDate);
  }, [searchParams, setSearchParams, activeDate, reportVersion]);

  const handleDateChange = (newDate: string) => {
    if ((searchParams.get("date") ?? "") === newDate) return;
    setActionError(null);
    setActionErrorCode(null);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (newDate) {
          next.set("date", newDate);
        } else {
          next.delete("date");
        }
        return next;
      },
      { replace: true },
    );
    onDateChange?.(newDate);
  };

  const currentQuery = useCurrentUnitReportQuery(businessId, unit, activeDate, !reportVersion);
  const versionQuery = useQuery({
    queryKey: queryKeys.unitReport(businessId, unit, reportVersion ?? ""),
    queryFn: () => fetchUnitReport(businessId, unit, reportVersion!),
    enabled: Boolean(businessId && reportVersion),
  });
  const reportQuery = reportVersion ? versionQuery : currentQuery;
  const version = reportQuery.data ?? null;
  const report = useMemo(() => {
    if (!version || !reportVersion) return version;
    return {
      ...version,
      capabilities: {
        ...version.capabilities,
        can_edit: false,
        can_submit: false,
        can_approve: false,
        can_reject: false,
        can_correct: false,
        can_delete: false,
      },
    };
  }, [version, reportVersion]);

  useEffect(() => {
    onReportChange?.(report);
  }, [report, onReportChange]);

  const openMutation = useOpenUnitReport(businessId, unit);
  const submitMutation = useSubmitUnitReport(businessId, unit);
  const approveMutation = useApproveUnitReport(businessId, unit);
  const rejectMutation = useRejectUnitReport(businessId, unit);
  const correctMutation = useCorrectUnitReport(businessId, unit);
  const deleteMutation = useDeleteUnitReport(businessId, unit);

  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [rejectionError, setRejectionError] = useState<string | null>(null);

  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const historyQuery = useUnitReportHistoryQuery(
    businessId,
    unit,
    report?.id,
    historyModalOpen && Boolean(report?.id),
  );

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionErrorCode, setActionErrorCode] = useState<string | null>(null);
  const [actionBlockers, setActionBlockers] = useState<
    Array<{
      row_id: string;
      row_number?: number | null;
      activity_name?: string;
      code: string;
      message: string;
      next_action: string;
    }>
  >([]);
  const [rejectionErrorCode, setRejectionErrorCode] = useState<string | null>(null);
  const [selectedSubDiscipline, setSelectedSubDiscipline] = useState<string>("");

  const [headerNotes, setHeaderNotes] = useState("");
  const [savingHeaderNotes, setSavingHeaderNotes] = useState(false);
  useEffect(() => {
    setHeaderNotes(report?.notes ?? "");
  }, [report?.id, report?.notes]);

  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const handleExportPdf = async (versionId: string) => {
    setDownloadingPdf(true);
    setActionError(null);
    try {
      await downloadUnitReportPdf(businessId, unit, versionId);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t("dailyReports.referenceHeader.downloadFailed"));
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleExportExcel = async () => {
    if (!report?.id) return;
    setDownloadingExcel(true);
    try {
      await downloadUnitReportExcel(businessId, unit, report.id);
    } catch {
      setActionError(t("dailyReports.referenceHeader.downloadFailed"));
    } finally {
      setDownloadingExcel(false);
    }
  };

  const handleSaveHeaderNotes = async () => {
    if (!report?.capabilities.can_edit || savingHeaderNotes) return;
    setSavingHeaderNotes(true);
    setActionError(null);
    try {
      const actorId = requireStoredActorId();
      const { operation } = await queueUnitReportOperation({
        actorId,
        projectId: String(businessId),
        unit,
        reportDate: activeDate,
        localReportId: report.id,
        operationKind: "header_update",
        targetType: "header",
        baseTargetRevision: report.sync_revision ?? null,
        payload: { notes: headerNotes },
      });
      if (navigator.onLine) {
        try {
          await syncSelectedUnitOperations(actorId, [operation.operation_id]);
        } catch (error) {
          if (navigator.onLine && !(error instanceof TypeError)) throw error;
        }
      }

      const saved = await getOperation(operation.operation_id);
      if (saved?.status === "synced") {
        toast.success(t("toast.saved"));
      } else if (saved?.status === "conflict") {
        setActionError(t("toast.syncConflicts", { count: 1 }));
        return;
      } else if (saved?.status === "failed") {
        setActionError(t("toast.syncFailed", { count: 1 }));
        return;
      } else {
        toast.warning(t("businessDepartment.unitReport.notesQueued"));
      }
      void currentQuery.refetch();
    } catch (e) {
      setActionError(formatError(e));
    } finally {
      setSavingHeaderNotes(false);
    }
  };

  const getErrorCode = (err: unknown): string | null => {
    if (err instanceof ApiRequestError && err.code) {
      return err.code;
    }
    return null;
  };

  const formatError = (err: unknown): string => {
    if (err instanceof ApiRequestError) {
      if (err.code) {
        const key = `errors.${err.code}`;
        const translated = t(key);
        if (translated !== key) {
          return translated;
        }
      }
      return err.message;
    }
    if (err instanceof Error) {
      return err.message;
    }
    return String(err);
  };

  const formatDateTime = (iso: string | null | undefined): string => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(i18n.language.startsWith("fa") ? "fa-IR" : "en-US");
  };

  const handleCreateDraft = async () => {
    setActionError(null);
    setActionErrorCode(null);
    try {
      await openMutation.mutateAsync({
        reportDate: activeDate,
        subDiscipline: selectedSubDiscipline || undefined,
      });
    } catch (e) {
      setActionErrorCode(getErrorCode(e));
      setActionError(formatError(e));
    }
  };

  const handleSubmit = async () => {
    if (!report) return;
    setActionError(null);
    setActionErrorCode(null);
    try {
      await submitMutation.mutateAsync(report.id);
    } catch (e) {
      setActionErrorCode(getErrorCode(e));
      setActionError(formatError(e));
    }
  };

  const handleApprove = async () => {
    if (!report) return;
    setActionError(null);
    setActionErrorCode(null);
    setActionBlockers([]);
    try {
      await approveMutation.mutateAsync(report.id);
    } catch (e) {
      setActionErrorCode(getErrorCode(e));
      setActionError(formatError(e));
      if (e instanceof ApiRequestError && e.details && typeof e.details === "object") {
        const rawBlockers = (e.details as { blocking_rows?: unknown }).blocking_rows;
        if (Array.isArray(rawBlockers)) {
          setActionBlockers(
            rawBlockers as Array<{
              row_id: string;
              row_number?: number | null;
              activity_name?: string;
              code: string;
              message: string;
              next_action: string;
            }>,
          );
        }
      }
    }
  };

  const handleConfirmReject = async () => {
    if (!report) return;
    if (!rejectionReason.trim()) {
      setRejectionErrorCode("rejection_reason_required");
      setRejectionError(t("businessDepartment.unitReport.rejectReasonRequired"));
      return;
    }
    setRejectionError(null);
    setRejectionErrorCode(null);
    try {
      await rejectMutation.mutateAsync({
        reportId: report.id,
        reason: rejectionReason.trim(),
      });
      setRejectModalOpen(false);
      setRejectionReason("");
    } catch (e) {
      setRejectionErrorCode(getErrorCode(e));
      setRejectionError(formatError(e));
    }
  };

  const handleCorrect = async () => {
    if (!report) return;
    setActionError(null);
    setActionErrorCode(null);
    try {
      await correctMutation.mutateAsync(report.id);
    } catch (e) {
      setActionErrorCode(getErrorCode(e));
      setActionError(formatError(e));
    }
  };

  const handleDelete = async () => {
    if (!report) return;
    setActionError(null);
    setActionErrorCode(null);
    try {
      await deleteMutation.mutateAsync({ reportId: report.id, date: activeDate });
    } catch (e) {
      setActionErrorCode(getErrorCode(e));
      setActionError(formatError(e));
    }
  };

  const handleShiftDate = (deltaDays: number) => {
    const base = activeDate ? new Date(`${activeDate}T00:00:00Z`) : new Date();
    if (Number.isNaN(base.getTime())) return;
    base.setUTCDate(base.getUTCDate() + deltaDays);
    handleDateChange(base.toISOString().slice(0, 10));
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const isFa = (i18n.language || "fa").startsWith("fa");

  return (
    <section
      id="container-unitDailyReportPanel"
      aria-labelledby="text-unitDailyReportTitle"
      className="overflow-x-clip rounded-2xl border border-border/80 bg-card shadow-sm"
    >
      {/* Band 1: Unified Editorial Command Bar (Title + Status + Joined Date Stepper) */}
      <div className="flex flex-col gap-3 rounded-t-2xl border-b border-border/70 bg-gradient-to-b from-muted/35 to-card px-3.5 py-3.5 sm:px-5 sm:py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 id="text-unitDailyReportTitle" className="text-base font-bold tracking-tight text-foreground sm:text-lg">
            {t("businessDepartment.unitReport.title")}
          </h2>
          {report ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                id="badge-unitReportStatus"
                variant={statusToVariant(report.status)}
                label={t(statusToLabelKey(report.status))}
              />
              {SUB_DISCIPLINE_OPTIONS[unit] && report.sub_discipline ? (
                <Badge
                  id="badge-unitReportSubDiscipline"
                  data-testid="badge-unit-report-sub-discipline"
                  variant="neutral"
                  label={t(
                    `businessDepartment.unitReport.subDisciplines.${report.sub_discipline.toLowerCase()}`,
                    report.sub_discipline,
                  )}
                />
              ) : null}
              <span
                id="text-unitReportVersion"
                className="rounded-md border border-border/60 bg-background px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground"
              >
                {t("businessDepartment.unitReport.version")} {report.version_number}
              </span>
              {reportVersion ? <time dateTime={report.report_date} className="text-xs tabular-nums text-muted-foreground">{report.report_date}</time> : null}
            </div>
          ) : null}
          {reportQuery.isFetching ? (
            <span className="text-xs text-muted-foreground">{t("common.loading")}</span>
          ) : null}
        </div>

        {!reportVersion && (
          <div className="flex flex-wrap items-center gap-2" data-tour="unit-date-navigator">
            <div className="inline-flex items-center overflow-hidden rounded-xl border border-border bg-background shadow-2xs">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-10 rounded-none border-e border-border/70 text-muted-foreground hover:bg-muted/60 hover:text-foreground sm:size-9"
                title={isFa ? "روز قبل" : "Previous day"}
                aria-label={isFa ? "روز قبل" : "Previous day"}
                onClick={() => handleShiftDate(-1)}
              >
                <ChevronRight className="size-4 rtl:rotate-0 ltr:rotate-180" aria-hidden="true" />
              </Button>
              <div className="w-36 sm:w-40 [&>div]:gap-0 [&_input]:h-10 [&_input]:border-0 [&_input]:bg-transparent [&_input]:text-center [&_input]:text-base [&_input]:font-medium [&_input]:shadow-none [&_input]:focus-visible:ring-0 sm:[&_input]:h-9 sm:[&_input]:text-sm">
                <JalaliDatePicker
                  id="input-unitReportDate"
                  name="unitReportDate"
                  value={activeDate}
                  onChange={handleDateChange}
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-10 rounded-none border-s border-border/70 text-muted-foreground hover:bg-muted/60 hover:text-foreground sm:size-9"
                title={isFa ? "روز بعد" : "Next day"}
                aria-label={isFa ? "روز بعد" : "Next day"}
                onClick={() => handleShiftDate(1)}
              >
                <ChevronLeft className="size-4 rtl:rotate-0 ltr:rotate-180" aria-hidden="true" />
              </Button>
            </div>
            {activeDate !== todayIso ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 gap-1.5 rounded-xl px-3.5 text-xs font-medium text-safety-700 border-safety-500/30 bg-safety-500/8 hover:bg-safety-500/15 dark:text-safety-300 sm:h-9 sm:px-3"
                onClick={() => handleDateChange(todayIso)}
              >
                <Calendar className="size-3.5" aria-hidden="true" />
                {isFa ? "امروز" : "Today"}
              </Button>
            ) : null}
          </div>
        )}
      </div>

      {reportVersion && versionQuery.isError ? (
        <p role="alert" className="px-5 py-3 text-sm text-destructive">{t("businessDepartment.unitReport.sourceVersionUnavailable")}</p>
      ) : null}

      {!reportVersion && (
        <>
          <LocalDraftList
            businessId={businessId}
            unit={unit}
            activeDate={activeDate}
            onOpen={handleDateChange}
          />

          {report === null && !currentQuery.isLoading ? (
            <div className="m-5 flex flex-col gap-4 rounded-xl border border-dashed border-border bg-muted/25 p-5 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-1">
                <p id="text-noUnitReport" className="text-sm font-semibold text-foreground">
                  {t("businessDepartment.unitReport.noReport")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {isFa
                    ? "برای ثبت فعالیت‌ها، نیروی انسانی و وقایع این تاریخ، پیش‌نویس گزارش واحد را ایجاد کنید."
                    : "Create a draft unit daily report to log activities, workforce, and site events for this date."}
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                {SUB_DISCIPLINE_OPTIONS[unit] ? (
                  <div className="w-full sm:w-56">
                    <Label htmlFor="select-unitReportSubDiscipline" className="mb-1.5 text-xs">
                      {t("businessDepartment.unitReport.selectSubDisciplineDefault", "انتخاب زیررشته (اختیاری)")}
                    </Label>
                    <Select
                      dir={i18n.dir()}
                      value={selectedSubDiscipline || "__none__"}
                      onValueChange={(value) => setSelectedSubDiscipline(value === "__none__" ? "" : value)}
                    >
                      <SelectTrigger
                        id="select-unitReportSubDiscipline"
                        data-testid="select-sub-discipline"
                        className="w-full rounded-lg bg-background data-[size=default]:h-10"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent position="popper">
                        <SelectItem value="__none__">
                          {t("businessDepartment.unitReport.selectSubDisciplineDefault", "انتخاب زیررشته (اختیاری)")}
                        </SelectItem>
                        {SUB_DISCIPLINE_OPTIONS[unit]?.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {t(opt.labelKey, opt.value)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}
                <Button
                  id="button-createUnitReportDraft"
                  type="button"
                  className="h-10 rounded-xl px-5"
                  disabled={openMutation.isPending || !activeDate}
                  onClick={() => void handleCreateDraft()}
                >
                  {openMutation.isPending
                    ? t("common.loading")
                    : t("businessDepartment.unitReport.createDraft")}
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      {actionError ? (
        <div
          id="alert-unitReportActionError"
          data-testid="unit-report-action-error"
          role="alert"
          data-error-code={actionErrorCode || undefined}
          className="mx-5 mt-4 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">{actionError}</span>
            {actionErrorCode ? (
              <span className="font-mono text-xs opacity-75">
                ({actionErrorCode})
              </span>
            ) : null}
          </div>
          {actionBlockers.length > 0 ? (
            <ul
              data-testid="unit-report-approval-blockers"
              className="space-y-1 border-t border-destructive/20 pt-2 text-xs text-foreground"
            >
              {actionBlockers.map((b, idx) => (
                <li key={`${b.row_id}-${b.code}-${idx}`} className="flex flex-col gap-0.5">
                  <span className="font-semibold text-destructive">
                    {b.row_number ? `ردیف ${b.row_number}` : "ردیف"}
                    {b.activity_name ? ` — ${b.activity_name}` : ""}: {b.message}
                  </span>
                  {b.next_action ? (
                    <span className="text-muted-foreground">اقدام بعدی: {b.next_action}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {report &&
      report.status !== "approved" &&
      (report.measurement_approval_blockers?.length ?? 0) > 0 ? (
        <div
          data-testid="unit-report-pending-measurement-banner"
          className="mx-5 mt-4 rounded-xl border border-warning-400/50 bg-warning-50/80 p-3 text-xs text-warning-950 dark:border-warning-500/35 dark:bg-warning-950/30 dark:text-warning-100 space-y-1.5"
        >
          <div className="font-semibold">
            {isFa
              ? "موارد در انتظار پیش از تأیید نهایی گزارش:"
              : "Items pending before final report approval:"}
          </div>
          <ul className="space-y-1">
            {report.measurement_approval_blockers!.map((b, idx) => (
              <li key={`${b.row_id}-${b.code}-${idx}`} className="flex flex-col gap-0.5">
                <span className="font-medium">
                  {b.row_number ? `ردیف ${b.row_number}` : "ردیف"}
                  {b.activity_name ? ` (${b.activity_name})` : ""}: {b.message}
                </span>
                {b.next_action ? (
                  <span className="opacity-85">اقدام بعدی: {b.next_action}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {report ? (
        <div>
          {/* Band 2: Flat Workflow Stepper + Inline Audit Metadata (Zero nested box) */}
          <div className="space-y-2.5 border-b border-border/60 bg-muted/20 px-3.5 py-3 sm:px-5" data-tour="unit-workflow-bar">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <ol
                aria-label={isFa ? "مراحل تأیید گزارش" : "Report approval workflow"}
                className="flex flex-wrap items-center gap-1.5 text-xs font-medium sm:gap-2"
              >
                {[
                  {
                    key: "draft",
                    label: t("businessDepartment.unitReport.statusDraft"),
                    done: report.status === "submitted" || report.status === "approved",
                    active: report.status === "draft" || report.status === "rejected",
                  },
                  {
                    key: "submitted",
                    label: t("businessDepartment.unitReport.statusSubmitted"),
                    done: report.status === "approved",
                    active: report.status === "submitted",
                  },
                  {
                    key: "approved",
                    label:
                      report.status === "rejected"
                        ? t("businessDepartment.unitReport.statusRejected")
                        : t("businessDepartment.unitReport.statusApproved"),
                    done: report.status === "approved",
                    active: report.status === "approved" || report.status === "rejected",
                    isRejected: report.status === "rejected",
                  },
                ].map((step, idx) => (
                  <li key={step.key} className="flex items-center gap-1.5 sm:gap-2">
                    {idx > 0 ? <span className="hidden h-px w-5 bg-border sm:block" aria-hidden="true" /> : null}
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 ${
                        step.isRejected
                          ? "bg-destructive/15 text-destructive"
                          : step.done
                            ? "bg-success-500/15 text-success-700 dark:text-success-300"
                            : step.active
                              ? "bg-safety-500/15 text-safety-700 dark:text-safety-300"
                              : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {step.done ? (
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                      ) : (
                        <span className="inline-flex size-4 items-center justify-center rounded-full bg-current/15 text-[10px]">
                          {idx + 1}
                        </span>
                      )}
                      {step.label}
                    </span>
                  </li>
                ))}
              </ol>

              {!report.capabilities.can_edit &&
              report.status !== "draft" &&
              report.status !== "rejected" ? (
                <span
                  id="text-unitReportReadonlyNotice"
                  className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground"
                >
                  <Lock className="size-3" aria-hidden="true" />
                  {t("businessDepartment.unitReport.readonlyState")}
                </span>
              ) : null}
            </div>

            <dl
              id="dl-unitReportAudit"
              className="grid grid-cols-1 gap-x-4 gap-y-2.5 border-t border-border/50 pt-2.5 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div className="flex items-center gap-2">
                <User className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0">
                  <dt className="text-[11px] text-muted-foreground">
                    {t("businessDepartment.unitReport.preparer")}
                  </dt>
                  <dd id="text-unitReportPreparer" className="truncate text-xs font-semibold text-foreground">
                    {report.audit.prepared_by?.display_name || "—"}
                  </dd>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0">
                  <dt className="text-[11px] text-muted-foreground">
                    {t("businessDepartment.unitReport.lastChange")}
                  </dt>
                  <dd id="text-unitReportLastChange" className="truncate text-xs font-medium tabular-nums text-foreground" dir="ltr">
                    {report.last_changed_at ? (
                      <time dateTime={report.last_changed_at}>
                        {formatDateTime(report.last_changed_at)}
                      </time>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Send className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="min-w-0">
                  <dt className="text-[11px] text-muted-foreground">
                    {t("businessDepartment.unitReport.submitter")}
                  </dt>
                  <dd id="text-unitReportSubmitter" className="flex flex-wrap items-baseline gap-x-1.5 text-xs font-semibold text-foreground">
                    <span>{report.audit.submitted_by?.display_name || "—"}</span>
                    {report.audit.submitted_at ? (
                      <span className="text-[11px] font-normal tabular-nums text-muted-foreground" dir="ltr">
                        <time dateTime={report.audit.submitted_at}>
                          {formatDateTime(report.audit.submitted_at)}
                        </time>
                      </span>
                    ) : null}
                  </dd>
                </div>
              </div>
              {report.status === "approved" ? (
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-3.5 shrink-0 text-success-600 dark:text-success-400" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="text-[11px] text-muted-foreground">
                      {t("businessDepartment.unitReport.approver")}
                    </dt>
                    <dd id="text-unitReportApprover" className="flex flex-wrap items-baseline gap-x-1.5 text-xs font-semibold text-foreground">
                      <span>{report.audit.approved_by?.display_name || "—"}</span>
                      {report.audit.approved_at ? (
                        <span className="text-[11px] font-normal tabular-nums text-muted-foreground" dir="ltr">
                          <time dateTime={report.audit.approved_at}>
                            {formatDateTime(report.audit.approved_at)}
                          </time>
                        </span>
                      ) : null}
                    </dd>
                  </div>
                </div>
              ) : null}
              {report.status === "rejected" ? (
                <div className="flex items-center gap-2">
                  <AlertTriangle className="size-3.5 shrink-0 text-destructive" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="text-[11px] text-muted-foreground">
                      {t("businessDepartment.unitReport.rejector")}
                    </dt>
                    <dd id="text-unitReportRejector" className="flex flex-wrap items-baseline gap-x-1.5 text-xs font-semibold text-foreground">
                      <span>{report.audit.rejected_by?.display_name || "—"}</span>
                      {report.audit.rejected_at ? (
                        <span className="text-[11px] font-normal tabular-nums text-muted-foreground" dir="ltr">
                          <time dateTime={report.audit.rejected_at}>
                            {formatDateTime(report.audit.rejected_at)}
                          </time>
                        </span>
                      ) : null}
                    </dd>
                  </div>
                </div>
              ) : null}
            </dl>
          </div>

          {/* Band 3: Right-Accented General Notes Band */}
          {report.capabilities.can_edit ? (
            <div className="space-y-2 border-b border-border/60 bg-background/50 px-3 py-3 sm:px-5 sm:py-3.5">
              <TextArea
                id="input-unitReportGeneralNotes"
                data-testid="unit-report-general-notes"
                name="unitReportNotes"
                label={t("businessDepartment.unitReport.generalNotes", "یادداشت‌های عمومی واحد")}
                value={headerNotes}
                readOnly={savingHeaderNotes}
                onChange={(e) => setHeaderNotes(e.target.value)}
                rows={2}
              />
              <div className="flex justify-end">
                <Button
                  id="button-saveUnitReportNotes"
                  data-testid="unit-report-save-btn"
                  disabled={savingHeaderNotes}
                  size="sm"
                  className="min-h-10 px-4 sm:min-h-8 sm:px-3"
                  type="button"
                  onClick={() => void handleSaveHeaderNotes()}
                >
                  {t("common.save", "ذخیره")}
                </Button>
              </div>
            </div>
          ) : headerNotes.trim() ? (
            <div
              id="input-unitReportGeneralNotes"
              data-testid="unit-report-general-notes"
              className="flex items-start gap-3 border-b border-border/60 border-s-4 border-s-brand-600 bg-brand-50/40 px-5 py-3 dark:bg-brand-950/20"
            >
              <FileText className="mt-0.5 size-4 shrink-0 text-brand-600 dark:text-brand-400" aria-hidden="true" />
              <div className="min-w-0 space-y-0.5">
                <div className="text-[11px] font-semibold text-brand-700 dark:text-brand-300">
                  {t("businessDepartment.unitReport.generalNotes", "یادداشت‌های عمومی واحد")}
                </div>
                <p dir="auto" className="text-sm leading-relaxed text-foreground whitespace-pre-wrap">
                  {headerNotes}
                </p>
              </div>
            </div>
          ) : null}

          {report.status === "rejected" && report.audit.rejection_reason ? (
            <div
              id="container-unitReportRejectionReason"
              className="border-b border-destructive/25 border-s-4 border-s-destructive bg-destructive/8 px-5 py-3 space-y-1"
            >
              <div className="text-xs font-semibold text-destructive">
                {t("businessDepartment.unitReport.rejectionReason")}
              </div>
              <p
                id="text-unitReportRejectionReason"
                dir="auto"
                className="text-sm text-foreground whitespace-pre-wrap"
              >
                {report.audit.rejection_reason}
              </p>
            </div>
          ) : null}

          {/* Band 4: Flat Grouped Action Toolbar */}
          <div
            id="container-unitReportActions"
            data-tour="unit-actions-bar"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-card px-3 py-2.5 sm:px-5 [&_button]:min-h-10 sm:[&_button]:min-h-8"
          >
            <div className="flex flex-wrap items-center gap-2">
              {report.capabilities.can_submit ? (
                <Button
                  id="button-submitUnitReport"
                  type="button"
                  size="sm"
                  disabled={submitMutation.isPending || savingHeaderNotes}
                  onClick={() => void handleSubmit()}
                >
                  <Send className="size-3.5 me-1.5" aria-hidden="true" />
                  {submitMutation.isPending
                    ? t("common.loading")
                    : t("businessDepartment.unitReport.actionSubmit")}
                </Button>
              ) : null}

              {report.status === "submitted" && !reportVersion && !report.capabilities.can_approve &&
              [report.audit.prepared_by, report.audit.submitted_by].some(
                (person) => person && String(person.id) === getStoredActorId(),
              ) ? (
                <p className="text-sm text-muted-foreground" data-testid="unit-independent-approval">
                  {t("businessDepartment.unitReport.independentApproval")}
                </p>
              ) : null}
              {report.capabilities.can_approve ? (
                <Button
                  id="button-approveUnitReport"
                  type="button"
                  size="sm"
                  variant="default"
                  disabled={approveMutation.isPending}
                  onClick={() => void handleApprove()}
                >
                  <CheckCircle2 className="size-3.5 me-1.5" aria-hidden="true" />
                  {approveMutation.isPending
                    ? t("common.loading")
                    : t("businessDepartment.unitReport.actionApprove")}
                </Button>
              ) : null}

              {report.capabilities.can_reject ? (
                <Button
                  id="button-openRejectUnitReportModal"
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setRejectionReason("");
                    setRejectionError(null);
                    setRejectionErrorCode(null);
                    setRejectModalOpen(true);
                  }}
                >
                  {t("businessDepartment.unitReport.actionReject")}
                </Button>
              ) : null}

              {report.capabilities.can_correct ? (
                <Button
                  id="button-correctUnitReport"
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={correctMutation.isPending}
                  onClick={() => void handleCorrect()}
                >
                  {correctMutation.isPending
                    ? t("common.loading")
                    : t("businessDepartment.unitReport.actionCorrect")}
                </Button>
              ) : null}

              {report.capabilities.can_delete ? (
                <Button
                  id="button-deleteUnitReport"
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={deleteMutation.isPending}
                  onClick={() => void handleDelete()}
                >
                  {deleteMutation.isPending
                    ? t("common.loading")
                    : t("businessDepartment.unitReport.actionDelete")}
                </Button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {report.capabilities.can_view_history ? (
                <Button
                  id="button-viewUnitReportHistory"
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => setHistoryModalOpen(true)}
                >
                  <History className="size-3.5" aria-hidden="true" />
                  {t("businessDepartment.unitReport.actionHistory")}
                </Button>
              ) : null}

              <Button
                id="button-exportUnitReportExcel"
                type="button"
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs"
                disabled={downloadingExcel}
                onClick={() => void handleExportExcel()}
              >
                <FileSpreadsheet className="size-3.5 text-success-600 dark:text-success-400" aria-hidden="true" />
                {t(`dailyReports.referenceHeader.${unit === "buildings" ? "file5" : unit === "electrical" ? "file6" : "unitExcel"}`)}
              </Button>
              <Button
                id="button-exportUnitReportPdf"
                type="button"
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs"
                disabled={downloadingPdf}
                onClick={() => void handleExportPdf(report.id)}
              >
                <Download aria-hidden="true" className="size-3.5 text-danger-600 dark:text-danger-400" />
                {t(`dailyReports.referenceHeader.${downloadingPdf ? "downloading" : "unitPdf"}`)}
              </Button>
            </div>
          </div>

          {unitSupportsActivitiesSection(unit) ||
          unitSupportsLaborSection(unit) ||
          unitSupportsMachinerySection(unit) ||
          unitSupportsMaterialsSection(unit) ||
          unitSupportsConcreteSection(unit) ||
          unitSupportsGeneralSection(unit) ||
          unitSupportsIssuesSection(unit) ||
          unitSupportsVisitsSection(unit) ||
          unitSupportsHseSection(unit) ? (
            <Tabs
              defaultValue={
                unitSupportsActivitiesSection(unit)
                  ? "activities"
                  : unitSupportsLaborSection(unit)
                    ? "labor"
                    : unitSupportsMachinerySection(unit)
                      ? "machinery"
                      : unitSupportsMaterialsSection(unit)
                        ? "materials"
                        : unitSupportsHseSection(unit)
                          ? "hse"
                          : unitSupportsIssuesSection(unit)
                            ? "issues"
                            : unitSupportsVisitsSection(unit)
                              ? "visits"
                              : unitSupportsConcreteSection(unit)
                                ? "concrete"
                                : "general"
              }
              dir={i18n.dir()}
              className="w-full"
              data-testid="unit-report-sections-tabs"
            >
              {/* Band 5: Clean Editorial Underline Tabs (Safety-Orange active indicator) */}
              <div className="border-b border-border/70 bg-muted/15 px-3 pt-2 sm:px-5">
                <TabsList
                  id="tablist-unitReportSections"
                  className="flex w-full flex-nowrap items-center justify-start gap-1 overflow-x-auto rounded-none bg-transparent p-0 scrollbar-none group-data-[orientation=horizontal]/tabs:h-auto sm:flex-wrap"
                >
                  {unitSupportsActivitiesSection(unit) ? (
                    <TabsTrigger
                      id="tab-unitReportSection-activities"
                      data-testid="unit-section-tab-activities"
                      value="activities"
                      className="h-auto min-h-10 flex-none shrink-0 gap-1.5 rounded-none border-0 border-b-2 border-b-transparent bg-transparent px-3 pb-2.5 pt-2 text-xs font-medium text-muted-foreground shadow-none transition-colors hover:text-foreground data-[state=active]:border-b-safety-600 data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none sm:px-3.5"
                    >
                      <ClipboardList className="size-3.5" aria-hidden="true" />
                      {t("businessDepartment.unitReport.sections.activities.tab")}
                    </TabsTrigger>
                  ) : null}
                  {unitSupportsLaborSection(unit) ? (
                    <TabsTrigger
                      id="tab-unitReportSection-labor"
                      data-testid="unit-section-tab-labor"
                      value="labor"
                      className="h-auto min-h-10 flex-none shrink-0 gap-1.5 rounded-none border-0 border-b-2 border-b-transparent bg-transparent px-3 pb-2.5 pt-2 text-xs font-medium text-muted-foreground shadow-none transition-colors hover:text-foreground data-[state=active]:border-b-safety-600 data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none sm:px-3.5"
                    >
                      <Users className="size-3.5" aria-hidden="true" />
                      {t("businessDepartment.unitReport.sections.labor.tab")}
                    </TabsTrigger>
                  ) : null}
                  {unitSupportsMachinerySection(unit) ? (
                    <TabsTrigger
                      id="tab-unitReportSection-machinery"
                      data-testid="unit-section-tab-machinery"
                      value="machinery"
                      className="h-auto min-h-10 flex-none shrink-0 gap-1.5 rounded-none border-0 border-b-2 border-b-transparent bg-transparent px-3 pb-2.5 pt-2 text-xs font-medium text-muted-foreground shadow-none transition-colors hover:text-foreground data-[state=active]:border-b-safety-600 data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none sm:px-3.5"
                    >
                      <Truck className="size-3.5" aria-hidden="true" />
                      {t("businessDepartment.unitReport.sections.machinery.tab")}
                    </TabsTrigger>
                  ) : null}
                  {unitSupportsMaterialsSection(unit) ? (
                    <TabsTrigger
                      id="tab-unitReportSection-materials"
                      data-testid="unit-section-tab-materials"
                      value="materials"
                      className="h-auto min-h-10 flex-none shrink-0 gap-1.5 rounded-none border-0 border-b-2 border-b-transparent bg-transparent px-3 pb-2.5 pt-2 text-xs font-medium text-muted-foreground shadow-none transition-colors hover:text-foreground data-[state=active]:border-b-safety-600 data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none sm:px-3.5"
                    >
                      <Package className="size-3.5" aria-hidden="true" />
                      {t("businessDepartment.unitReport.sections.materials.tab")}
                    </TabsTrigger>
                  ) : null}
                  {unitSupportsConcreteSection(unit) ? (
                    <TabsTrigger
                      id="tab-unitReportSection-concrete"
                      value="concrete"
                      className="h-auto min-h-10 flex-none shrink-0 gap-1.5 rounded-none border-0 border-b-2 border-b-transparent bg-transparent px-3 pb-2.5 pt-2 text-xs font-medium text-muted-foreground shadow-none transition-colors hover:text-foreground data-[state=active]:border-b-safety-600 data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none sm:px-3.5"
                    >
                      <Layers className="size-3.5" aria-hidden="true" />
                      {t("businessDepartment.unitReport.sections.concrete.tab")}
                    </TabsTrigger>
                  ) : null}
                  {unitSupportsGeneralSection(unit) ? (
                    <TabsTrigger
                      id="tab-unitReportSection-general"
                      value="general"
                      className="h-auto min-h-10 flex-none shrink-0 gap-1.5 rounded-none border-0 border-b-2 border-b-transparent bg-transparent px-3 pb-2.5 pt-2 text-xs font-medium text-muted-foreground shadow-none transition-colors hover:text-foreground data-[state=active]:border-b-safety-600 data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none sm:px-3.5"
                    >
                      <FileText className="size-3.5" aria-hidden="true" />
                      {t("businessDepartment.unitReport.sections.general.tab")}
                    </TabsTrigger>
                  ) : null}
                  {unitSupportsIssuesSection(unit) ? (
                    <TabsTrigger
                      id="tab-unitReportSection-issues"
                      value="issues"
                      className="h-auto min-h-10 flex-none shrink-0 gap-1.5 rounded-none border-0 border-b-2 border-b-transparent bg-transparent px-3 pb-2.5 pt-2 text-xs font-medium text-muted-foreground shadow-none transition-colors hover:text-foreground data-[state=active]:border-b-safety-600 data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none sm:px-3.5"
                    >
                      <AlertTriangle className="size-3.5" aria-hidden="true" />
                      {t("businessDepartment.unitReport.sections.issues.tab")}
                    </TabsTrigger>
                  ) : null}
                  {unitSupportsVisitsSection(unit) ? (
                    <TabsTrigger
                      id="tab-unitReportSection-visits"
                      value="visits"
                      className="h-auto min-h-10 flex-none shrink-0 gap-1.5 rounded-none border-0 border-b-2 border-b-transparent bg-transparent px-3 pb-2.5 pt-2 text-xs font-medium text-muted-foreground shadow-none transition-colors hover:text-foreground data-[state=active]:border-b-safety-600 data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none sm:px-3.5"
                    >
                      <Eye className="size-3.5" aria-hidden="true" />
                      {t("businessDepartment.unitReport.sections.visits.tab")}
                    </TabsTrigger>
                  ) : null}
                  {unitSupportsHseSection(unit) ? (
                    <TabsTrigger
                      id="tab-unitReportSection-hse"
                      value="hse"
                      className="h-auto min-h-10 flex-none shrink-0 gap-1.5 rounded-none border-0 border-b-2 border-b-transparent bg-transparent px-3 pb-2.5 pt-2 text-xs font-medium text-muted-foreground shadow-none transition-colors hover:text-foreground data-[state=active]:border-b-safety-600 data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground data-[state=active]:shadow-none sm:px-3.5"
                    >
                      <ShieldAlert className="size-3.5" aria-hidden="true" />
                      {t("businessDepartment.unitReport.sections.hse.tab")}
                    </TabsTrigger>
                  ) : null}
                </TabsList>
              </div>
              {/* Band 6: Airy De-Boxed Section Body */}
              <div className="p-2.5 sm:p-5">
              {unitSupportsActivitiesSection(unit) ? (
                <TabsContent value="activities" data-testid="unit-section-activities" className="mt-3">
                  <SectionActivities
                    key={report.id}
                    businessId={businessId}
                    unit={unit}
                    report={report}
                  />
                </TabsContent>
              ) : null}
              {unitSupportsLaborSection(unit) ? (
                <TabsContent value="labor" data-testid="unit-section-labor" className="mt-3">
                  <SectionLabor
                    businessId={businessId}
                    unit={unit}
                    report={report}
                  />
                </TabsContent>
              ) : null}
              {unitSupportsMachinerySection(unit) ? (
                <TabsContent value="machinery" data-testid="unit-section-machinery" className="mt-3">
                  <SectionMachinery
                    businessId={businessId}
                    unit={unit}
                    report={report}
                  />
                </TabsContent>
              ) : null}
              {unitSupportsMaterialsSection(unit) ? (
                <TabsContent value="materials" data-testid="unit-section-materials" className="mt-3">
                  <SectionMaterials
                    businessId={businessId}
                    unit={unit}
                    report={report}
                  />
                </TabsContent>
              ) : null}
              {unitSupportsConcreteSection(unit) ? (
                <TabsContent value="concrete" data-testid="unit-section-concrete" className="mt-3">
                  <SectionConcrete businessId={businessId} unit={unit} report={report} />
                </TabsContent>
              ) : null}
              {unitSupportsGeneralSection(unit) ? (
                <TabsContent value="general" data-testid="unit-section-general" className="mt-3">
                  <SectionGeneral businessId={businessId} unit={unit} report={report} />
                </TabsContent>
              ) : null}
              {unitSupportsIssuesSection(unit) ? (
                <TabsContent value="issues" data-testid="unit-section-issues" className="mt-3">
                  <SectionIssues businessId={businessId} unit={unit} report={report} />
                </TabsContent>
              ) : null}
              {unitSupportsVisitsSection(unit) ? (
                <TabsContent value="visits" data-testid="unit-section-visits" className="mt-3">
                  <SectionVisits businessId={businessId} unit={unit} report={report} />
                </TabsContent>
              ) : null}
              {unitSupportsHseSection(unit) ? (
                <TabsContent value="hse" data-testid="unit-section-hse" className="mt-0">
                  <SectionHse businessId={businessId} unit={unit} report={report} />
                </TabsContent>
              ) : null}
              </div>
            </Tabs>
          ) : null}
        </div>
      ) : null}

      <Modal
        open={rejectModalOpen}
        onOpenChange={setRejectModalOpen}
        title={t("businessDepartment.unitReport.rejectionModalTitle")}
        idBase="rejectUnitReport"
      >
        <div className="p-4 space-y-4">
          <div className="space-y-1">
            <label htmlFor="input-rejectReason" className="text-sm font-medium">
              {t("businessDepartment.unitReport.rejectionReason")}{" "}
              <span className="text-destructive">*</span>
            </label>
            <TextArea
              id="input-rejectReason"
              name="rejectionReason"
              dir="auto"
              rows={4}
              value={rejectionReason}
              onChange={(e) => {
                setRejectionReason(e.target.value);
                setRejectionError(null);
                setRejectionErrorCode(null);
              }}
              placeholder={t("businessDepartment.unitReport.rejectionReasonPlaceholder")}
            />
            {rejectionError ? (
              <p
                id="alert-unitReportRejectionError"
                className="text-xs text-destructive"
                role="alert"
                data-error-code={rejectionErrorCode || undefined}
              >
                {rejectionError}
                {rejectionErrorCode ? (
                  <span className="font-mono text-[11px] opacity-75 ms-1">
                    ({rejectionErrorCode})
                  </span>
                ) : null}
              </p>
            ) : null}
          </div>
          <div className="flex justify-end gap-2">
            <Button
              id="button-cancelRejectUnitReport"
              variant="ghost"
              type="button"
              onClick={() => setRejectModalOpen(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              id="button-confirmRejectUnitReport"
              variant="destructive"
              type="button"
              disabled={rejectMutation.isPending}
              onClick={() => void handleConfirmReject()}
            >
              {rejectMutation.isPending
                ? t("common.loading")
                : t("businessDepartment.unitReport.actionReject")}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={historyModalOpen}
        onOpenChange={setHistoryModalOpen}
        title={t("businessDepartment.unitReport.historyTitle")}
        idBase="unitReportHistory"
      >
        <div className="p-4 space-y-5 max-h-[70vh] overflow-y-auto">
          {historyQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
          ) : historyQuery.error ? (
            <p className="text-sm text-destructive">{formatError(historyQuery.error)}</p>
          ) : (
            <>
              <section className="space-y-2">
                <h4 className="text-sm font-semibold">
                  {t("businessDepartment.unitReport.version")}
                </h4>
                <div className="overflow-x-auto rounded-md border border-border">
                  <table className="w-full text-start text-xs">
                    <caption className="sr-only">
                      {t("businessDepartment.unitReport.historyTitle")}
                    </caption>
                    <thead>
                      <tr className="border-b bg-muted/40 text-muted-foreground">
                        <th className="p-2 text-start">
                          {t("businessDepartment.unitReport.version")}
                        </th>
                        <th className="p-2 text-start">{t("common.status")}</th>
                        <th className="p-2 text-start">
                          {t("businessDepartment.unitReport.lastChange")}
                        </th>
                        <th className="p-2 text-start">
                          {t("businessDepartment.unitReport.preparer")}
                        </th>
                        <th className="p-2 text-start">PDF</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyQuery.data?.versions?.map((ver) => (
                        <tr key={ver.id} className="border-b last:border-b-0">
                          <td className="p-2 font-mono">v{ver.version_number}</td>
                          <td className="p-2">
                            <Badge
                              variant={statusToVariant(ver.status)}
                              label={t(statusToLabelKey(ver.status))}
                            />
                          </td>
                          <td className="p-2">
                            <time dateTime={ver.created_at}>
                              {formatDateTime(ver.created_at)}
                            </time>
                          </td>
                          <td className="p-2">
                            {ver.is_current ? (
                              <span className="font-semibold text-primary">
                                {t("status.active")}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="p-2">
                            {!ver.is_deleted ? (
                              <Button size="sm" type="button" variant="outline" disabled={downloadingPdf}
                                onClick={() => void handleExportPdf(ver.id)}>
                                {t("dailyReports.referenceHeader.unitPdf")}
                              </Button>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-semibold">
                  {t("businessDepartment.unitReport.events")}
                </h4>
                <div className="overflow-x-auto rounded-md border border-border">
                  <table className="w-full text-start text-xs">
                    <caption className="sr-only">
                      {t("businessDepartment.unitReport.events")}
                    </caption>
                    <thead>
                      <tr className="border-b bg-muted/40 text-muted-foreground">
                        <th className="p-2 text-start">
                          {t("businessDepartment.unitReport.event")}
                        </th>
                        <th className="p-2 text-start">
                          {t("businessDepartment.unitReport.actor")}
                        </th>
                        <th className="p-2 text-start">
                          {t("businessDepartment.unitReport.time")}
                        </th>
                        <th className="p-2 text-start">
                          {t("businessDepartment.unitReport.reason")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyQuery.data?.events?.map((ev, idx) => (
                        <tr key={idx} className="border-b last:border-b-0">
                          <td className="p-2 font-mono">
                            {ev.event_type} ({ev.from_status} → {ev.to_status})
                          </td>
                          <td className="p-2">{ev.actor?.display_name || "—"}</td>
                          <td className="p-2">
                            <time dateTime={ev.occurred_at}>
                              {formatDateTime(ev.occurred_at)}
                            </time>
                          </td>
                          <td className="p-2" dir="auto">
                            {ev.reason || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {report?.capabilities?.can_correct ? (
                <div className="flex justify-end pt-2 border-t border-border">
                  <Button
                    id="button-correctUnitReportModal"
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={correctMutation.isPending}
                    onClick={async () => {
                      await handleCorrect();
                      setHistoryModalOpen(false);
                    }}
                  >
                    {correctMutation.isPending
                      ? t("common.loading")
                      : t("businessDepartment.unitReport.actionCorrect")}
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </Modal>
    </section>
  );
}

function LocalDraftList({
  businessId,
  unit,
  activeDate,
  onOpen,
}: {
  businessId: string;
  unit: CanonicalUnit;
  activeDate: string;
  onOpen: (date: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [drafts, setDrafts] = useState<LocalReportSnapshot[]>([]);

  useEffect(() => {
    let cancelled = false;
    const actorId = getStoredActorId() ?? "";
    void getLocalSnapshotsByProject(businessId, actorId || undefined)
      .then((rows) => {
        if (cancelled) return;
        setDrafts(rows.filter((row) => row.unit === unit));
      })
      .catch(() => {
        if (!cancelled) setDrafts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [businessId, unit, activeDate]);

  if (drafts.length === 0) return null;

  return (
    <nav aria-label={t("offline.localDrafts", "Local drafts")} data-testid="local-draft-list">
      <ul className="flex flex-wrap gap-2">
        {drafts.map((draft) => (
          <li key={draft.local_report_id}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid={`local-draft-${draft.report_date}`}
              className="h-auto px-2 py-1 text-sm font-normal"
              aria-current={draft.report_date === activeDate ? "date" : undefined}
              onClick={() => onOpen(draft.report_date)}
            >
              {draft.report_date}
            </Button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
