import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, History, Lock, Send, XCircle } from "lucide-react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  type DailyReportDetail,
  type ReportStatus,
  cancelCorrectionRequest,
  fetchCorrectionRequests,
  fetchReportVersions,
  openCorrectionRequest,
  STATUS_BADGE,
  STATUS_LABELS,
} from "@/app/lib/api/daily-reports";
import { formatLocaleDateTime } from "@/app/lib/jalali-utils";
import { useToast } from "@/components/ui/toast";

interface Props {
  projectId: string;
  report: DailyReportDetail;
  canApprove: boolean;
  canEdit?: boolean;
  busy?: boolean;
  onSubmit: () => void;
  onReview: () => void;
  onApprove: () => void;
  onReject: (reason: string) => void;
}

export function ApprovalStatusBar({
  projectId,
  report,
  canApprove,
  canEdit,
  busy,
  onSubmit,
  onReview,
  onApprove,
  onReject,
}: Props) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [correcting, setCorrecting] = useState(false);
  const [correctionReason, setCorrectionReason] = useState("");
  const [correctionBusy, setCorrectionBusy] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [confirmingCancellation, setConfirmingCancellation] = useState(false);
  const [cancellingCorrection, setCancellingCorrection] = useState(false);
  const [isCancelled, setIsCancelled] = useState(false);
  const toast = useToast();
  const navigate = useNavigate();
  const status = report.status;
  const locked = report.is_locked || status === "approved";

  const getStatusLabel = (s: ReportStatus) => {
    return t(`status.${s}`, STATUS_LABELS[s] ?? s);
  };

  const versions = useQuery({
    queryKey: ["daily-report-versions", projectId, report.report_id],
    queryFn: () => fetchReportVersions(projectId, report.report_id),
    enabled: showVersions && Boolean(projectId && report.report_id),
  });
  const correctionRequests = useQuery({
    queryKey: ["daily-report-correction-requests", projectId, report.report_id],
    queryFn: () => fetchCorrectionRequests(projectId, report.report_id),
    enabled: Boolean(projectId && report.report_id && (report.version_number ?? 1) > 1 && !isCancelled),
  });
  const openCorrection = correctionRequests.data?.find(
    (item) =>
      item.result_report_id === report.report_id &&
      (item.status === "draft" || item.status === "submitted"),
  );

  const workflowSteps = [
    {
      key: "draft",
      label: getStatusLabel("draft"),
      done: status === "submitted" || status === "under_review" || status === "approved",
      active: status === "draft" || status === "rejected",
      isRejected: false,
    },
    {
      key: "submitted",
      label: getStatusLabel("submitted"),
      done: status === "under_review" || status === "approved",
      active: status === "submitted",
      isRejected: false,
    },
    {
      key: "under_review",
      label: getStatusLabel("under_review"),
      done: status === "approved",
      active: status === "under_review",
      isRejected: false,
    },
    {
      key: "final",
      label: status === "rejected" ? getStatusLabel("rejected") : getStatusLabel("approved"),
      done: status === "approved",
      active: status === "approved" || status === "rejected",
      isRejected: status === "rejected",
    },
  ];

  return (
    <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm" data-testid="approval-status-bar">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 bg-muted/20 px-3.5 py-3 sm:px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
          <ol className="scrollbar-none flex max-w-full items-center gap-1.5 overflow-x-auto text-xs font-medium sm:flex-wrap sm:gap-2">
            {workflowSteps.map((step, idx) => (
              <li key={step.key} className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                {idx > 0 ? <span className="hidden h-px w-4 bg-border sm:block" aria-hidden="true" /> : null}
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
          <Badge
            variant={STATUS_BADGE[status]}
            label={getStatusLabel(status)}
            data-testid="report-status-badge"
          />
          {locked ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              <Lock className="size-3" />
              {t("dailyReports.lockedTag")}
            </span>
          ) : null}
          {report.version_number && report.version_number > 1 ? (
            <span className="rounded-md border border-border/60 bg-background px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
              {t("dailyReports.version", { number: report.version_number })}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 [&_button]:min-h-10 sm:[&_button]:min-h-8">
          {canEdit && !locked && report.is_current !== false && (status === "draft" || status === "rejected") ? (
            <Button
              type="button"
              size="sm"
              variant="default"
              disabled={busy}
              onClick={onSubmit}
              data-testid="report-submit-btn"
            >
              <Send className="size-4" />
              {t("dailyReports.submitForApproval")}
            </Button>
          ) : null}
          {canApprove && status === "submitted" ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={onReview}
              data-testid="report-review-btn"
            >
              <Clock className="size-4" />
              {t("dailyReports.startReview")}
            </Button>
          ) : null}
          {canApprove && (status === "submitted" || status === "under_review") ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="success"
                disabled={busy}
                onClick={onApprove}
                data-testid="report-approve-btn"
              >
                <CheckCircle2 className="size-4" />
                {t("dailyReports.lockApprove")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={busy}
                onClick={() => setRejecting((v) => !v)}
                data-testid="report-reject-btn"
              >
                <XCircle className="size-4" />
                {t("dailyReports.reject")}
              </Button>
            </>
          ) : null}
          {locked && canEdit && report.is_current !== false ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || correctionBusy}
              onClick={() => setCorrecting((v) => !v)}
              data-testid="report-correction-btn"
            >
              {t("dailyReports.requestCorrection")}
            </Button>
          ) : null}
          {canEdit && report.status === "draft" && report.is_current !== false && openCorrection ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={cancellingCorrection}
              onClick={() => setConfirmingCancellation(true)}
              data-testid="report-correction-cancel-btn"
              className="border-danger-300 text-danger-700 hover:border-danger-400 hover:bg-danger-50 hover:text-danger-800 dark:border-danger-700 dark:text-danger-300 dark:hover:bg-danger-950/40"
            >
              {t("dailyReports.cancelCorrection")}
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setShowVersions((v) => !v)}
            data-testid="report-versions-btn"
          >
            <History className="size-4" />
            {t("dailyReports.versions")}
          </Button>
        </div>
      </div>

      {rejecting ? (
        <div className="space-y-2 rounded-lg border border-danger-300 bg-danger-50 p-3 dark:bg-danger-950/30">
          <textarea
            className="min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
            placeholder={t("dailyReports.rejectReasonPlaceholder")}
            value={reason}
            data-testid="report-reject-reason"
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setRejecting(false)}
            >
              {t("dailyReports.cancel")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={reason.trim().length < 10 || busy}
              onClick={() => onReject(reason.trim())}
              data-testid="report-reject-confirm-btn"
            >
              {t("dailyReports.submitReject")}
            </Button>
          </div>
        </div>
      ) : null}

      {correcting ? (
        <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
          <textarea
            className="min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
            placeholder={t("dailyReports.correctionReasonPlaceholder")}
            value={correctionReason}
            data-testid="report-correction-reason"
            onChange={(e) => setCorrectionReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setCorrecting(false)}
            >
              {t("dailyReports.cancel")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="default"
              disabled={correctionReason.trim().length < 10 || correctionBusy}
              data-testid="report-correction-confirm-btn"
              onClick={async () => {
                setCorrectionBusy(true);
                try {
                  const corr = await openCorrectionRequest(
                    projectId,
                    report.report_id,
                    correctionReason.trim(),
                  );
                  toast.success(t("dailyReports.correctionDraftCreated"));
                  if (corr.result_report_id) {
                    navigate(`/projects/${projectId}/daily-reports/${corr.result_report_id}/${report.is_auto_summary ? "view" : "edit"}`);
                  }
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : t("dailyReports.correctionRequestError"));
                } finally {
                  setCorrectionBusy(false);
                }
              }}
            >
              {t("dailyReports.submitCorrectionRequest")}
            </Button>
          </div>
        </div>
      ) : null}

      {openCorrection ? (
        <Dialog open={confirmingCancellation} onOpenChange={setConfirmingCancellation}>
          <DialogContent
            data-testid="report-correction-cancel-confirmation"
            className="sm:max-w-md"
          >
            <DialogHeader>
              <DialogTitle>{t("dailyReports.cancelCorrectionDialogTitle")}</DialogTitle>
              <DialogDescription>
                {t("dailyReports.cancelCorrectionDialogDesc")}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="flex justify-end gap-2 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmingCancellation(false)}
              >
                {t("dailyReports.cancel")}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={cancellingCorrection}
                data-testid="report-correction-cancel-confirm-btn"
                onClick={async () => {
                  setCancellingCorrection(true);
                  setIsCancelled(true);
                  try {
                    void queryClient.cancelQueries({ queryKey: ["daily-report-correction-requests", projectId, report.report_id] });
                    const cancelled = await cancelCorrectionRequest(projectId, openCorrection.id);
                    navigate(`/projects/${projectId}/daily-reports/${cancelled.source_report_id}/view`);
                    void queryClient.cancelQueries({ queryKey: ["daily-report", projectId, report.report_id] });
                    void queryClient.cancelQueries({ queryKey: ["daily-report-correction-requests", projectId, report.report_id] });
                    void queryClient.cancelQueries({ queryKey: ["daily-report-versions", projectId, report.report_id] });
                    void queryClient.invalidateQueries({ queryKey: ["daily-report", projectId, cancelled.source_report_id] });
                    void queryClient.invalidateQueries({ queryKey: ["daily-report-correction-requests", projectId, cancelled.source_report_id] });
                    void queryClient.invalidateQueries({ queryKey: ["daily-report-versions", projectId, cancelled.source_report_id] });
                    void queryClient.invalidateQueries({ queryKey: ["daily-reports", projectId] });
                    toast.success(t("dailyReports.correctionCancelledSuccess"));
                  } catch (err) {
                    setIsCancelled(false);
                    toast.error(err instanceof Error ? err.message : t("dailyReports.correctionCancelError"));
                  } finally {
                    setCancellingCorrection(false);
                    setConfirmingCancellation(false);
                  }
                }}
              >
                {t("dailyReports.confirmCancelCorrection")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {status === "rejected" && report.rejection_reason ? (
        <p className="rounded-md bg-danger-50 p-2 text-sm text-danger-800 dark:bg-danger-950/30 dark:text-danger-200">
          {t("dailyReports.rejectionReasonLabel", { reason: report.rejection_reason })}
        </p>
      ) : null}

      {showVersions ? (
        <div
          className="space-y-2 rounded-lg border border-border bg-muted/20 p-3 text-sm"
          data-testid="report-versions-panel"
        >
          <p className="font-medium">{t("dailyReports.versionHistoryTitle")}</p>
          {versions.isLoading ? (
            <p className="text-muted-foreground">{t("dailyReports.loading")}</p>
          ) : versions.isError ? (
            <p className="text-danger-700">{t("dailyReports.errorLoadingVersions")}</p>
          ) : (versions.data?.length ?? 0) === 0 ? (
            <p className="text-muted-foreground">{t("dailyReports.noVersionsRecorded")}</p>
          ) : (
            <ul className="space-y-2">
              {versions.data!.map((v) => {
                const isActive = v.report_id === report.report_id;
                return (
                  <li
                    key={v.report_id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-border/60 bg-card p-2"
                  >
                    <div className="flex flex-wrap items-center gap-2 [&_button]:min-h-10 sm:[&_button]:min-h-8">
                      <span className="font-medium">
                        {t("dailyReports.version", { number: v.version_number })}
                      </span>
                      <Badge
                        variant={STATUS_BADGE[v.status]}
                        label={getStatusLabel(v.status)}
                        data-testid={`version-status-badge-${v.version_number}`}
                      />
                      {v.is_current ? (
                        <Badge
                          variant="info"
                          label={t("dailyReports.currentVersionTag")}
                          data-testid={`version-current-badge-${v.version_number}`}
                        />
                      ) : null}
                      {v.is_locked ? (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <Lock className="size-3" />
                          {t("dailyReports.lockedTag")}
                        </span>
                      ) : null}
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {v.modifier_name ?? t("dailyReports.unknownModifier")}
                      {" · "}
                      {v.version_number === 1
                        ? t("dailyReports.initialSubmission")
                        : v.correction_reason
                          ? t("dailyReports.correctionReasonLabel", { reason: v.correction_reason })
                          : t("dailyReports.noCorrectionReason")}
                      {` · ${
                        v.approved_at
                          ? t("dailyReports.approvalDateLabel", {
                              date: formatLocaleDateTime(v.approved_at, i18n.language),
                            })
                          : t("dailyReports.approvalDateUnavailable", "تأیید: ثبت‌نشده")
                      }`}
                    </span>
                    {isActive ? (
                      <span className="text-xs font-medium text-muted-foreground">
                        {t("dailyReports.currentVersionBadge")}
                      </span>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        data-testid={`report-version-open-${v.version_number}`}
                        onClick={() =>
                          navigate(
                            `/projects/${projectId}/daily-reports/${v.report_id}/${
                              report.is_auto_summary || v.is_locked || v.status === "approved" ? "view" : "edit"
                            }`,
                          )
                        }
                      >
                        {t("dailyReports.viewVersion")}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 px-5 py-3 text-xs text-muted-foreground sm:grid-cols-3 lg:grid-cols-5">
        <div className="space-y-0.5">
          <span className="block text-[11px] opacity-80">تاریخ گزارش</span>
          <span className="font-semibold tabular-nums text-foreground">{report.report_date}</span>
        </div>
        {report.created_at ? (
          <div className="space-y-0.5">
            <span className="block text-[11px] opacity-80">زمان ثبت</span>
            <span className="font-medium tabular-nums text-foreground" dir="ltr">
              {formatLocaleDateTime(report.created_at, i18n.language)}
            </span>
          </div>
        ) : null}
        {report.submitted_at ? (
          <div className="space-y-0.5">
            <span className="block text-[11px] opacity-80">ارسال</span>
            <span className="font-medium tabular-nums text-foreground">
              {report.submitted_by_name ? `${report.submitted_by_name} · ` : ""}
              <span dir="ltr">{formatLocaleDateTime(report.submitted_at, i18n.language)}</span>
            </span>
          </div>
        ) : null}
        {report.reviewed_at ? (
          <div className="space-y-0.5">
            <span className="block text-[11px] opacity-80">بررسی</span>
            <span className="font-medium tabular-nums text-foreground">
              {report.reviewed_by_name ? `${report.reviewed_by_name} · ` : ""}
              <span dir="ltr">{formatLocaleDateTime(report.reviewed_at, i18n.language)}</span>
            </span>
          </div>
        ) : null}
        {report.approved_at ? (
          <div className="space-y-0.5">
            <span className="block text-[11px] opacity-80">تأیید و قفل</span>
            <span className="font-semibold tabular-nums text-success-700 dark:text-success-400">
              {report.approved_by_name ? `${report.approved_by_name} · ` : ""}
              <span dir="ltr">{formatLocaleDateTime(report.approved_at, i18n.language)}</span>
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
