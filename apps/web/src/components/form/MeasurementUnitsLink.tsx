import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAuth } from "@/app/contexts/auth-context";
import { PATHS } from "@/app/routeVars";
import { ROLES } from "@/config/roles";

export function MeasurementUnitsLink() {
  const { t } = useTranslation();
  const { user, hasRole } = useAuth();
  const canManage = Boolean(user?.is_superuser) ||
    hasRole(ROLES.ADMIN) || hasRole(ROLES.HR) || hasRole(ROLES.BUSINESS_SETUP);
  if (!canManage) return null;

  return (
    <Link
      to={`/${PATHS.SETTINGS}/${PATHS.SETTINGS_ORG_REFS}#measurement-units`}
      target="_blank"
      rel="noopener"
      className="text-xs font-medium text-primary underline"
    >
      {t("centralData.manageMeasurementUnits")}
    </Link>
  );
}
