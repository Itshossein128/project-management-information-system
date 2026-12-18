import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { CloudOff, Save } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { useDailyReportForm } from "@/app/hooks/useDailyReportForm";
import { usePermission } from "@/app/contexts/project-context";
import { dailyReportWorkflowErrorMessage } from "./workflow-error-message";

import { PATHS } from "@/app/routeVars";
import { asList, fetchProjectContractors } from "@/app/lib/api/central-data";
import { fetchActivities } from "@/app/lib/api/activities";
import {
  approveReport,
  type DailyReportDetail,
  type HeaderPayload,
  fetchDailyReport,
  rejectReport,
  reviewReport,
  submitReport,
} from "@/app/lib/api/daily-reports";
import { getCachedActivities, getCachedSubcontractors } from "@/app/lib/offlineDB";
import { warmProjectCache } from "@/app/lib/offlineCache";
import { isNetworkError } from "@/app/lib/offlineWrite";
import { validateTemperatures } from "@/app/lib/temperatureValidation";
import { isoToJalali, jalaliToIso } from "@/app/lib/jalali-utils";
import { Breadcrumb, LoadingSkeleton } from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { Tabs, TabsContent as ShadcnTabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ActivityTab } from "./ActivityTab";
import { ApprovalStatusBar } from "./ApprovalStatusBar";
import { ConcreteTab } from "./ConcreteTab";
import { EquipmentTab } from "./EquipmentTab";
import { IncidentsTab } from "./IncidentsTab";
import { LaborCampTab } from "./LaborCampTab";
import { LaborTab } from "./LaborTab";
import { MaterialsTab } from "./MaterialsTab";
import {
  emptyHeaderState,
  type HeaderState,
  headerToPayload,
  ReportHeader,
} from "./ReportHeader";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildDailyReportEditTour } from "@/components/tour/completed-tours";

type TabKey =
  | "activities"
  | "labor"
  | "equipment"
  | "materials"
  | "concrete"
  | "labor_camp"
  | "incidents";

const TABS: { key: TabKey; label: string }[] = [
  { key: "activities", label: "فعالیت‌ها" },
  { key: "labor", label: "نیروی انسانی" },
  { key: "equipment", label: "ماشین‌آلات" },
  { key: "materials", label: "مصالح" },
  { key: "concrete", label: "بتن‌ریزی" },
  { key: "labor_camp", label: "کمپ کارگری" },
  { key: "incidents", label: "حوادث" },
];

// Detail serializer returns report_date already in Jalali (YYYY/MM/DD); the
// datepicker needs ISO Gregorian, so convert back.
function headerFromDetail(d: DailyReportDetail): HeaderState {
  const iso = d.report_date ? jalaliToIso(d.report_date) : "";
  return {
    report_date: iso || emptyHeaderState().report_date,
    shift: d.shift,
    work_front: d.work_front ?? "",
    location_notes: d.location_notes ?? "",
    site_status: d.site_status,
    inactivity_reason: d.inactivity_reason ?? null,
    weather_condition: d.weather_condition,
    temp_max: d.temp_max ?? "",
    temp_min: d.temp_min ?? "",
    weather_impact_notes: d.weather_impact_notes ?? "",
    general_notes: d.general_notes ?? "",
  };
}

