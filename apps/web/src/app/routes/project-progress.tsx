import { useTranslation } from "react-i18next";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Banknote,
  Calculator,
  Clock3,
  Coins,
  Gauge,
  RefreshCw,
  Scale,
  TrendingUp,
} from "lucide-react";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
import { ProjectProvider, useActiveProjectPermission, usePermission, useProject } from "@/app/contexts/project-context";
import { ApiRequestError } from "@/app/lib/api-client";
import {
  evmIndexValue,
  evmIsNotComputable,
  evmIsUnregistered,
  evmMeasureAmount,
  fetchActivityProgress,
  fetchEvmByCbs,
  fetchEvmByPhase,
  fetchProgressHistory,
  fetchProgressKpis,
  fetchProgressSnapshot,
  fetchSCurve,
} from "@/app/lib/api/progress";
import { isoToJalali } from "@/app/lib/jalali-utils";
import { JalaliDateRangePicker } from "@/components/form/JalaliDateRangePicker";
import { Breadcrumb, LoadingSkeleton, PageHeader } from "@/components/layout/page-header";
import { AccessDenied, NotFoundState } from "@/components/layout/empty-state";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { ActivityProgressTable } from "@/components/progress/ActivityProgressTable";
import { EvmCbsTable, EvmPhaseTable } from "@/components/progress/EvmSliceTable";
import { KPICard } from "@/components/progress/KPICard";
import { ManualProgressDrawer } from "@/components/progress/ManualProgressDrawer";
import { MeasurementEditor } from "@/components/progress/MeasurementEditor";
import { PeriodReportsPanel } from "@/components/progress/PeriodReportsPanel";
import { ProgressHistoryTable } from "@/components/progress/ProgressHistoryTable";
import { ReconciledProgressCard } from "@/components/progress/ReconciledProgressCard";
import { SCurveChart } from "@/components/progress/SCurveChart";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/sprint-button";
import { WbsEmptyBanner } from "@/components/wbs/wbs-empty-banner";
import { fetchEconomicForecast, formatFaAmount } from "@/app/lib/api/economic";
import { PATHS } from "@/app/routeVars";

type Interval = "daily" | "weekly" | "monthly";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function todayTehranIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function tehranDateOffsetIso(daysDelta: number): string {
  const today = todayTehranIso();
  const [year, month, day] = today.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + daysDelta));
  return utc.toISOString().slice(0, 10);
}

