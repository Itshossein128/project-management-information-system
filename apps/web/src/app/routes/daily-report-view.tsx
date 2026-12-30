import { ConstructionLoading, LoadingMark } from "@/components/ui/loading";
import { useTranslation } from "react-i18next";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowRight, Download, FileSpreadsheet, FileText } from "lucide-react";
import { BUSINESS_DEPARTMENTS } from "@/config/business-departments.config";
import { SpecialtyUnitsQuickBar } from "@/components/department/specialty-units-quick-bar";
import { buildDailyReportViewTour } from "@/components/daily_reports/tours/daily-report-view.tour";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { useToast } from "@/components/ui/toast";
import { usePermission } from "@/app/contexts/project-context";
import { dailyReportWorkflowErrorMessage } from "@/components/daily_reports/workflow-error-message";
import { PATHS } from "@/app/routeVars";
import { fetchActivities } from "@/app/lib/api/activities";
import { fetchProject } from "@/app/lib/api/projects";
import {
  approveReport,
  fetchDailyReport,
  fetchDailyReportContractHeader,
  downloadDailyReportFile,
  rejectReport,
  reviewReport,
  submitReport,
  updateDailyReport,
  type InactivityReason,
  type SiteStatus,
  type WeatherCondition,
  INACTIVITY_REASONS,
} from "@/app/lib/api/daily-reports";
import { formatLocaleDateTime, formatReportWeekday } from "@/app/lib/jalali-utils";
import {
  Breadcrumb,
  PageHeader,
} from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { ActivityTab } from "@/components/daily_reports/ActivityTab";
import { ApprovalStatusBar } from "@/components/daily_reports/ApprovalStatusBar";
import { ConcreteTab } from "@/components/daily_reports/ConcreteTab";
import { EquipmentTab } from "@/components/daily_reports/EquipmentTab";
import { WeatherSelector } from "@/components/daily_reports/WeatherSelector";
import { validateTemperatures } from "@/app/lib/temperatureValidation";
import { IncidentsTab } from "@/components/daily_reports/IncidentsTab";
import { LaborCampTab } from "@/components/daily_reports/LaborCampTab";
import { LaborTab } from "@/components/daily_reports/LaborTab";
import { MaterialsTab } from "@/components/daily_reports/MaterialsTab";
import { DailyReportSummaryView } from "@/components/daily_reports/summary/DailyReportSummaryView";
import { Button } from "@/components/ui/sprint-button";