export function DailyReportForm({
  projectId,
  reportId,
}: {
  projectId: string;
  reportId: string;
}) {
  const { i18n, t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { has } = usePermission(projectId);
  const canApprove = has("approve_reports");
  const tourSteps = useMemo(() => buildDailyReportEditTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "project-daily-report-edit",
    steps: tourSteps,
    autoStart: false,
  });

  const [header, setHeader] = useState<HeaderState>(emptyHeaderState());
  const [activeTab, setActiveTab] = useState<TabKey>("activities");
  const { saveHeader: saveHeaderOffline, isOnline } = useDailyReportForm(projectId, reportId);
  const lastSavedHeaderRef = useRef<string | null>(null);
  const localHeaderRef = useRef<string | null>(null);
  const activeHeaderSaveRef = useRef(false);

  const updateHeader = (next: HeaderState) => {
    localHeaderRef.current = JSON.stringify(headerToPayload(next));
    setHeader(next);
  };

  const reportQuery = useQuery({
    queryKey: ["daily-report", projectId, reportId],
    queryFn: () => fetchDailyReport(projectId, reportId),
  });
  const report = reportQuery.data ?? null;

  useEffect(() => {
    if (report) {
      if (report.is_auto_summary) {
        toast.warning(
          t(
            "dailyReports.form.autoSummaryRedirect",
            "گزارش‌های تجمیعی خودکار از طریق نمای جمع‌بندی مشاهده می‌شوند.",
          ),
        );
        navigate(
          `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_DAILY_REPORTS}/${reportId}/view`,
          { replace: true },
        );
        return;
      }
      // A refetch must not replace edits made since the last successful save.
      if (
        activeHeaderSaveRef.current ||
        (localHeaderRef.current !== null && localHeaderRef.current !== lastSavedHeaderRef.current)
      ) return;
      const nextHeader = headerFromDetail(report);
      const key = JSON.stringify(headerToPayload(nextHeader));
      lastSavedHeaderRef.current = key;
      localHeaderRef.current = key;
      setHeader(nextHeader);
    }
  }, [report, reportId, projectId, navigate, t, toast]);

  useEffect(() => {
    if (projectId) void warmProjectCache(projectId);
  }, [projectId]);

  const activitiesQuery = useQuery({
    queryKey: ["activities-lite", projectId],
    queryFn: async () => {
      if (isNetworkError()) {
        const cached = await getCachedActivities(projectId);
        return {
          results: cached.map((a) => ({
            activity_id: String(a.activity_id),
            activity_code: String(a.activity_code ?? ""),
            activity_name: String(a.activity_name ?? ""),
          })),
        };
      }
      return fetchActivities(projectId, { per_page: 500 });
    },
  });
  const contractorsQuery = useQuery({
    // Keep the shared cache normalized to the list used by ContractorSelect and department forms.
    queryKey: ["project-contractors", projectId],
    queryFn: async () => asList(await fetchProjectContractors(projectId)),
    select: (data) => data.map(({ id, name }) => ({ value: id, label: name })),
    enabled: isOnline && Boolean(projectId),
  });
  const offlineContractorsQuery = useQuery({
    queryKey: ["offline-project-contractors", projectId],
    queryFn: async () => (await getCachedSubcontractors(projectId)).map((row) => ({
      value: row.id,
      label: typeof row.name === "string" ? row.name : "",
    })),
    enabled: !isOnline && Boolean(projectId),
    networkMode: "always",
  });

  const activityOptions = useMemo(
    () =>
      (activitiesQuery.data?.results ?? []).map((a) => ({
        value: a.activity_id,
        label: `${a.activity_code} - ${a.activity_name}`,
      })),
    [activitiesQuery.data],
  );
  const subcontractorOptions = (isOnline
    ? contractorsQuery.data
    : offlineContractorsQuery.data ?? contractorsQuery.data) ?? [];

  const editable = !report?.is_auto_summary && (!report || report.status === "draft" || report.status === "rejected");

  const refetch = () => {
    void queryClient.invalidateQueries({ queryKey: ["daily-report", projectId, reportId] });
  };

  const saveHeader = useMutation({
    // The save function queues edits in IndexedDB when disconnected.
    networkMode: "always",
    mutationFn: ({ payload }: { payload: HeaderPayload; manual: boolean }) =>
      saveHeaderOffline(payload),
    onSuccess: async ({ reportId: savedId, offline, report: savedReport }, { payload, manual }) => {
      if (savedReport) {
        const queryKey = ["daily-report", projectId, savedId];
        await queryClient.cancelQueries({ queryKey, exact: true });
        queryClient.setQueryData(queryKey, savedReport);
      }
      lastSavedHeaderRef.current = JSON.stringify(payload);
      if (manual) {
        toast.success(offline ? "به صورت آفلاین ذخیره شد" : "هدر گزارش ذخیره شد");
      }
    },
    onError: (e, { manual }) => {
      if (manual) toast.error(e.message);
    },
    onSettled: () => {
      activeHeaderSaveRef.current = false;
    },
  });
  const { mutate: mutateHeader, isPending: headerSaving, variables: lastSave, isError: headerSaveFailed } = saveHeader;
  const save = useCallback((payload: HeaderPayload, manual: boolean) => {
    if (activeHeaderSaveRef.current) return;
    activeHeaderSaveRef.current = true;
    mutateHeader({ payload, manual });
  }, [mutateHeader]);

  useEffect(() => {
    if (!editable || headerSaving || !header.report_date) return;
    if (!validateTemperatures(header.temp_min, header.temp_max, { isBlurOrSubmit: false }).isValid) return;
    const payload = headerToPayload(header);
    const key = JSON.stringify(payload);
    if (localHeaderRef.current !== key || key === lastSavedHeaderRef.current) return;
    // Leave a failed payload available for a manual retry; don't loop on it.
    if (headerSaveFailed && lastSave && key === JSON.stringify(lastSave.payload)) return;
    const timer = window.setTimeout(() => save(payload, false), 900);
    return () => window.clearTimeout(timer);
  }, [editable, header, headerSaveFailed, headerSaving, lastSave, save]);

  const workflow = useMutation({
    mutationFn: async (action: { type: "submit" | "review" | "approve" | "reject"; reason?: string }) => {
      if (action.type === "submit") return submitReport(projectId, reportId);
      if (action.type === "review") return reviewReport(projectId, reportId);
      if (action.type === "approve") return approveReport(projectId, reportId);
      return rejectReport(projectId, reportId, action.reason ?? "");
    },
    onSuccess: (data, action) => {
      toast.success("عملیات انجام شد");
      if (action.type === "submit" && data?.submit_warnings?.length) {
        for (const warning of data.submit_warnings) {
          toast.warning(warning);
        }
      }
      refetch();
    },
    onError: (e) => toast.error(dailyReportWorkflowErrorMessage(e, t)),
  });

  const tabProps = {
    projectId,
    reportId,
    report,
    readOnly: !editable,
    onChanged: refetch,
    activityOptions,
    subcontractorOptions,
  };

  const counts: Record<TabKey, number> = {
    activities: report?.activities.length ?? 0,
    labor: report?.labor.length ?? 0,
    equipment: report?.equipment.length ?? 0,
    materials: report?.materials.length ?? 0,
    concrete: report?.concrete_logs.length ?? 0,
    labor_camp: report?.labor_camp.length ?? 0,
    incidents: report?.incidents.length ?? 0,
  };

  if (reportQuery.isLoading) return <LoadingSkeleton rows={8} />;
  if (isOnline && reportQuery.isError && !report) {
    return <QueryErrorState onRetry={() => void reportQuery.refetch()} />;
  }

  const listHref = `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_DAILY_REPORTS}`;

  return (
    <div className="space-y-5" data-testid="daily-report-form">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Breadcrumb
          items={[
            { label: "گزارش‌های روزانه", href: listHref },
            { label: `گزارش ${isoToJalali(header.report_date)}` },
          ]}
        />
        <ProductTourButton onClick={startTour} />
      </div>

      {!isOnline ? (
        <div className="flex items-center gap-2 rounded-lg border border-warning-300 bg-warning-50 px-4 py-2 text-sm text-warning-900 dark:bg-warning-950/30 dark:text-warning-200">
          <CloudOff className="size-4" />
          حالت آفلاین — تغییرات به صورت محلی ذخیره و پس از اتصال همگام‌سازی می‌شوند.
        </div>
      ) : null}

      {report ? (
        <div data-tour="daily-report-approval-status">
          <ApprovalStatusBar
            projectId={projectId}
            report={report}
            canApprove={canApprove}
            canEdit={has("edit_reports")}
            busy={workflow.isPending || headerSaving || localHeaderRef.current !== lastSavedHeaderRef.current}
            onSubmit={() => workflow.mutate({ type: "submit" })}
            onReview={() => workflow.mutate({ type: "review" })}
            onApprove={() => workflow.mutate({ type: "approve" })}
            onReject={(reason) => workflow.mutate({ type: "reject", reason })}
          />
        </div>
      ) : null}

      <div data-tour="daily-report-header">
        <ReportHeader value={header} onChange={updateHeader} readOnly={!editable} />
      </div>

      {headerSaveFailed ? (
        <p role="status" className="text-sm text-destructive">
          هدر گزارش ذخیره نشد. برای تلاش دوباره، دکمهٔ ذخیره را بزنید.
        </p>
      ) : null}

      {editable ? (
        <div className="flex justify-end" data-tour="daily-report-save-header">
          <button
            type="button"
            onClick={() => {
              const tempCheck = validateTemperatures(header.temp_min, header.temp_max);
              if (!tempCheck.isValid) {
                toast.error(tempCheck.tempMaxError === "temp_max_must_be_gte_temp_min"
                  ? "حداکثر دما باید بزرگتر یا مساوی حداقل دما باشد"
                  : "مقادیر دما نامعتبر است (باید بین ۴۰- تا ۶۰+ باشد)");
                return;
              }
              save(headerToPayload(header), true);
            }}
            disabled={headerSaving || !header.report_date}
            data-testid="daily-report-save-header"
            className="inline-flex items-center gap-1 rounded-md bg-primary px-5 py-2 text-sm text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            <Save className="size-4" />
            ذخیره هدر
          </button>
        </div>
      ) : (
        <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
          این گزارش قابل ویرایش نیست. برای مشاهده جزئیات از حالت نمایش استفاده کنید.
        </p>
      )}

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabKey)} className="w-full" dir={i18n.dir()}>
        <div className="rounded-xl border border-border bg-card" data-tour="daily-report-tabs">
          <TabsList className="flex h-auto flex-wrap justify-start gap-1 rounded-none border-b border-border bg-transparent p-2">
            {TABS.map((t) => (
              <TabsTrigger
                key={t.key}
                value={t.key}
                data-testid={`report-tab-${t.key}`}
                className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                {t.label}
                {counts[t.key] > 0 ? (
                  <span className="ms-1 rounded-full bg-black/10 px-1.5 text-xs dark:bg-white/10">
                    {counts[t.key]}
                  </span>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="p-4">
            <ShadcnTabsContent value="activities" className="mt-0"><ActivityTab {...tabProps} /></ShadcnTabsContent>
            <ShadcnTabsContent value="labor" className="mt-0"><LaborTab {...tabProps} /></ShadcnTabsContent>
            <ShadcnTabsContent value="equipment" className="mt-0"><EquipmentTab {...tabProps} /></ShadcnTabsContent>
            <ShadcnTabsContent value="materials" className="mt-0"><MaterialsTab {...tabProps} /></ShadcnTabsContent>
            <ShadcnTabsContent value="concrete" className="mt-0"><ConcreteTab {...tabProps} /></ShadcnTabsContent>
            <ShadcnTabsContent value="labor_camp" className="mt-0"><LaborCampTab {...tabProps} /></ShadcnTabsContent>
            <ShadcnTabsContent value="incidents" className="mt-0"><IncidentsTab {...tabProps} /></ShadcnTabsContent>
          </div>
        </div>
      </Tabs>
    </div>
  );
}
