import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import { useMemo, useState } from "react";
import { ProjectProvider, usePermission, useProject } from "@/app/contexts/project-context";
import { apiJson } from "@/app/lib/api-client";
import { fetchWBSTree, type WBSNode } from "@/app/lib/api/wbs";
import { PATHS } from "@/app/routeVars";
import { WBSNodeRow } from "@/components/wbs/wbs-node";
import { WbsEmptyState } from "@/components/wbs/wbs-empty-state";
import { WbsPackageMetaWarning } from "@/components/wbs/wbs-package-meta-warning";
import { MspImportWizard } from "@/components/wbs/msp-import-wizard";
import { SaveAsTemplateModal } from "@/components/templates/save-as-template-modal";
import { EmptyState } from "@/components/layout/empty-state";
import {
  Breadcrumb,
  LoadingSkeleton,
  PageHeader,
} from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { Button } from "@/components/ui/sprint-button";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildProjectWbsTour } from "@/components/tour/completed-tours";

function collectLeafPackages(nodes: WBSNode[]): WBSNode[] {
  return nodes.flatMap((n) =>
    n.children.length === 0 ? [n] : collectLeafPackages(n.children),
  );
}

function ProjectWBSContent() {
  const { t } = useTranslation();

  const { projectId, project, isLoading: projectLoading, isError: projectError, error: projectErr, refetch: refetchProject } = useProject();
  const { has } = usePermission(projectId);
  const canEditWBS = has("edit_wbs") && project?.status !== "archived";
  const qc = useQueryClient();
  const [mspOpen, setMspOpen] = useState(false);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const tourSteps = useMemo(() => buildProjectWbsTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "project-wbs",
    steps: tourSteps,
    autoStart: false,
  });

  const { data: tree = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["wbs", projectId],
    queryFn: () => fetchWBSTree(projectId),
    enabled: Boolean(project),
  });

  const leafPackages = useMemo(() => collectLeafPackages(tree), [tree]);
  const { data: scheduleStatus } = useQuery({
    queryKey: ["schedule-status", projectId],
    queryFn: () => apiJson<{
      critical_path?: { valid?: boolean };
      milestones?: unknown[];
      delays?: { delay_days?: number | null }[];
    }>(`/${PATHS.API_PROJECTS}/${projectId}/schedule-status/`),
    enabled: Boolean(projectId && project),
  });

  if (projectLoading) return <LoadingSkeleton rows={10} />;
  if (projectError) return <QueryErrorState error={projectErr} onRetry={refetchProject} />;

  return (
    <>
      <Breadcrumb
        items={[
          { label: t("nav.sidebarProjects"), href: `/${PATHS.PROJECT}` },
          {
            label: project?.project_name ?? t("nav.projectOverview"),
            href: `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_OVERVIEW}`,
          },
          { label: "WBS" },
        ]}
      />
      {scheduleStatus ? (
        <section
          data-testid="wbs-schedule-summary"
          data-tour="project-wbs-summary"
          aria-label={t("schedule.wbsSummaryTitle")}
          className="mb-5 grid grid-cols-2 gap-2.5 sm:mb-6 sm:grid-cols-3 sm:gap-3"
        >
          {[
            {
              label: t("schedule.wbsSummaryTitle"),
              value: scheduleStatus.critical_path?.valid
                ? t("schedule.criticalPathValid")
                : t("schedule.criticalPathNotValid"),
              tone: scheduleStatus.critical_path?.valid
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-amber-700 dark:text-amber-400",
              spanMobile: true,
            },
            { label: t("schedule.colMilestone"), value: String(scheduleStatus.milestones?.length ?? 0), spanMobile: false },
            { label: t("schedule.colDelay"), value: String(scheduleStatus.delays?.length ?? 0), spanMobile: false },
          ].map((s) => (
            <div key={s.label} className={`rounded-xl border border-border bg-card p-3 shadow-sm sm:p-4 ${s.spanMobile ? "col-span-2 sm:col-span-1" : ""}`}>
              <p className="text-xs text-muted-foreground">{s.label}</p>
              <p className={`mt-1 text-lg font-semibold tabular-nums ${s.tone ?? ""}`}>{s.value}</p>
            </div>
          ))}
        </section>
      ) : null}
      <div data-tour="project-wbs-header">
        <PageHeader
          title={t("pages.wbs.title")}
          subtitle={!canEditWBS ? t("common.readOnly") : undefined}
          actions={
            <div className='flex flex-wrap items-center gap-2'>
              <ProductTourButton onClick={startTour} />
              {canEditWBS ? (
                <>
                  <Button
                    variant='secondary'
                    onClick={() => setSaveTemplateOpen(true)}
                  >
                    {t("wbs.saveAsTemplate")}
                  </Button>
                  <Button
                    variant='secondary'
                    onClick={() => setMspOpen(true)}
                    data-testid="msp-import-btn"
                  >
                    {t("wbs.importFromMsp")}
                  </Button>
                </>
              ) : null}
            </div>
          }
        />
      </div>

      <div data-tour="project-wbs-tree">
      {isLoading ? (
        <LoadingSkeleton rows={10} />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => void refetch()} />
      ) : tree.length === 0 ? (
        canEditWBS ? (
          <>
            <p className="mb-3 text-sm text-muted-foreground" data-testid="wbs-empty-warning">
              {t("wbs.emptyWarning")}
            </p>
            <WbsEmptyState
              projectId={projectId}
              onCreated={() =>
                void qc.invalidateQueries({ queryKey: ["wbs", projectId] })
              }
            />
          </>
        ) : (
          <EmptyState
            title={t("pages.wbs.empty")}
            description={t("wbs.readOnlyEmptyDescription")}
          />
        )
      ) : (
        <div role="tree" className="space-y-3">
          <WbsPackageMetaWarning nodes={leafPackages} />
          <div className='overflow-x-auto rounded-xl border border-border bg-card shadow-sm'>
            <div className='min-w-[40rem]'>
              {tree.map((node) => (
                <WBSNodeRow
                  key={node.wbs_id}
                  node={node}
                  projectId={projectId}
                  canEdit={canEditWBS}
                />
              ))}
            </div>
          </div>
        </div>
      )}
      </div>

      {canEditWBS ? (
        <>
          <MspImportWizard
            open={mspOpen}
            onOpenChange={setMspOpen}
            projectId={projectId}
            onComplete={() =>
              void qc.invalidateQueries({ queryKey: ["wbs", projectId] })
            }
          />
          <SaveAsTemplateModal
            open={saveTemplateOpen}
            onOpenChange={setSaveTemplateOpen}
            projectId={projectId}
          />
        </>
      ) : null}
    </>
  );
}

function useProjectParams() {
  const { projectId = "" } = useParams();
  return { projectId };
}

export default function ProjectWBSPage() {
  const { t, i18n } = useTranslation();
  const { projectId } = useProjectParams();

  return (
    <main className='page-main page-shell mx-auto  px-4 py-8'>
      <ProjectProvider projectId={projectId}>
        <ProjectWBSContent />
      </ProjectProvider>
    </main>
  );
}