function ProgressPageContent() {
  const { t } = useTranslation();

  const { projectId, project, isLoading: projectLoading } = useProject();
  const { has } = usePermission(projectId);
  const { has: hasActivePermission } = useActiveProjectPermission(projectId);
  const canView = has("view_dashboard");
  const canEdit = hasActivePermission("edit_activities");
  const canApprove = hasActivePermission("approve_reports");
  const canApproveMeasurement = hasActivePermission("approve_measurement");
  const qc = useQueryClient();

  const [search, setSearchParams] = useSearchParams();
  const { state } = useLocation();
  const linkedActivity = search.get("measurement_activity") ?? "";
  const measurementActivityId = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(linkedActivity)
    ? linkedActivity
    : undefined;
  const measurementReturnTo =
    typeof state?.measurementReturnTo === "string" &&
    state.measurementReturnTo.startsWith(`/${PATHS.PROJECT}/${projectId}/`)
      ? state.measurementReturnTo
      : undefined;
  const urlAsOf = (search.get("as_of") ?? "").trim();
  const [dateRange, setDateRange] = useState({
    from: "",
    to: ISO_DATE_RE.test(urlAsOf) ? urlAsOf : "",
  });
  const [interval, setInterval] = useState<Interval>("daily");
  const [forceRefresh, setForceRefresh] = useState(false);
  const [behindOnly, setBehindOnly] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  useEffect(() => {
    if (ISO_DATE_RE.test(urlAsOf)) {
      setDateRange((prev) => (prev.to === urlAsOf ? prev : { ...prev, to: urlAsOf }));
    } else if (!urlAsOf) {
      setDateRange((prev) => (prev.to === "" ? prev : { ...prev, to: "" }));
    }
  }, [urlAsOf]);

  const handleDateRangeChange = (next: { from: string; to: string }) => {
    setDateRange(next);
    setSearchParams(
      (prev) => {
        const updated = new URLSearchParams(prev);
        if (next.to && ISO_DATE_RE.test(next.to)) {
          updated.set("as_of", next.to);
        } else if (!next.from && !next.to) {
          updated.delete("as_of");
        }
        return updated;
      },
      { replace: true },
    );
  };

  const todayTehran = todayTehranIso();
  const effectiveFrom = dateRange.from || project?.start_date || todayTehran;
  const effectiveTo = dateRange.to || todayTehran;
  const snapshotAsOf = dateRange.to || (urlAsOf || undefined);

  const {
    data: snapshot,
    isLoading: snapshotLoading,
    isError: snapshotError,
    error: snapshotErrorObj,
    refetch: refetchSnapshot,
  } = useQuery({
    queryKey: ["progress-snapshot", projectId, snapshotAsOf ?? todayTehran],
    queryFn: () => fetchProgressSnapshot(projectId, snapshotAsOf, true),
    enabled: canView && Boolean(projectId),
    retry: (failureCount, err) => {
      if (err instanceof ApiRequestError && err.status >= 400 && err.status < 500) {
        return false;
      }
      return failureCount < 2;
    },
  });

  const isInvalidDateError =
    snapshotError &&
    snapshotErrorObj instanceof ApiRequestError &&
    (snapshotErrorObj.code === "invalid_report_date" || snapshotErrorObj.status === 400);

  const { data: kpis } = useQuery({
    queryKey: ["progress-kpis", projectId],
    queryFn: () => fetchProgressKpis(projectId),
    enabled: canView && Boolean(projectId),
  });

  const { data: evmByPhase } = useQuery({
    queryKey: ["progress-evm-phase", projectId],
    queryFn: () => fetchEvmByPhase(projectId),
    enabled: canView && Boolean(projectId),
  });

  const { data: evmByCbs } = useQuery({
    queryKey: ["progress-evm-cbs", projectId],
    queryFn: () => fetchEvmByCbs(projectId),
    enabled: canView && Boolean(projectId),
  });

  const { data: economicForecast } = useQuery({
    queryKey: ["economic-forecast", projectId],
    queryFn: () => fetchEconomicForecast(projectId),
    enabled: canView && Boolean(projectId),
  });

  const { data: sCurve, isLoading: curveLoading, isFetching: curveFetching } = useQuery({
    queryKey: ["progress-s-curve", projectId, effectiveFrom, effectiveTo, interval, forceRefresh],
    queryFn: () =>
      fetchSCurve(projectId, {
        date_from: effectiveFrom,
        date_to: effectiveTo,
        interval,
        force_refresh: forceRefresh,
      }),
    enabled: canView && Boolean(projectId),
  });

  useEffect(() => {
    if (!curveFetching && forceRefresh) setForceRefresh(false);
  }, [curveFetching, forceRefresh]);

  const { data: activityRows = [] } = useQuery({
    queryKey: ["progress-activities", projectId, behindOnly, effectiveFrom, effectiveTo],
    queryFn: () =>
      fetchActivityProgress(projectId, {
        is_behind: behindOnly || undefined,
        period_start: effectiveFrom,
        period_end: effectiveTo,
      }),
    enabled: canView && Boolean(projectId),
  });

  const { data: history = [] } = useQuery({
    queryKey: ["progress-history", projectId],
    queryFn: () => fetchProgressHistory(projectId),
    enabled: canView && Boolean(projectId),
  });

  const variance = snapshot?.schedule_variance_pct ?? 0;
  const spi =
    snapshot?.spi ??
    evmIndexValue(kpis?.spi, kpis?.spi_legacy) ??
    null;
  const cpi = evmIndexValue(kpis?.cpi, kpis?.cpi_legacy);
  const eac = evmIndexValue(kpis?.eac, kpis?.eac_legacy);
  const etc = evmIndexValue(kpis?.etc, kpis?.etc_legacy);
  const vac = evmIndexValue(kpis?.vac, kpis?.vac_legacy);
  const pvAmount = evmMeasureAmount(kpis?.pv) ?? kpis?.pv_legacy ?? null;
  const evAmount = evmMeasureAmount(kpis?.ev) ?? kpis?.ev_legacy ?? null;
  const acAmount = evmMeasureAmount(kpis?.ac) ?? kpis?.ac_legacy ?? null;
  const notComputableLabel = t("progress.evm.notComputable");
  const unregisteredLabel = t("progress.evm.unregistered");
  const fmtMoneyOrStatus = (amount: number | null, unregistered: boolean) => {
    if (unregistered) return unregisteredLabel;
    if (amount == null) return notComputableLabel;
    return formatFaAmount(amount);
  };
  const fmtIndexOrStatus = (value: number | null, notComputable: boolean, digits = 2) => {
    if (notComputable || value == null) return notComputableLabel;
    return value.toFixed(digits);
  };

  const quickRanges = useMemo(
    () => [
      {
        label: t("progress.reconciliation.quickRangeThisMonth", "این ماه"),
        from: `${todayTehran.slice(0, 7)}-01`,
        to: todayTehran,
      },
      {
        label: t("progress.reconciliation.quickRangeLastQuarter", "سه ماه اخیر"),
        from: tehranDateOffsetIso(-90),
        to: todayTehran,
      },
      {
        label: t("progress.reconciliation.quickRangeFromStart", "از ابتدا"),
        from: project?.start_date || todayTehran,
        to: todayTehran,
      },
    ],
    [project?.start_date, todayTehran, t],
  );

  const { startTour } = useProductTour({
    tourId: "project-progress",
    steps: [
      {
        element: "[data-tour='progress-kpi-grid']",
        popover: {
          title: t("tour.projectProgress.kpiTitle"),
          description: t("tour.projectProgress.kpiDesc"),
          side: "bottom",
        },
      },
      {
        element: "[data-tour='progress-activities']",
        popover: {
          title: t("tour.projectProgress.activitiesTitle"),
          description: t("tour.projectProgress.activitiesDesc"),
          side: "top",
        },
      },
      {
        element: "[data-tour='measurement-editor']",
        popover: {
          title: t("tour.projectProgress.measurementTitle"),
          description: t("tour.projectProgress.measurementDesc"),
          side: "top",
        },
      },
      {
        element: "[data-tour='progress-period-reports']",
        popover: {
          title: t("tour.projectProgress.periodTitle"),
          description: t("tour.projectProgress.periodDesc"),
          side: "top",
        },
      },
    ],
  });

  if (projectLoading || snapshotLoading) return <LoadingSkeleton rows={10} />;
  if (!project) return <NotFoundState title={t("common.projectNotFound")} />;
  if (snapshotError && !isInvalidDateError) {
    return <QueryErrorState error={snapshotErrorObj} onRetry={() => void refetchSnapshot()} />;
  }

  if (!canView) {
    return (
      <AccessDenied
        title={t("common.accessDenied")}
        description={t("pages.progress.accessDeniedDescription", {
          defaultValue: "نقش شما مجوز مشاهده داشبورد را ندارد.",
        })}
      />
    );
  }

  return (
    <div className="space-y-8">
      <PageHeader
        accent="brand"
        icon={<TrendingUp />}
        title={t("pages.progress.title")}
        subtitle={project.project_name}
        actions={
          <>
            <ProductTourButton onClick={startTour} />
            {canEdit ? (
              <Button variant="secondary" size="sm" onClick={() => setManualOpen(true)} data-testid="progress-manual-btn">
                ثبت پیشرفت دستی
              </Button>
            ) : null}
          </>
        }
      />

      <WbsEmptyBanner projectId={projectId} />

      {kpis && kpis.validity && kpis.validity !== "valid" ? (
        <Alert variant="warning" data-testid="evm-validity-banner" role="status">
          <AlertTriangle aria-hidden="true" />
          <AlertDescription>
            {kpis.warnings?.includes("baseline_not_locked")
              ? t("progress.evm.baselineNotLocked")
              : kpis.warnings?.includes("budget_baseline_not_approved") ||
                  kpis.warnings?.includes("budget_baseline_not_control")
                ? t("progress.evm.budgetBaselineInvalid")
                : t("progress.evm.partialValidity")}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="velora-surface flex flex-wrap items-end gap-3 p-4">
        <div className="min-w-[260px] flex-1">
          <JalaliDateRangePicker
            name="progress_range"
            label={t("progress.reconciliation.dateRangeLabel", "بازه تاریخ")}
            value={dateRange}
            onChange={handleDateRangeChange}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {quickRanges.map((r) => (
            <Button
              key={r.label}
              variant="secondary"
              size="sm"
              onClick={() => handleDateRangeChange({ from: r.from, to: r.to })}
            >
              {r.label}
            </Button>
          ))}
        </div>
      </div>

      {isInvalidDateError ? (
        <Alert variant="destructive" data-testid="progress-invalid-date-alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>
            {(snapshotErrorObj instanceof ApiRequestError && snapshotErrorObj.message) ||
              t("progress.reconciliation.invalidDate")}
          </AlertDescription>
          <AlertAction>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => handleDateRangeChange({ from: dateRange.from, to: todayTehran })}
            >
              {t("progress.reconciliation.resetToToday")}
            </Button>
          </AlertAction>
        </Alert>
      ) : null}

      {snapshot?.reconciliation ? (
        <ReconciledProgressCard
          projectId={projectId}
          reconciliation={snapshot.reconciliation}
          canEditWeights={Boolean(snapshot.can_edit_progress_weights)}
          onWeightsSaved={() => qc.invalidateQueries({ queryKey: ["progress-snapshot", projectId] })}
        />
      ) : null}

      <div
        className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
        data-testid="progress-kpi-grid"
        data-tour="progress-kpi-grid"
      >
        <KPICard
          tone={variance < -5 ? "danger" : variance < 0 ? "warning" : "success"}
          icon={<TrendingUp />}
          title={t("progress.reconciliation.trackedProgress")}
          value={`${(snapshot?.actual_progress_pct ?? 0).toFixed(1)}٪`}
          progress={{
            actual: snapshot?.actual_progress_pct ?? 0,
            planned: snapshot?.planned_progress_pct ?? undefined,
          }}
          subtitle={`برنامه: ${(snapshot?.planned_progress_pct ?? 0).toFixed(1)}٪`}
          trend={
            variance !== 0
              ? {
                  label: `${variance > 0 ? "↑" : "↓"} ${Math.abs(variance).toFixed(1)}٪ ${variance < 0 ? "تأخیر" : "جلوتر"}`,
                  positive: variance > 0,
                }
              : null
          }
        />
        <KPICard
          tone="brand"
          icon={<Activity />}
          title="PV"
          value={fmtMoneyOrStatus(pvAmount, evmIsUnregistered(kpis?.pv))}
        />
        <KPICard
          tone="success"
          icon={<Banknote />}
          title="EV"
          value={fmtMoneyOrStatus(evAmount, evmIsUnregistered(kpis?.ev))}
          footer={evmIsUnregistered(kpis?.ev) ? t("progress.evm.evUnregisteredHint") : undefined}
        />
        <KPICard
          tone="safety"
          icon={<Coins />}
          title="AC"
          value={fmtMoneyOrStatus(acAmount, evmIsUnregistered(kpis?.ac))}
        />
        <KPICard
          tone={spi != null && spi < 1 ? "warning" : "brand"}
          icon={<Clock3 />}
          title="SPI (شاخص عملکرد زمانی)"
          value={fmtIndexOrStatus(spi, evmIsNotComputable(kpis?.spi) && snapshot?.spi == null)}
          footer={
            spi != null && spi < 1 && !evmIsNotComputable(kpis?.spi)
              ? "SPI < 1 یعنی پروژه از برنامه عقب است"
              : undefined
          }
        />
        <KPICard
          tone={cpi != null && cpi < 1 ? "danger" : "success"}
          icon={<Gauge />}
          title="CPI (شاخص عملکرد هزینه‌ای)"
          value={fmtIndexOrStatus(cpi, evmIsNotComputable(kpis?.cpi))}
          footer={evmIsUnregistered(kpis?.ac) ? t("progress.evm.costUnavailable") : undefined}
        />
        <KPICard
          tone="info"
          icon={<Calculator />}
          title="EAC (برآورد هزینه تکمیل)"
          value={
            evmIsNotComputable(kpis?.eac) || eac == null
              ? notComputableLabel
              : formatFaAmount(eac)
          }
        />
        <KPICard
          tone="info"
          icon={<Coins />}
          title="ETC (باقی‌مانده تکمیل)"
          value={
            economicForecast?.etc_to_complete != null
              ? formatFaAmount(economicForecast.etc_to_complete)
              : evmIsNotComputable(kpis?.etc) || etc == null
                ? notComputableLabel
                : formatFaAmount(etc)
          }
          footer={
            <Link
              className="font-medium text-primary underline underline-offset-4"
              to={`/projects/${projectId}/${PATHS.PROJECT_ECONOMIC}`}
            >
              تحلیل اقتصادی
            </Link>
          }
        />
        <KPICard
          tone="brand"
          icon={<Scale />}
          title="VAC (انحراف تکمیل)"
          value={
            economicForecast?.vac != null
              ? formatFaAmount(economicForecast.vac)
              : evmIsNotComputable(kpis?.vac) || vac == null
                ? notComputableLabel
                : formatFaAmount(vac)
          }
        />
        <KPICard
          tone="safety"
          icon={<TrendingUp />}
          title="EAC (تعدیل تورم)"
          value={
            economicForecast?.eac_inflation_adjusted != null
              ? formatFaAmount(economicForecast.eac_inflation_adjusted)
              : "—"
          }
          footer={
            economicForecast?.inflation_factor != null ? (
              <>ضریب تورم: {economicForecast.inflation_factor.toFixed(2)}</>
            ) : (
              <Link
                className="font-medium text-primary underline underline-offset-4"
                to={`/projects/${projectId}/${PATHS.PROJECT_ECONOMIC}`}
              >
                تحلیل اقتصادی
              </Link>
            )
          }
        />
      </div>

      <section className="velora-surface space-y-3 p-4 sm:p-5">
        <h2 className="text-section-title">{t("progress.evm.byPhase")}</h2>
        <EvmPhaseTable rows={evmByPhase?.phases ?? []} />
      </section>

      <section className="velora-surface space-y-3 p-4 sm:p-5">
        <h2 className="text-section-title">{t("progress.evm.byCbs")}</h2>
        <EvmCbsTable rows={evmByCbs?.nodes ?? []} />
      </section>

      <section
        className="velora-surface relative overflow-hidden space-y-3 p-4 sm:p-5"
        data-testid="progress-s-curve"
      >
        <span aria-hidden="true" className="velora-structural-rule absolute inset-x-0 top-0" />
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <h2 className="text-section-title">منحنی S</h2>
          <div className="flex flex-wrap items-center gap-2">
            {(["daily", "weekly", "monthly"] as Interval[]).map((item) => (
              <Button
                key={item}
                size="sm"
                variant={interval === item ? "primary" : "secondary"}
                onClick={() => setInterval(item)}
              >
                {item === "daily" ? "روزانه" : item === "weekly" ? "هفتگی" : "ماهانه"}
              </Button>
            ))}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setForceRefresh(true)}
              title="بازخوانی بدون کش"
              aria-label="بازخوانی بدون کش"
            >
              <RefreshCw className="size-4" />
            </Button>
          </div>
        </div>
        {sCurve?.warning ? (
          <p className="rounded-md bg-warning-50 px-3 py-2 text-sm text-warning-900 dark:bg-warning-950/40 dark:text-warning-100">
            {sCurve.warning}
          </p>
        ) : null}
        {curveLoading ? (
          <LoadingSkeleton rows={6} />
        ) : (
          <SCurveChart data={sCurve?.results ?? []} todayIso={todayTehran} />
        )}
      </section>

      <section className="space-y-3" data-tour="progress-activities">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">پیشرفت فعالیت‌ها</h2>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              data-testid="progress-behind-checkbox"
              checked={behindOnly}
              onChange={(e) => setBehindOnly(e.target.checked)}
            />
            فقط تأخیردار
          </label>
        </div>
        <ActivityProgressTable projectId={projectId} rows={activityRows} />
      </section>

      {canEdit || canApproveMeasurement ? (
        <MeasurementEditor
          key={measurementActivityId ?? "measurement"}
          projectId={projectId}
          activityId={measurementActivityId}
          returnTo={measurementReturnTo}
        />
      ) : (
        <div data-tour="measurement-editor" className="hidden" aria-hidden="true" />
      )}

      <div data-tour="progress-period-reports">
        <PeriodReportsPanel projectId={projectId} />
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">تاریخچه گزارش‌های تأیید شده</h2>
        <ProgressHistoryTable projectId={projectId} rows={history} />
      </section>

      <ManualProgressDrawer
        projectId={projectId}
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onSaved={() => {
          void qc.invalidateQueries({ queryKey: ["progress-snapshot", projectId] });
          void qc.invalidateQueries({ queryKey: ["progress-kpis", projectId] });
          void qc.invalidateQueries({ queryKey: ["progress-s-curve", projectId] });
          void qc.invalidateQueries({ queryKey: ["progress-activities", projectId] });
          void qc.invalidateQueries({ queryKey: ["progress-history", projectId] });
        }}
      />
    </div>
  );
}

export default function ProjectProgressPage() {
  const { t, i18n } = useTranslation();
  const { projectId = "" } = useParams();

  return (
    <main className="page-main page-shell mx-auto  px-4 py-8">
      <ProjectProvider projectId={projectId}>
        <Breadcrumb
          items={[
            { label: "پروژه‌ها", href: `/${PATHS.PROJECT}` },
            {
              label: "پیشرفت",
            },
          ]}
        />
        <ProgressPageContent />
      </ProjectProvider>
    </main>
  );
}
