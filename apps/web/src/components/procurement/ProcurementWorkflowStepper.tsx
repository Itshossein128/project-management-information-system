import { useTranslation } from "react-i18next";
import type { RequisitionScope, WorkflowStep } from "~/lib/api/procurement";
import { formatDisplayDateTime } from "@/app/lib/jalali-utils";
import { WorkflowStepper, type WorkflowStepperItem } from "@/components/ui/workflow-stepper";

interface Props {
  timeline: WorkflowStep[];
  scope: RequisitionScope;
  status: string;
}

/** Parse "3/8" progress string into a 0–100 percentage for progress bars. */
export function workflowProgressPercent(progress: string | null | undefined): number {
  if (!progress) return 0;
  const [done, total] = progress.split("/").map(Number);
  if (!total || Number.isNaN(done) || Number.isNaN(total)) return 0;
  return Math.min(100, Math.round((done / total) * 100));
}

export function ProcurementWorkflowStepper({ timeline, scope, status }: Props) {
  const { t } = useTranslation();

  if (!timeline.length) return null;

  const steps: WorkflowStepperItem[] = timeline.map((step) => ({
    key: step.code,
    label: step.label,
    state: step.state,
    title:
      step.state === "skipped" && scope === "workshop"
        ? t("pages.procurement.approval.skippedWorkshopTooltip")
        : undefined,
    badgeText:
      step.state === "skipped" ? t("pages.procurement.approval.skipped") : undefined,
    meta:
      step.state === "completed" && step.completed_at ? (
        <>
          <p>{formatDisplayDateTime(step.completed_at)}</p>
          {step.completed_by_name ? (
            <p className="truncate">{step.completed_by_name}</p>
          ) : null}
        </>
      ) : undefined,
  }));

  return (
    <div className="rounded-lg border border-border bg-card p-4" data-testid="procurement-workflow-stepper">
      <h3 className="mb-3 text-sm font-medium">{t("pages.procurement.approval.stepperTitle")}</h3>
      <WorkflowStepper steps={steps} />
      {(status === "approved" || status === "rejected") && (
        <p className="mt-2 px-2 text-xs text-muted-foreground">
          {status === "approved"
            ? t("pages.procurement.approval.terminal.approved")
            : t("pages.procurement.approval.terminal.rejected")}
        </p>
      )}
    </div>
  );
}
