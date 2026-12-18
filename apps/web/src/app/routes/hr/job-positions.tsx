import { Button } from "@/components/form";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildHrJobPositionsTour } from "@/components/tour/completed-tours";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useAuth } from "@/app/contexts/auth-context";
import { PATHS } from "@/app/routeVars";
import { useEffect, useMemo } from "react";

/**
 * Placeholder for job positions; extend when the API exists.
 */
export default function HrJobPositionsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isAuthenticated, isLoading } = useAuth();
  const tourSteps = useMemo(() => buildHrJobPositionsTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "hr-job-positions",
    steps: tourSteps,
    autoStart: false,
  });

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      navigate("/login", { replace: true });
    }
  }, [isLoading, isAuthenticated, navigate]);

  if (isLoading || !isAuthenticated) {
    return null;
  }

  return (
    <div className="page-main max-w-2xl" id="container-hrJobPositions" data-tour="hr-job-positions-overview">
      <div className="mb-4 flex items-center justify-between gap-2">
        <Button
          id="button-backToHrHub"
          variant="ghost"
          size="sm"
          type="button"
          onClick={() => navigate(`/${PATHS.HR}`)}
        >
          {t("common.back")}
        </Button>
        <ProductTourButton onClick={startTour} />
      </div>
      <h1
        className="mb-2 text-xl font-semibold"
        id="text-hrJobPositionsTitle"
      >
        {t("hrJobPositions.title")}
      </h1>
      <p className="text-muted-foreground" id="text-hrJobPositionsBody">
        {t("hrJobPositions.placeholder")}
      </p>
    </div>
  );
}