export default function DailyReportViewPage() {
  const { t, i18n } = useTranslation();
  const formatDisplayDate = (date: string | null | undefined) => formatLocaleDateTime(date, i18n.language);
  const isFa = (i18n.language || "fa").startsWith("fa");
  const tourSteps = useMemo(() => buildDailyReportViewTour({ isFa }), [isFa]);
  const { startTour } = useProductTour({
    tourId: "daily-report-view",
    steps: tourSteps,
    autoStart: true,
  });
  const { projectId = "", reportId = "" } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { has } = usePermission(projectId);
  const canApprove = has("approve_reports");
  const canEdit = has("edit_reports");
  const [downloading, setDownloading] = useState(false);
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [opinion, setOpinion] = useState("");
  const [weatherOverride, setWeatherOverride] = useState(false);
  const [siteOverride, setSiteOverride] = useState(false);
  const [weather, setWeather] = useState<string>("");
  const [siteStatus, setSiteStatus] = useState<string>("active");
  const [inactivityReason, setInactivityReason] = useState<string>("");
  const [tempMin, setTempMin] = useState<string>("");
  const [tempMax, setTempMax] = useState<string>("");
  const [weatherImpactNotes, setWeatherImpactNotes] = useState<string>("");
  const [serverTempErrors, setServerTempErrors] = useState<{ min?: string | null; max?: string | null }>({});

  const tempValidation = useMemo(
    () => validateTemperatures(tempMin, tempMax, { isBlurOrSubmit: false }),
    [tempMin, tempMax]
  );
  const inlineTempMinError =
    serverTempErrors.min ||
    (tempValidation.tempMinError === "min_value" || tempValidation.tempMinError === "max_value"
      ? t("errors.temp_range", "دما باید بین ۴۰- تا ۶۰+ باشد")
      : null);
  const inlineTempMaxError =
    serverTempErrors.max ||
    (tempValidation.tempMaxError === "temp_max_must_be_gte_temp_min"
      ? t("errors.temp_max_must_be_gte_temp_min", "دمای بیشینه باید بزرگتر یا مساوی دمای کمینه باشد.")
      : tempValidation.tempMaxError === "min_value" || tempValidation.tempMaxError === "max_value"
      ? t("errors.temp_range", "دما باید بین ۴۰- تا ۶۰+ باشد")
      : null);

  const projectQuery = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => fetchProject(projectId),
    enabled: Boolean(projectId),
  });

  const reportQuery = useQuery({
    queryKey: ["daily-report", projectId, reportId],
    queryFn: () => fetchDailyReport(projectId, reportId),
  });
  const report = reportQuery.data ?? null;
  const headerQuery = useQuery({
    queryKey: ["daily-report-header", projectId, reportId],
    queryFn: () => fetchDailyReportContractHeader(projectId, reportId),
    enabled: Boolean(report),
  });
  const header = headerQuery.data;
  const unknown = t("dailyReports.referenceHeader.unknown");
  const shiftTimestamp = (timestamp: string | null) =>
    timestamp ? `${formatDisplayDate(timestamp.slice(0, 10))} ${timestamp.slice(11, 16)}` : unknown;

  useEffect(() => {
    if (!report) return;
    setOpinion(report.management_opinion ?? "");
    setWeatherOverride(Boolean(report.weather_override));
    setSiteOverride(Boolean(report.site_status_override));
    setWeather(report.weather_condition ?? "clear");
    setSiteStatus(report.site_status ?? "active");
    setInactivityReason(report.inactivity_reason ?? "");
    setTempMin(report.temp_min != null ? String(report.temp_min) : "");
    setTempMax(report.temp_max != null ? String(report.temp_max) : "");
    setWeatherImpactNotes(report.weather_impact_notes ?? "");
  }, [report]);

  const activitiesQuery = useQuery({
    queryKey: ["activities-lite", projectId],
    queryFn: () => fetchActivities(projectId, { per_page: 500 }),
  });
  const activityOptions = useMemo(
    () =>
      (activitiesQuery.data?.results ?? []).map((a) => ({
        value: a.activity_id,
        label: `${a.activity_code} - ${a.activity_name}`,
      })),
    [activitiesQuery.data],
  );

  const refetch = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["daily-report", projectId, reportId] }),
    queryClient.invalidateQueries({ queryKey: ["daily-report-header", projectId, reportId] }),
  ]);

  const workflow = useMutation({
    mutationFn: async (action: {
      type: "submit" | "review" | "approve" | "reject";
      reason?: string;
    }) => {
      if (action.type === "submit") return submitReport(projectId, reportId);
      if (action.type === "review") return reviewReport(projectId, reportId);
      if (action.type === "approve") return approveReport(projectId, reportId);
      return rejectReport(projectId, reportId, action.reason ?? "");
    },
    onSuccess: () => {
      toast.success("عملیات انجام شد");
      void refetch();
    },
    onError: (e) => toast.error(dailyReportWorkflowErrorMessage(e, t)),
  });

  const exportPdf = async () => {
    setDownloading(true);
    try {
      await downloadDailyReportFile(projectId, reportId, "pdf");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDownloading(false);
    }
  };

  const exportExcel = async () => {
    setDownloadingExcel(true);
    try {
      await downloadDailyReportFile(projectId, reportId, "excel");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDownloadingExcel(false);
    }
  };

  if (reportQuery.isLoading) {
    return (
      <div className='page-main'>
        <ConstructionLoading />
      </div>
    );
  }

  const base = `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_DAILY_REPORTS}`;

  if (reportQuery.isError) {
    return (
      <div className='page-main page-shell mx-auto px-4 py-6'>
        <Breadcrumb
          items={[
            { label: t("pages.dailyReports.title"), href: base },
            { label: t("common.error") },
          ]}
        />
        <QueryErrorState onRetry={() => void reportQuery.refetch()} />
      </div>
    );
  }

  if (!report) {
    return (
      <div className='page-main page-shell mx-auto px-4 py-6'>
        <Breadcrumb
          items={[
            { label: t("pages.dailyReports.title"), href: base },
            { label: t("common.notFound") },
          ]}
        />
        <EmptyState
          title={t("dailyReports.summary.emptyTitle")}
          action={
            <Link to={base} className='text-sm text-primary underline'>
              {t("pages.dailyReports.title")}
            </Link>
          }
        />
      </div>
    );
  }

  const isReadOnlyVersion = report.is_current === false || report.is_locked || report.status === "approved";
  const canEditVersion = canEdit && !isReadOnlyVersion;

  const tabProps = {
    projectId,
    reportId,
    report,
    readOnly: true,
    onChanged: () => {},
    activityOptions,
    subcontractorOptions: [],
  };

  return (
    <div className='w-full min-w-0 space-y-5 px-4 py-5 sm:px-6'>
      <header className='velora-surface overflow-hidden' data-tour='dr-view-header'>
        <div className='space-y-3.5 p-3.5 sm:px-6 sm:py-4'>
          <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
            <div className='flex min-w-0 flex-1 items-center gap-3'>
              <span
                className='workspace-symbol border-safety-500/25 bg-safety-500/10 text-safety-700 dark:border-safety-500/30 dark:bg-safety-500/15 dark:text-safety-300'
                aria-hidden='true'
              >
                <FileText className='size-5' />
              </span>
              <div className='min-w-0 flex-1'>
                <div className='flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground'>
                  <button
                    type='button'
                    onClick={() => navigate(base)}
                    className='inline-flex items-center gap-1 transition-colors hover:text-foreground'
                  >
                    <ArrowRight className='size-3.5 rtl:rotate-0 ltr:rotate-180' aria-hidden='true' />
                    <span>{t("pages.dailyReports.title")}</span>
                  </button>
                  {report.prepared_by_name ? (
                    <>
                      <span aria-hidden='true'>·</span>
                      <span>
                        {t("dailyReports.referenceHeader.preparer", {
                          name: header?.prepared_by_name ?? report.prepared_by_name,
                        })}
                      </span>
                    </>
                  ) : null}
                </div>
                <h1 className='mt-0.5 text-base font-bold leading-snug tracking-tight text-foreground sm:text-xl'>
                  {t("dailyReports.referenceHeader.title", {
                    date: formatDisplayDate(header?.report_date ?? report.report_date),
                    day: formatReportWeekday(
                      header?.report_date ?? report.report_date,
                      header?.day_of_week ?? report.day_of_week,
                      i18n.language,
                    ),
                  })}
                </h1>
              </div>
            </div>

            <div className='flex flex-wrap items-center gap-2'>
              {canEdit && report.pending_correction_report_id ? (
                <Link
                  to={`${base}/${report.pending_correction_report_id}/view`}
                  data-testid="daily-report-open-pending-correction"
                  className='inline-flex min-h-10 items-center rounded-xl border border-border px-3.5 text-xs font-medium hover:bg-muted/40 sm:h-9 sm:min-h-9'
                >
                  {t("dailyReports.openPendingCorrection")}
                </Link>
              ) : null}
              {canEditVersion && !report.is_auto_summary &&
              (report.status === "draft" || report.status === "rejected") ? (
                <Link
                  to={`${base}/${reportId}/edit`}
                  className='inline-flex min-h-10 items-center rounded-xl border border-border px-3.5 text-xs font-medium hover:bg-muted/40 sm:h-9 sm:min-h-9'
                >
                  {t("common.edit")}
                </Link>
              ) : null}
              <div className='flex w-full flex-wrap items-center gap-2 sm:w-auto' data-tour='dr-view-exports'>
                <button
                  type='button'
                  onClick={exportExcel}
                  aria-busy={downloadingExcel}
                  disabled={downloadingExcel}
                  className='inline-flex min-h-10 flex-auto items-center justify-center gap-1.5 rounded-lg border bg-card px-2 py-1 text-xs font-medium hover:bg-muted disabled:opacity-50 sm:min-h-9 sm:flex-none sm:px-3.5'
                >
                  {downloadingExcel ? <LoadingMark /> : <FileSpreadsheet className='size-4 shrink-0 text-success-700 dark:text-success-400' aria-hidden='true' />}
                  <span>{t("dailyReports.referenceHeader.dailyExcel")}</span>
                </button>
                <button
                  type='button'
                  onClick={exportPdf}
                  aria-busy={downloading}
                  disabled={downloading}
                  className='inline-flex min-h-10 flex-auto items-center justify-center gap-1.5 rounded-lg border bg-card px-2 py-1 text-xs font-medium hover:bg-muted disabled:opacity-50 sm:min-h-9 sm:flex-none sm:px-3.5'
                >
                  {downloading ? <LoadingMark /> : <Download className='size-4 shrink-0 text-danger-700 dark:text-danger-400' aria-hidden='true' />}
                  <span>{t("dailyReports.referenceHeader.dailyPdf")}</span>
                </button>
              </div>
              <div data-tour='dr-view-tour-trigger'>
                <ProductTourButton onClick={startTour} />
              </div>
            </div>
          </div>

          <SpecialtyUnitsQuickBar
            projectId={projectId}
            activeSlug='daily-reports'
            date={report.report_date}
            showDailyReports={has("view_reports")}
            visibleSlugs={BUSINESS_DEPARTMENTS.filter(
              (item) =>
                has("view_reports") ||
                has(`view_unit_${item.slug}`) ||
                has(`edit_unit_${item.slug}`),
            ).map((item) => item.slug)}
          />
        </div>
      </header>

      <div className='space-y-5'>
        {headerQuery.isError ? <QueryErrorState onRetry={() => void headerQuery.refetch()} /> : null}
        {header ? (
          <div className='velora-surface overflow-hidden' data-tour='dr-view-reference'>
            <div className='grid grid-cols-2 divide-y divide-border/60 sm:grid-cols-4 sm:divide-y-0 sm:divide-x sm:divide-x-reverse'>
              <Info label={t("dailyReports.referenceHeader.project")} value={header.project_name} unknown={unknown} />
              <Info label={t("dailyReports.referenceHeader.number")} value={header.official_numbering.official_report_number ?? unknown} unknown={unknown} mono />
              <Info label={t("dailyReports.referenceHeader.contract")} value={header.contract_number ?? unknown} unknown={unknown} mono />
              <Info label={t("dailyReports.referenceHeader.day")} value={String(header.official_numbering.project_day ?? unknown)} unknown={unknown} />
            </div>
            {(header.weather.wind_speed || header.weather.soil_condition || header.weather.forecast_days.length > 0 || header.worked_shifts.length > 0) ? (
              <div className='grid grid-cols-2 gap-3 border-t border-border/60 bg-muted/20 px-4 py-3 sm:grid-cols-4'>
                <Info compact label={t("dailyReports.referenceHeader.wind")} value={header.weather.wind_speed ?? unknown} unknown={unknown} />
                <Info compact label={t("dailyReports.referenceHeader.ground")} value={header.weather.soil_condition ?? unknown} unknown={unknown} />
                <Info compact label={t("dailyReports.referenceHeader.forecast", { provider: header.weather.forecast_provider })}
                  value={header.weather.forecast_days.map(
                    (day) => `${formatDisplayDate(day.date)} · ${day.air_temperature_c} °C`,
                  ).join("\n") || unknown}
                  unknown={unknown}
                />
                <Info compact label={t("dailyReports.referenceHeader.shifts")}
                  value={header.worked_shifts.map((shift) => t("dailyReports.referenceHeader.shiftLine", {
                    shift: shift.shift_id,
                    start: shiftTimestamp(shift.actual_start_at),
                    end: shiftTimestamp(shift.actual_end_at),
                    duration: shift.actual_duration_hours ?? unknown,
                  })).join("\n") || unknown}
                  unknown={unknown}
                />
              </div>
            ) : null}
          </div>
        ) : null}
        <ApprovalStatusBar
          projectId={projectId}
          report={report}
          canApprove={canApprove}
          canEdit={canEdit}
          busy={workflow.isPending}
          onSubmit={() => workflow.mutate({ type: "submit" })}
          onReview={() => workflow.mutate({ type: "review" })}
          onApprove={() => workflow.mutate({ type: "approve" })}
          onReject={(reason) => workflow.mutate({ type: "reject", reason })}
        />

        {report.is_auto_summary ? (
          <>
            <div data-tour='dr-view-summary'>
              <DailyReportSummaryView
                report={report}
                workedShifts={header?.worked_shifts}
                projectName={projectQuery.data?.project_name}
                contractNumber={projectQuery.data?.contract_number}
                employer={projectQuery.data?.employer}
                canEdit={canEditVersion}
              />
            </div>
            {canEditVersion ? (
              <div
                className='space-y-4 rounded-xl border border-border bg-card p-4'
                data-testid='summary-metadata-editor'
              >
                <div>
                  <label className='mb-2 block text-sm font-medium' htmlFor='mgmt-opinion'>
                    {t("dailyReports.summary.managementOpinion")}
                  </label>
                  <textarea
                    id='mgmt-opinion'
                    className='min-h-24 w-full rounded-md border border-border bg-background p-2 text-sm'
                    value={opinion}
                    onChange={(e) => setOpinion(e.target.value)}
                  />
                </div>
                <div className='grid gap-3 sm:grid-cols-2'>
                  <label className='flex items-center gap-2 text-sm'>
                    <input
                      type='checkbox'
                      checked={weatherOverride}
                      onChange={(e) => setWeatherOverride(e.target.checked)}
                      data-testid='weather-override-toggle'
                    />
                    {t("dailyReports.summary.weatherOverride", "لغو خودکار شرایط جوی")}
                  </label>
                  <label className='flex items-center gap-2 text-sm'>
                    <input
                      type='checkbox'
                      checked={siteOverride}
                      onChange={(e) => setSiteOverride(e.target.checked)}
                      data-testid='site-override-toggle'
                    />
                    {t("dailyReports.summary.siteOverride", "لغو خودکار وضعیت کارگاه")}
                  </label>
                  {weatherOverride ? (
                    <div className='block text-sm' data-testid='weather-override-value'>
                      <span className='mb-1 block text-muted-foreground'>{t("weather.condition")}</span>
                      <WeatherSelector
                        value={weather as WeatherCondition}
                        onChange={(w) => setWeather(w)}
                        id='summary-weather-override'
                      />
                    </div>
                  ) : null}
                  {siteOverride ? (
                    <label className='block text-sm'>
                      <span className='mb-1 block text-muted-foreground'>{t("weather.siteStatus")}</span>
                      <select
                        className='w-full rounded-md border border-border bg-background p-2'
                        value={siteStatus}
                        onChange={(e) => {
                          const next = e.target.value;
                          setSiteStatus(next);
                          if (next === "active") setInactivityReason("");
                        }}
                        data-testid='site-override-value'
                      >
                        <option value='active'>{t("common.active")}</option>
                        <option value='inactive'>{t("common.inactive")}</option>
                      </select>
                    </label>
                  ) : null}
                </div>

                <div className='grid gap-3 sm:grid-cols-2'>
                  <div>
                    <label htmlFor='summary-temp-max' className='mb-1 block text-sm text-muted-foreground'>
                      {t("weather.tempMax")} (°C)
                    </label>
                    <input
                      id='summary-temp-max'
                      type='number'
                      step='0.1'
                      min={-40}
                      max={60}
                      className='w-full rounded-md border border-border bg-background p-2 text-sm'
                      value={tempMax}
                      onChange={(e) => {
                        setTempMax(e.target.value);
                        setServerTempErrors((prev) => ({ ...prev, max: null }));
                      }}
                      aria-invalid={inlineTempMaxError ? true : undefined}
                      aria-describedby={inlineTempMaxError ? 'summary-temp-max-error' : undefined}
                    />
                    {inlineTempMaxError ? (
                      <p id='summary-temp-max-error' role='alert' className='mt-1 text-xs text-destructive'>
                        {inlineTempMaxError}
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <label htmlFor='summary-temp-min' className='mb-1 block text-sm text-muted-foreground'>
                      {t("weather.tempMin")} (°C)
                    </label>
                    <input
                      id='summary-temp-min'
                      type='number'
                      step='0.1'
                      min={-40}
                      max={60}
                      className='w-full rounded-md border border-border bg-background p-2 text-sm'
                      value={tempMin}
                      onChange={(e) => {
                        setTempMin(e.target.value);
                        setServerTempErrors((prev) => ({ ...prev, min: null }));
                      }}
                      aria-invalid={inlineTempMinError ? true : undefined}
                      aria-describedby={inlineTempMinError ? 'summary-temp-min-error' : undefined}
                    />
                    {inlineTempMinError ? (
                      <p id='summary-temp-min-error' role='alert' className='mt-1 text-xs text-destructive'>
                        {inlineTempMinError}
                      </p>
                    ) : null}
                  </div>
                </div>

                {(siteOverride ? siteStatus === "inactive" : report.site_status === "inactive") ? (
                  <div>
                    <label htmlFor='summary-inactivity-reason' className='mb-1 block text-sm font-medium'>
                      {t("dailyReports.inactivityReason", "علت تعطیلی کارگاه")} <span className='text-destructive'>*</span>
                    </label>
                    <select
                      id='summary-inactivity-reason'
                      className='w-full rounded-md border border-border bg-background p-2 text-sm'
                      value={inactivityReason}
                      onChange={(e) => setInactivityReason(e.target.value)}
                      data-testid='inactivity-reason-select'
                    >
                      <option value=''>{t("dailyReports.selectInactivityReason", "-- انتخاب علت تعطیلی --")}</option>
                      {INACTIVITY_REASONS.map((r) => (
                        <option key={r.value} value={r.value}>
                          {t(`dailyReports.inactivityReasons.${r.value}`, r.label)}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                <div>
                  <label htmlFor='summary-weather-impact' className='mb-1 block text-sm font-medium'>
                    {t("dailyReports.weatherImpactNotes", t("weatherImpactNotes", "توضیحات و اثرات شرایط جوی"))}
                  </label>
                  <textarea
                    id='summary-weather-impact'
                    rows={2}
                    dir='auto'
                    className='w-full rounded-md border border-border bg-background p-2 text-sm'
                    placeholder={t("dailyReports.weatherImpactNotesPlaceholder", "توضیح اثر شرایط جوی بر روند کار...")}
                    value={weatherImpactNotes}
                    onChange={(e) => setWeatherImpactNotes(e.target.value)}
                  />
                </div>

                <Button
                  variant='secondary'
                  data-testid='summary-metadata-save'
                  onClick={async () => {
                    const submitVal = validateTemperatures(tempMin, tempMax, { isBlurOrSubmit: true });
                    if (!submitVal.isValid) {
                      if (submitVal.tempMaxError === "temp_max_must_be_gte_temp_min") {
                        const msg = t("errors.temp_max_must_be_gte_temp_min", "دمای بیشینه باید بزرگتر یا مساوی دمای کمینه باشد.");
                        setServerTempErrors({ max: msg });
                        toast.error(msg);
                        return;
                      }
                      if (submitVal.tempMinError || submitVal.tempMaxError) {
                        toast.error(t("errors.temp_range", "دما باید بین ۴۰- تا ۶۰+ باشد"));
                        return;
                      }
                    }
                    const isInactive = siteOverride
                      ? siteStatus === "inactive"
                      : report.site_status === "inactive";
                    if (isInactive && !inactivityReason) {
                      toast.error(t("dailyReports.summary.inactivityReasonRequired"));
                      return;
                    }

                    try {
                      await updateDailyReport(projectId, reportId, {
                        report_date: report.report_date,
                        management_opinion: opinion,
                        weather_override: weatherOverride,
                        site_status_override: siteOverride,
                        temp_min: tempMin === "" ? null : tempMin,
                        temp_max: tempMax === "" ? null : tempMax,
                        weather_impact_notes: weatherImpactNotes,
                        ...(isInactive ? { inactivity_reason: inactivityReason as InactivityReason } : {}),
                        ...(weatherOverride
                          ? { weather_condition: weather as WeatherCondition }
                          : {}),
                        ...(siteOverride
                          ? { site_status: siteStatus as SiteStatus }
                          : {}),
                      });
                      setServerTempErrors({});
                      toast.success(t("dailyReports.summary.metadataSaved"));
                      void refetch();
                    } catch (e: any) {
                      const code = e?.code || e?.response?.data?.error?.code;
                      const details = e?.details || e?.response?.data?.error?.details;
                      const msg =
                        e?.response?.data?.error?.message ||
                        e?.message ||
                        t("dailyReports.summary.metadataSaveFailed");
                      if (code === "temp_max_must_be_gte_temp_min" || details?.temp_max) {
                        const text = t("errors.temp_max_must_be_gte_temp_min", "دمای بیشینه باید بزرگتر یا مساوی دمای کمینه باشد.");
                        setServerTempErrors({ max: text });
                        toast.error(text);
                      } else if (code === "inactivity_reason_required" || msg.includes("inactivity_reason_required")) {
                        toast.error(t("dailyReports.summary.inactivityReasonRequired"));
                      } else {
                        toast.error(msg);
                      }
                    }
                  }}
                >
                  {t("dailyReports.summary.saveMetadata")}
                </Button>
              </div>
            ) : null}
          </>
        ) : (
          <>
            <div className='grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4'>
              <Info label='شیفت' value={report.shift} />
              <Info
                label='وضعیت کارگاه'
                value={
                  report.site_status === "inactive" && report.inactivity_reason_label
                    ? `${report.site_status_label} (${report.inactivity_reason_label})`
                    : report.site_status_label
                }
              />
              <Info
                label='وضعیت جوی'
                value={report.weather_condition_label ?? "—"}
              />
              <Info
                label='دما'
                value={
                  report.temp_max || report.temp_min
                    ? `${report.temp_max ?? "—"} / ${report.temp_min ?? "—"} °C`
                    : "—"
                }
              />
            </div>

            {report.weather_impact_notes ? (
              <div className='rounded-xl border border-border bg-card p-4'>
                <p className='mb-1 text-sm text-muted-foreground'>
                  {t("dailyReports.weatherImpactNotes", t("weatherImpactNotes", "توضیحات و اثرات شرایط جوی"))}
                </p>
                <p className='text-sm whitespace-pre-wrap' dir='auto'>{report.weather_impact_notes}</p>
              </div>
            ) : null}

            {report.general_notes ? (
              <div className='rounded-xl border border-border bg-card p-4'>
                <p className='mb-1 text-sm text-muted-foreground'>توضیحات کلی</p>
                <p className='text-sm'>{report.general_notes}</p>
              </div>
            ) : null}

            <Section title='فعالیت‌های اجرایی'>
              <ActivityTab {...tabProps} />
            </Section>
            <Section title='نیروی انسانی'>
              <LaborTab {...tabProps} />
            </Section>
            <Section title='ماشین‌آلات'>
              <EquipmentTab {...tabProps} />
            </Section>
            <Section title='مصالح'>
              <MaterialsTab {...tabProps} />
            </Section>
            <Section title='بتن‌ریزی'>
              <ConcreteTab {...tabProps} />
            </Section>
            <Section title='کمپ کارگری'>
              <LaborCampTab {...tabProps} />
            </Section>
            <Section title='حوادث و موانع'>
              <IncidentsTab {...tabProps} />
            </Section>
          </>
        )}
      </div>
    </div>
  );
}

function Info({
  label,
  value,
  unknown,
  mono,
  compact,
}: {
  label: string;
  value: string;
  unknown?: string;
  mono?: boolean;
  compact?: boolean;
}) {
  const isMuted = Boolean(unknown && value === unknown);
  return (
    <div className={compact ? "" : "px-4 py-3.5"}>
      <p className='text-[11px] font-medium text-muted-foreground'>{label}</p>
      <p
        className={`mt-1 whitespace-pre-line text-sm tabular-nums ${
          mono && !isMuted ? "font-mono text-xs" : ""
        } ${
          isMuted ? "font-normal text-muted-foreground/75" : "font-semibold text-foreground"
        }`}
        dir='auto'
      >
        {value}
      </p>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className='velora-surface p-5'>
      <h3 className='mb-3 text-base font-semibold'>{title}</h3>
      {children}
    </div>
  );
}
