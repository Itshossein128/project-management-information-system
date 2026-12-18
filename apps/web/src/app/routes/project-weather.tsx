import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ProjectProvider, useProject } from "@/app/contexts/project-context";
import { PATHS } from "@/app/routeVars";
import {
  Breadcrumb,
  LoadingSkeleton,
  PageHeader,
} from "@/components/layout/page-header";
import { NotFoundState } from "@/components/layout/empty-state";
import { WeatherLogGrid } from "@/components/weather/weather-log-grid";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildProjectWeatherTour } from "@/components/tour/completed-tours";

function WeatherPageContent() {
  const { t } = useTranslation();

  const { projectId, project, isLoading } = useProject();
  const tourSteps = useMemo(() => buildProjectWeatherTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "project-weather",
    steps: tourSteps,
    autoStart: false,
  });

  if (isLoading) return <LoadingSkeleton rows={6} />;
  if (!project) return <NotFoundState title={t("common.projectNotFound")} />;

  return (
    <>
      <Breadcrumb
        items={[
          { label: "پروژه‌ها", href: `/${PATHS.PROJECT}` },
          {
            label: project.project_name,
            href: `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_OVERVIEW}`,
          },
          { label: "وضعیت جوی" },
        ]}
      />
      <div data-tour="project-weather-header">
        <PageHeader
          title={t("pages.weather.title")}
          subtitle={t("pages.weather.subtitle")}
          actions={<ProductTourButton onClick={startTour} />}
        />
      </div>
      <div data-tour="project-weather-grid">
        <WeatherLogGrid projectId={projectId} />
      </div>
    </>
  );
}

export default function ProjectWeatherPage() {
  const { t, i18n } = useTranslation();
  const { projectId = "" } = useParams();

  return (
    <main className='page-main page-shell mx-auto  px-4 py-8'>
      <ProjectProvider projectId={projectId}>
        <WeatherPageContent />
      </ProjectProvider>
    </main>
  );
}
