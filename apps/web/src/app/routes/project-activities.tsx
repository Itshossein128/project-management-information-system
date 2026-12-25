import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { Calendar, ChevronDown } from "lucide-react";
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
  const [calendarOpenMobile, setCalendarOpenMobile] = useState(false);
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
      <div className="mb-5" data-tour="project-activities-calendar">
        <button
          type="button"
          onClick={() => setCalendarOpenMobile((v) => !v)}
          aria-expanded={calendarOpenMobile}
          className="mb-2 flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm font-medium text-foreground shadow-2xs sm:hidden"
        >
          <span className="inline-flex items-center gap-2">
            <Calendar className="size-4 text-muted-foreground" aria-hidden="true" />
            <span>{t("schedule.workingCalendar", "مدیریت تقویم کاری")}</span>
          </span>
          <ChevronDown
            className={`size-4 text-muted-foreground transition-transform ${calendarOpenMobile ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
        <div className={calendarOpenMobile ? "block" : "hidden sm:block"}>
          <WorkingCalendarPanel projectId={projectId} />
        </div>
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
