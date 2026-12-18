import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ProjectProvider, useProject } from "@/app/contexts/project-context";
import { PATHS } from "@/app/routeVars";
import { ActivitiesGrid } from "@/components/activities/activities-grid";
import { Breadcrumb, LoadingSkeleton, PageHeader } from "@/components/layout/page-header";
import { NotFoundState } from "@/components/layout/empty-state";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { WorkingCalendarPanel } from "@/components/schedule/WorkingCalendarPanel";
import { WbsEmptyBanner } from "@/components/wbs/wbs-empty-banner";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildProjectActivitiesTour } from "@/components/tour/completed-tours";

function ActivitiesPageContent() {
  const { t } = useTranslation();

  const { projectId, project, isLoading, isError, error, refetch } = useProject();
  const tourSteps = useMemo(() => buildProjectActivitiesTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "project-activities",
    steps: tourSteps,
    autoStart: false,
  });

  if (isLoading) return <LoadingSkeleton rows={6} />;
  if (isError) return <QueryErrorState error={error} onRetry={refetch} />;
  if (!project) return <NotFoundState title={t("common.projectNotFound")} />;

  return (
    <>
      <Breadcrumb
        items={[
          { label: t("nav.sidebarProjects"), href: `/${PATHS.PROJECT}` },
          {
            label: project.project_name,
            href: `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_OVERVIEW}`,
          },
          { label: t("nav.projectActivities") },
        ]}
      />
      <div data-tour="project-activities-header">
        <PageHeader
          title={t("pages.activities.title")}
          subtitle={t("pages.activities.subtitle")}
          actions={<ProductTourButton onClick={startTour} />}
        />
      </div>
      <div className="mb-4">
        <WbsEmptyBanner projectId={projectId} />
      </div>
      <div className="mb-6" data-tour="project-activities-calendar">
        <WorkingCalendarPanel projectId={projectId} />
      </div>
      <div data-tour="project-activities-grid">
        <ActivitiesGrid projectId={projectId} />
      </div>
    </>
  );
}

export default function ProjectActivitiesPage() {
  const { t, i18n } = useTranslation();
  const { projectId = "" } = useParams();

  return (
    <main className='page-main page-shell mx-auto  px-4 py-8'>
      <ProjectProvider projectId={projectId}>
        <ActivitiesPageContent />
      </ProjectProvider>
    </main>
  );
}
