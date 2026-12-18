import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ProjectProvider, useProject } from "@/app/contexts/project-context";
import { PATHS } from "@/app/routeVars";
import { BarriersGrid } from "@/components/barriers/BarriersGrid";
import {
  Breadcrumb,
  LoadingSkeleton,
  PageHeader,
} from "@/components/layout/page-header";
import { NotFoundState } from "@/components/layout/empty-state";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildProjectBarriersTour } from "@/components/tour/completed-tours";

function BarriersContent() {
  const { t } = useTranslation();

  const { projectId, project, isLoading } = useProject();
  const tourSteps = useMemo(() => buildProjectBarriersTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "project-barriers",
    steps: tourSteps,
    autoStart: false,
  });
  if (isLoading) return <LoadingSkeleton rows={6} />;
  if (!project) return <NotFoundState title={t("common.projectNotFound")} />;
  return (
    <>
      <div data-tour="project-barriers-header">
        <PageHeader
          title={t("pages.barriers.title")}
          subtitle={t("pages.barriers.subtitle")}
          actions={<ProductTourButton onClick={startTour} />}
        />
      </div>
      <div data-tour="project-barriers-grid">
        <BarriersGrid projectId={projectId} />
      </div>
    </>
  );
}

export default function ProjectBarriersPage() {
  const { t, i18n } = useTranslation();
  const { projectId = "" } = useParams();
  return (
    <main className='page-main page-shell mx-auto  px-4 py-8'>
      <ProjectProvider projectId={projectId}>
        <Breadcrumb
          items={[
            { label: "پروژه‌ها", href: `/${PATHS.PROJECT}` },
            { label: "موانع و مشکلات" },
          ]}
        />
        <BarriersContent />
      </ProjectProvider>
    </main>
  );
}
