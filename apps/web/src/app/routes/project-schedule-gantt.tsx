import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router";
import Gantt from "frappe-gantt";
import "frappe-gantt/dist/frappe-gantt.css";
import { ProjectProvider, usePermission, useProject } from "@/app/contexts/project-context";
import { fetchActivity } from "@/app/lib/api/activities";
import { downloadGanttPdf, fetchGantt, type GanttTask } from "@/app/lib/api/gantt";
import {
  approveLockBaseline,
  createBaseline,
  fetchBaselines,
} from "@/app/lib/api/schedule";
import { PATHS } from "@/app/routeVars";
import { formatDisplayDate } from "@/app/lib/jalali-utils";
import { Checkbox, Input, Select } from "@/components/form";
import { AccessDenied, EmptyState, NotFoundState } from "@/components/layout/empty-state";
import { Breadcrumb, LoadingSkeleton, PageHeader } from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { ChangeRequestPanel } from "@/components/schedule/ChangeRequestPanel";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/sprint-button";
import { useToast } from "@/components/ui/toast";
import { WbsEmptyBanner } from "@/components/wbs/wbs-empty-banner";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildProjectScheduleGanttTour } from "@/components/tour/completed-tours";

function daysBetween(start: string | null, end: string | null): number | null {
  if (!start || !end) return null;
  const ms = new Date(end).getTime() - new Date(start).getTime();
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

function BaselineComparisonTable({ tasks }: { tasks: GanttTask[] }) {
  const { t } = useTranslation();

  const rows = tasks.filter((task) => task.baseline_start || task.baseline_end || task.start || task.actual_start || task.forecast_start);
  if (rows.length === 0) return null;

  return (
    <div className="overflow-x-auto rounded-lg border" data-testid="gantt-baseline-compare">
      <h3 className="border-b bg-muted/50 px-4 py-2 text-sm font-medium">
        {t("schedule.baselineCompareTitle")}
      </h3>
      <table className="w-full min-w-[1100px] text-sm">
        <thead className="bg-muted/30">
          <tr>
            {[
              t("schedule.colActivity"),
              t("schedule.colMilestone"),
              t("schedule.colPlannedStart"),
              t("schedule.colPlannedFinish"),
              t("schedule.colActual"),
              t("schedule.colForecast"),
              t("schedule.colBaselineStart"),
              t("schedule.colBaselineFinish"),
              t("schedule.colDelay"),
            ].map((heading) => (
              <th key={heading} className="px-3 py-2 text-start">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const delay = row.delay_days;
            return (
              <tr key={row.id} className="border-t">
                <td className="px-3 py-2">{row.wbs_code ? `${row.wbs_code} — ` : ""}{row.name}</td>
                <td className="px-3 py-2">{row.is_milestone ? t("schedule.colMilestone") : "—"}</td>
                <td className="px-3 py-2">{row.start ? formatDisplayDate(row.start) : "—"}</td>
                <td className="px-3 py-2">{row.end ? formatDisplayDate(row.end) : "—"}</td>
                <td className="px-3 py-2">{row.actual_start || row.actual_finish ? `${row.actual_start ? formatDisplayDate(row.actual_start) : "—"} / ${row.actual_finish ? formatDisplayDate(row.actual_finish) : "—"}` : "—"}</td>
                <td className="px-3 py-2">{row.forecast_start || row.forecast_finish ? `${row.forecast_start ? formatDisplayDate(row.forecast_start) : "—"} / ${row.forecast_finish ? formatDisplayDate(row.forecast_finish) : "—"}` : "—"}</td>
                <td className="px-3 py-2">{row.baseline_start ? formatDisplayDate(row.baseline_start) : "—"}</td>
                <td className="px-3 py-2">{row.baseline_end ? formatDisplayDate(row.baseline_end) : "—"}</td>
                <td className={`px-3 py-2 ${delay != null && delay > 0 ? "text-danger-600" : ""}`}>
                  {delay != null ? `${delay > 0 ? "+" : ""}${delay}` : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function GanttContent() {
  const { t, i18n } = useTranslation();

  const { projectId, project, isLoading, isError: projectError, error: projectErr, refetch: refetchProject } = useProject();
  const { has } = usePermission(projectId);
  const canView = has("view_activities");
  const canEdit = has("edit_activities") && project?.status !== "archived";
  const toast = useToast();
  const qc = useQueryClient();
  const containerRef = useRef<HTMLDivElement>(null);
  const ganttRef = useRef<Gantt | null>(null);

  const [viewMode, setViewMode] = useState<"Day" | "Week" | "Month" | "Year">("Week");
  const [criticalOnly, setCriticalOnly] = useState(false);
  const [showBaselineCompare, setShowBaselineCompare] = useState(true);
  const [baselineId, setBaselineId] = useState("");
  const [selectedTask, setSelectedTask] = useState<GanttTask | null>(null);
  const [snapshotName, setSnapshotName] = useState("");
  const tourSteps = useMemo(() => buildProjectScheduleGanttTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "project-schedule-gantt",
    steps: tourSteps,
    autoStart: false,
  });

  const {
    data,
    isLoading: loadingGantt,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["gantt", projectId, baselineId],
    queryFn: () => fetchGantt(projectId, baselineId || undefined),
    enabled: Boolean(project) && canView,
  });

  const { data: baselines = [] } = useQuery({
    queryKey: ["baselines", projectId],
    queryFn: () => fetchBaselines(projectId),
    enabled: Boolean(project) && canView,
  });

  const approveLockMut = useMutation({
    mutationFn: (id: string) => approveLockBaseline(projectId, id),
    onSuccess: () => {
      toast.success(t("schedule.approveLockSuccess"));
      void qc.invalidateQueries({ queryKey: ["baselines", projectId] });
      void qc.invalidateQueries({ queryKey: ["gantt", projectId] });
    },
    onError: (e: Error) =>
      toast.error(e.message || t("schedule.approveLockError")),
  });

  const createSnapshotMut = useMutation({
    mutationFn: () =>
      createBaseline(projectId, {
        version_name: snapshotName.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success(t("common.success"));
      setSnapshotName("");
      void qc.invalidateQueries({ queryKey: ["baselines", projectId] });
      void qc.invalidateQueries({ queryKey: ["gantt", projectId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const { data: selectedActivity } = useQuery({
    queryKey: ["activity", projectId, selectedTask?.activity_id],
    queryFn: () => fetchActivity(projectId, selectedTask!.activity_id),
    enabled: Boolean(selectedTask?.activity_id),
  });

  const chartTasks =
    data?.tasks
      ?.filter((t) => t.start && t.end)
      .filter((t) => !criticalOnly || t.is_critical) ?? [];

  useEffect(() => {
    if (!data?.tasks?.length || !containerRef.current) return;
    const taskByCode = new Map(data.tasks.map((t) => [t.id, t]));
    const milestoneLabel = t("scheduleImport.milestone", "Milestone");
    const tasks = data.tasks
      .filter((task) => task.start && task.end)
      .filter((task) => !criticalOnly || task.is_critical)
      .map((task) => ({
        id: task.id,
        name: `${task.wbs_code ? `${task.wbs_code} — ` : ""}${task.name}${task.is_milestone ? ` · ${milestoneLabel}` : ""}`,
        start: task.start!,
        end: task.end!,
        progress: task.progress,
        dependencies: task.dependencies || undefined,
        custom_class:
          task.is_critical
            ? "bar-critical"
            : task.status === "completed"
              ? "bar-done"
              : "bar-normal",
      }));

    if (tasks.length === 0) return;

    containerRef.current.innerHTML = "";
    ganttRef.current = new Gantt(containerRef.current, tasks, {
      view_mode: viewMode,
      language: i18n.language === "en" ? "en" : "fa",
      readonly: true,
      bar_height: 24,
      padding: 18,
      on_click: (task) => {
        const row = taskByCode.get(task.id);
        if (row) setSelectedTask(row);
      },
    });
  }, [data, viewMode, criticalOnly, t, i18n.language]);

  const exportPdf = async () => {
    const blob = await downloadGanttPdf(projectId, baselineId || undefined);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "gantt.pdf";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isLoading || loadingGantt) return <LoadingSkeleton rows={12} />;
  if (projectError) return <QueryErrorState error={projectErr} onRetry={refetchProject} />;
  if (!project) return <NotFoundState title={t("common.projectNotFound")} />;
  if (!canView) {
    return (
      <AccessDenied
        title={t("common.accessDenied")}
        description={t("pages.gantt.accessDeniedDescription", {
          defaultValue: "برای مشاهده گانت به مجوز مشاهده فعالیت‌ها نیاز است.",
        })}
      />
    );
  }
  if (isError) {
    return <QueryErrorState error={error} onRetry={() => void refetch()} />;
  }

  return (
    <div className="space-y-4">
      <Breadcrumb
        items={[
          { label: t("nav.sidebarProjects"), href: `/${PATHS.PROJECT}` },
          {
            label: project.project_name,
            href: `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_OVERVIEW}`,
          },
          { label: t("pages.gantt.title") },
        ]}
      />
      <PageHeader
        title={t("pages.gantt.title")}
        subtitle={project.project_name}
        actions={<ProductTourButton onClick={startTour} />}
      />

      <WbsEmptyBanner projectId={projectId} />

      <div data-tour="gantt-toolbar" className="flex flex-wrap items-end gap-3">
        <Select
          name="gantt_baseline"
          label={t("schedule.baseline")}
          value={baselineId || "current"}
          onChange={(e) =>
            setBaselineId(e.target.value === "current" ? "" : e.target.value)
          }
          options={[
            { value: "current", label: t("schedule.baselineCurrent") },
            ...(data?.baselines ?? []).map((b) => ({
              value: b.id,
              label: `${b.name}${b.is_current ? ` (${t("schedule.current")})` : ""}${b.is_locked ? ` [${t("schedule.baselineLocked")}]` : ""}`,
            })),
          ]}
          fieldClassName="min-w-[12rem]"
        />
        {(["Day", "Week", "Month", "Year"] as const).map((mode) => (
          <Button
            key={mode}
            variant={viewMode === mode ? "primary" : "secondary"}
            size="sm"
            onClick={() => setViewMode(mode)}
          >
            {t(`schedule.viewMode.${mode}`)}
          </Button>
        ))}
        <Button
          variant="secondary"
          size="sm"
          onClick={() => ganttRef.current?.scroll_current?.()}
        >
          {t("schedule.today")}
        </Button>
        <Checkbox
          name="critical_only"
          label={t("schedule.criticalOnly")}
          checked={criticalOnly}
          onChange={(e) =>
            setCriticalOnly(
              Boolean((e.target as unknown as { value: boolean }).value),
            )
          }
          fieldClassName="pb-2"
        />
        <Checkbox
          name="show_baseline_compare"
          label={t("schedule.baselineCompare")}
          checked={showBaselineCompare}
          onChange={(e) =>
            setShowBaselineCompare(
              Boolean((e.target as unknown as { value: boolean }).value),
            )
          }
          fieldClassName="pb-2"
        />
        <Button variant="secondary" size="sm" onClick={() => void exportPdf()}>
          {t("schedule.exportPdf")}
        </Button>
      </div>

      {data?.baseline_name ? (
        <p className="text-sm text-muted-foreground">
          {t("schedule.baseline")}: {data.baseline_name}
        </p>
      ) : null}

      {data?.critical_path && !data.critical_path.valid ? (
        <div
          className="rounded-md border border-warning-500/40 bg-warning-500/10 px-3 py-2 text-sm text-warning-800 dark:text-warning-300"
          role="status"
          data-testid="gantt-critical-path-invalid"
        >
          {t("schedule.criticalPathNotValid")}
          {data.critical_path.reason_codes?.map((code) => (
            <span key={code} className="ms-2">
              {t(`schedule.criticalReasons.${code}`, code)}
            </span>
          ))}
        </div>
      ) : null}

      <section className="space-y-3 rounded-lg border p-4" data-testid="baseline-lock-panel" data-tour="gantt-baselines">
        <h2 className="text-base font-medium">{t("schedule.baseline")}</h2>
        {baselines.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("common.empty")}</p>
        ) : (
          <ul className="divide-y rounded-md border text-sm">
            {baselines.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
              >
                <div>
                  <span className="font-medium">
                    {b.version_name || b.id.slice(0, 8)}
                  </span>
                  {b.is_current ? (
                    <span className="ms-2 text-xs text-muted-foreground">({t("schedule.current")})</span>
                  ) : null}
                  <span className="ms-2 text-xs text-muted-foreground">
                    {b.is_locked
                      ? t("schedule.baselineLocked")
                      : t("schedule.baselineUnlocked")}
                  </span>
                </div>
                {canEdit && !b.is_locked ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={approveLockMut.isPending}
                    onClick={() => approveLockMut.mutate(b.id)}
                  >
                    {t("schedule.approveLock")}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {canEdit ? (
          <div className="flex flex-wrap items-end gap-2">
            <Input
              placeholder={t("schedule.createSnapshot")}
              value={snapshotName}
              onChange={(e) => setSnapshotName(e.target.value)}
              className="max-w-xs"
            />
            <Button
              size="sm"
              variant="secondary"
              disabled={createSnapshotMut.isPending}
              onClick={() => createSnapshotMut.mutate()}
            >
              {t("schedule.createSnapshot")}
            </Button>
          </div>
        ) : null}
      </section>

      <div data-tour="gantt-chart" className="space-y-4">
        {chartTasks.length === 0 ? (
          <EmptyState
            title={t("schedule.ganttEmptyTitle")}
            description={t("schedule.ganttEmptyDescription")}
          />
        ) : (
          <div
            className="gantt-container overflow-x-auto rounded-lg border p-4"
            ref={containerRef}
          />
        )}

        {showBaselineCompare && chartTasks.length > 0 ? (
          <BaselineComparisonTable tasks={chartTasks} />
        ) : null}
      </div>

      <div data-tour="gantt-change-requests">
        <ChangeRequestPanel projectId={projectId} canEdit={canEdit} />
      </div>

      <style>{`
        .bar-critical .bar { fill: var(--palette-danger-600) !important; }
        .bar-done .bar { fill: var(--palette-success-600) !important; }
        .bar-normal .bar { fill: var(--palette-info-600) !important; }
        .gantt-container .grid-row { direction: ${i18n.dir()}; }
      `}</style>

      {selectedTask ? (
        <Drawer
          isOpen
          onClose={() => setSelectedTask(null)}
          title={selectedTask.name}
        >
          <dl className="grid gap-2 text-sm">
            <div><dt className="text-muted-foreground">{t("schedule.wbsCode")}</dt><dd>{selectedTask.wbs_code || "—"}</dd></div>
            <div><dt className="text-muted-foreground">{t("schedule.colPlannedStart")}</dt><dd>{selectedTask.start ? formatDisplayDate(selectedTask.start) : "—"}</dd></div>
            <div><dt className="text-muted-foreground">{t("schedule.colPlannedFinish")}</dt><dd>{selectedTask.end ? formatDisplayDate(selectedTask.end) : "—"}</dd></div>
            <div><dt className="text-muted-foreground">{t("schedule.colBaselineStart")}</dt><dd>{selectedTask.baseline_start ? formatDisplayDate(selectedTask.baseline_start) : "—"}</dd></div>
            <div><dt className="text-muted-foreground">{t("schedule.colBaselineFinish")}</dt><dd>{selectedTask.baseline_end ? formatDisplayDate(selectedTask.baseline_end) : "—"}</dd></div>
            <div><dt className="text-muted-foreground">{t("schedule.progress")}</dt><dd>{selectedTask.progress}%</dd></div>
            <div><dt className="text-muted-foreground">{t("common.owner")}</dt><dd>{selectedTask.responsible || "—"}</dd></div>
            {selectedActivity ? (
              <div><dt className="text-muted-foreground">{t("common.status")}</dt><dd>{selectedActivity.status}</dd></div>
            ) : null}
          </dl>
          <p className="mt-4 text-xs text-muted-foreground">{t("schedule.ganttDrawerHint")}</p>
        </Drawer>
      ) : null}
    </div>
  );
}

export default function ProjectScheduleGanttPage() {
  const { t, i18n } = useTranslation();
  const { projectId = "" } = useParams();
  return (
    <ProjectProvider projectId={projectId}>
      <main className="page-main page-shell mx-auto max-w-[100vw] px-4 py-8">
        <GanttContent />
      </main>
    </ProjectProvider>
  );
}
