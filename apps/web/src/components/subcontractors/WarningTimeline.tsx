import { useTranslation } from "react-i18next";
import { jalaliToIso } from "@/app/lib/jalali-utils";
import {
  WARNING_TYPE_COLORS,
  type SubcontractorWarning,
} from "@/app/lib/api/subcontractors";
import { Button } from "@/components/ui/sprint-button";

interface Props {
  warnings: SubcontractorWarning[];
  canEdit: boolean;
  onResolve: (w: SubcontractorWarning) => void;
}

export function WarningTimeline({ warnings, canEdit, onResolve }: Props) {
  const { t, i18n } = useTranslation();
  const formatWarningDate = (value: string | null | undefined) => {
    if (!value) return value ?? "";
    return i18n.language.startsWith("en") ? jalaliToIso(value) : value;
  };

  if (!warnings.length) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("pages.subcontractors.noWarnings")}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {warnings.map((w) => (
        <div
          key={w.id}
          className={`rounded-lg border p-4 ${w.resolved ? "opacity-60" : ""}`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded px-2 py-0.5 text-xs font-medium ${WARNING_TYPE_COLORS[w.warning_type] ?? ""}`}
            >
              {t(`pages.subcontractors.warningTypes.${w.warning_type}`, w.warning_type)}
            </span>
            <span className="text-sm text-muted-foreground" data-testid="warning-date">
              {formatWarningDate(w.warning_date)}
            </span>
            {w.resolved ? (
              <span className="text-xs text-muted-foreground line-through" data-testid="warning-resolved-date">
                {t("pages.subcontractors.resolvedOn", { date: formatWarningDate(w.resolved_date) })}
              </span>
            ) : (
              <span className="rounded bg-danger-100 px-2 py-0.5 text-xs text-danger-800">
                {t("pages.subcontractors.unresolved")}
              </span>
            )}
          </div>
          <p className={`mt-2 text-sm ${w.resolved ? "line-through" : ""}`}>{w.reason}</p>
          {!w.resolved && canEdit ? (
            <Button variant="secondary" size="sm" className="mt-2" onClick={() => onResolve(w)}>
              {t("pages.subcontractors.submitResolve")}
            </Button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
