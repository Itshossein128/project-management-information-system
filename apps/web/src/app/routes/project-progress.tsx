import { useTranslation } from "react-i18next";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router";
import { ProjectProvider, useActiveProjectPermission, usePermission, useProject } from "@/app/contexts/project-context";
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
import { Button } from "@/components/ui/sprint-button";
import { WbsEmptyBanner } from "@/components/wbs/wbs-empty-banner";
import { fetchEconomicForecast, formatFaAmount } from "@/app/lib/api/economic";
import { PATHS } from "@/app/routeVars";

type Interval = "daily" | "weekly" | "monthly";

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function ProgressPageContent() {
  const { t } = useTranslation();

  const { projectId, project, isLoading: projectLoading } = useProject();
  const { has } = usePermission(projectId);
  const { has: hasActivePermission } = useActiveProjectPermission(projectId);
  const canView = has("view_dashboard");
  const canEdit = hasActivePermission("edit_activities");
  const canApprove = hasActivePermission("approve_reports");
  const qc = useQueryClient();

  const [search] = useSearchParams();
  const reportDate = search.get("as_of") ?? "";
  const [dateRange, setDateRange] = useState({
    from: "",
    to: /^\d{4}-\d{2}-\d{2}$/.test(reportDate) ? reportDate : "",
  });
  const [interval, setInterval] = useState<Interval>("daily");
  const [forceRefresh, setForceRefresh] = useState(false);
  const [behindOnly, setBehindOnly] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  const effectiveFrom = dateRange.from || project?.start_date || todayIso();
  const effectiveTo = dateRange.to || todayIso();

  const {
    data: snapshot,
    isLoading: snapshotLoading,
    isError: snapshotError,
    refetch: refetchSnapshot,
  } = useQuery({
    queryKey: ["progress-snapshot", projectId, effectiveTo],
    queryFn: () => fetchProgressSnapshot(projectId, effectiveTo, true),
    enabled: canView && Boolean(projectId),
  });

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
        label: "این ماه",
        from: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10),
        to: todayIso(),
      },
      {
        label: "سه ماه اخیر",
        from: new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10),
        to: todayIso(),
      },
      {
        label: "از ابتدا",
        from: project?.start_date || todayIso(),
        to: todayIso(),
      },
    ],
    [project?.start_date],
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
  if (snapshotError) {
    return <QueryErrorState onRetry={() => void refetchSnapshot()} />;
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader
          title={t("pages.progress.title")}
          subtitle={project.project_name}
          actions={<ProductTourButton onClick={startTour} />}
        />
        {canEdit ? (
          <Button variant="secondary" size="sm" onClick={() => setManualOpen(true)} data-testid="progress-manual-btn">
            ثبت پیشرفت دستی
          </Button>
        ) : null}
      </div>

      <WbsEmptyBanner projectId={projectId} />

      {kpis && kpis.validity && kpis.validity !== "valid" ? (
        <div
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm"
          data-testid="evm-validity-banner"
          role="status"
        >
          {kpis.warnings?.includes("baseline_not_locked")
            ? t("progress.evm.baselineNotLocked")
            : kpis.warnings?.includes("budget_baseline_not_approved") ||
                kpis.warnings?.includes("budget_baseline_not_control")
              ? t("progress.evm.budgetBaselineInvalid")
              : t("progress.evm.partialValidity")}
        </div>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[260px] flex-1">
          <JalaliDateRangePicker
            name="progress_range"
            label="بازه تاریخ"
            value={dateRange}
            onChange={setDateRange}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {quickRanges.map((r) => (
            <Button
              key={r.label}
              variant="secondary"
              size="sm"
              onClick={() => setDateRange({ from: r.from, to: r.to })}
            >
              {r.label}
            </Button>
          ))}
        </div>
      </div>

      {snapshot?.reconciliation ? (
        <ReconciledProgressCard
          projectId={projectId}
          reconciliation={snapshot.reconciliation}
          canEditWeights={Boolean(snapshot.can_edit_progress_weights)}
          onWeightsSaved={() => qc.invalidateQueries({ queryKey: ["progress-snapshot", projectId] })}
        />
      ) : null}

      <div
        className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
        data-testid="progress-kpi-grid"
        data-tour="progress-kpi-grid"
      >
        <KPICard
          title={t("progress.reconciliation.trackedProgress")}
          value={`${(snapshot?.actual_progress_pct ?? 0).toFixed(1)}٪`}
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
          title="PV"
          value={fmtMoneyOrStatus(pvAmount, evmIsUnregistered(kpis?.pv))}
        />
        <KPICard
          title="EV"
          value={fmtMoneyOrStatus(evAmount, evmIsUnregistered(kpis?.ev))}
          footer={evmIsUnregistered(kpis?.ev) ? t("progress.evm.evUnregisteredHint") : undefined}
        />
        <KPICard
          title="AC"
          value={fmtMoneyOrStatus(acAmount, evmIsUnregistered(kpis?.ac))}
        />
        <KPICard
          title="SPI (شاخص عملکرد زمانی)"
          value={fmtIndexOrStatus(spi, evmIsNotComputable(kpis?.spi) && snapshot?.spi == null)}
          footer={
            spi != null && spi < 1 && !evmIsNotComputable(kpis?.spi)
              ? "SPI < 1 یعنی پروژه از برنامه عقب است"
              : undefined
          }
        />
        <KPICard
          title="CPI (شاخص عملکرد هزینه‌ای)"
          value={fmtIndexOrStatus(cpi, evmIsNotComputable(kpis?.cpi))}
          footer={evmIsUnregistered(kpis?.ac) ? t("progress.evm.costUnavailable") : undefined}
        />
        <KPICard
          title="EAC (برآورد هزینه تکمیل)"
          value={
            evmIsNotComputable(kpis?.eac) || eac == null
              ? notComputableLabel
              : formatFaAmount(eac)
          }
        />
        <KPICard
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
              className="text-primary underline"
              to={`/projects/${projectId}/${PATHS.PROJECT_ECONOMIC}`}
            >
              تحلیل اقتصادی
            </Link>
          }
        />
        <KPICard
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
                className="text-primary underline"
                to={`/projects/${projectId}/${PATHS.PROJECT_ECONOMIC}`}
              >
                تحلیل اقتصادی
              </Link>
            )
          }
        />
      </div>

      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h2 className="text-lg font-semibold">{t("progress.evm.byPhase")}</h2>
        <EvmPhaseTable rows={evmByPhase?.phases ?? []} />
      </section>

      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h2 className="text-lg font-semibold">{t("progress.evm.byCbs")}</h2>
        <EvmCbsTable rows={evmByCbs?.nodes ?? []} />
      </section>

      <section
        className="space-y-3 rounded-xl border border-border bg-card p-4"
        data-testid="progress-s-curve"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">منحنی S</h2>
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
          <SCurveChart data={sCurve?.results ?? []} todayIso={todayIso()} />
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

      {canEdit || canApprove ? (
        <MeasurementEditor projectId={projectId} />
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
