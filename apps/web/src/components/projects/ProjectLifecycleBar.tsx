import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useAuth } from "@/app/contexts/auth-context";
import { usePermission } from "@/app/contexts/project-context";
import { ApiRequestError } from "@/app/lib/api-client";
import { PATHS } from "@/app/routeVars";
import {
  approveProject,
  archiveProject,
  completeProject,
  type ProjectDetail,
  rejectProject,
  submitProject,
  suspendProject,
  withdrawProject,
} from "@/app/lib/api/projects";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

type LifecycleAction =
  | "submit"
  | "withdraw"
  | "approve"
  | "reject"
  | "suspend"
  | "complete"
  | "archive";

interface Props {
  project: ProjectDetail;
}

export function ProjectLifecycleBar({ project }: Props) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { has } = usePermission(project.project_id);
  const canEdit = has("edit_project");
  const canApprove = has("approve_project");
  const canManageMembers = has("manage_members");
  const isSubmitter = Boolean(
    project.approval_submitted_by &&
      user?.id &&
      String(project.approval_submitted_by) === String(user.id),
  );
  const missingIndependentApprover = project.has_independent_approver === false;

  const run = useMutation({
    mutationFn: async (action: LifecycleAction) => {
      const id = project.project_id;
      switch (action) {
        case "submit":
          return submitProject(id);
        case "withdraw":
          return withdrawProject(id);
        case "approve":
          return approveProject(id);
        case "reject":
          return rejectProject(id);
        case "suspend":
          return suspendProject(id);
        case "complete":
          return completeProject(id);
        case "archive":
          return archiveProject(id);
        default: {
          const _exhaustive: never = action;
          throw new Error(`Unknown action ${_exhaustive}`);
        }
      }
    },
    onSuccess: () => {
      toast.success(t("project.lifecycleUpdated", "وضعیت پروژه به‌روز شد"));
      void queryClient.invalidateQueries({ queryKey: ["project", project.project_id] });
    },
    onError: (err: Error) => {
      if (err instanceof ApiRequestError && err.code === "activation_gates_failed") return;
      toast.error(err.message);
    },
  });

  const activationError = run.error instanceof ApiRequestError &&
    run.error.code === "activation_gates_failed" ? run.error : null;
  const details = activationError?.details;
  const missing = details && typeof details === "object" && "missing" in details &&
    Array.isArray(details.missing) ? details.missing.filter((item): item is string => typeof item === "string") : [];
  const requirementMessages = new Map([
    ["project_manager", t("project.activationMissingManager")],
    ["scope_description", t("project.activationMissingScope")],
    ["budget_approved", t("project.activationMissingAmount")],
  ]);
  const status = project.status;
  const busy = run.isPending;
  if (!canEdit && !canApprove) return null;

  return (
    <div
      className="velora-surface mb-5 flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm empty:hidden"
      data-testid="project-lifecycle-bar"
    >
      {activationError ? (
        <div
          role="alert"
          className="w-full space-y-2 rounded-md border border-danger-500/50 bg-danger-50 p-3 text-sm text-danger-900 dark:bg-danger-950 dark:text-danger-100"
        >
          <p className="font-semibold">{t("project.activationIncomplete")}</p>
          {missing.length > 0 ? (
            <ul className="list-disc space-y-1 ps-5">
              {Array.from(new Set(missing)).map((field) => (
                <li key={field}>{requirementMessages.get(field) ?? t("project.activationMissingOther")}</li>
              ))}
            </ul>
          ) : null}
          <p>{t("project.activationCompletionHint")}</p>
          {canEdit ? (
            <Link
              to={`/${PATHS.PROJECT}/${project.project_id}/${PATHS.PROJECT_SETTINGS}`}
              className="inline-flex rounded font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t("project.completeActivationInfo")}
            </Link>
          ) : <p>{t("project.activationContactEditor")}</p>}
        </div>
      ) : null}
      {missingIndependentApprover &&
      ((canEdit && status === "draft") || (isSubmitter && status === "pending_approval")) ? (
        <div
          role="status"
          data-testid="project-no-approver-warning"
          className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-warning-300/80 border-s-[3px] border-s-warning-500 bg-warning-50/85 px-3 py-2 text-xs text-warning-900 dark:border-warning-800/80 dark:border-s-warning-400 dark:bg-warning-950/40 dark:text-warning-100"
        >
          <span>{t("project.noApproverWarning")}</span>
          {canManageMembers ? (
            <Link
              to={`/${PATHS.PROJECT}/${project.project_id}/${PATHS.PROJECT_SETTINGS}/${PATHS.PROJECT_MEMBERS}`}
              className="inline-flex shrink-0 rounded font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t("project.manageProjectMembers")}
            </Link>
          ) : null}
        </div>
      ) : null}
      {canEdit && status === "draft" ? (
        <Button
          type="button"
          size="sm"
          className="max-sm:min-h-11"
          variant="default"
          disabled={busy}
          data-testid="project-submit-btn"
          onClick={() => run.mutate("submit")}
        >
          {t("project.submitForApproval", "ارسال برای تصویب")}
        </Button>
      ) : null}
      {status === "pending_approval" && isSubmitter ? (
        <>
          <span
            className="text-xs text-muted-foreground"
            data-testid="project-sod-hint"
          >
            {t("project.sodApprovalHint")}
          </span>
          {canEdit ? (
            <Button
              type="button"
              size="sm"
              className="max-sm:min-h-11"
              variant="outline"
              disabled={busy}
              data-testid="project-withdraw-btn"
              onClick={() => run.mutate("withdraw")}
            >
              {t("project.withdrawSubmission", "لغو ارسال")}
            </Button>
          ) : null}
        </>
      ) : null}
      {canApprove && status === "pending_approval" && !isSubmitter ? (
        <>
          <Button
            type="button"
            size="sm"
            className="max-sm:min-h-11"
            variant="success"
            disabled={busy}
            data-testid="project-approve-btn"
            onClick={() => run.mutate("approve")}
          >
            {t("project.approve", "تصویب و فعال‌سازی")}
          </Button>
          <Button
            type="button"
            size="sm"
            className="max-sm:min-h-11"
            variant="destructive"
            disabled={busy}
            data-testid="project-reject-btn"
            onClick={() => run.mutate("reject")}
          >
            {t("project.reject", "رد")}
          </Button>
        </>
      ) : null}
      {canEdit && status === "active" ? (
        <>
          <Button
            type="button"
            size="sm"
            className="max-sm:min-h-11"
            variant="outline"
            disabled={busy}
            onClick={() => run.mutate("suspend")}
          >
            {t("project.suspend", "تعلیق")}
          </Button>
          <Button
            type="button"
            size="sm"
            className="max-sm:min-h-11"
            variant="outline"
            disabled={busy}
            onClick={() => run.mutate("complete")}
          >
            {t("project.complete", "خاتمه")}
          </Button>
        </>
      ) : null}
      {canEdit && (status === "completed" || status === "active" || status === "suspended") ? (
        <Button
          type="button"
          size="sm"
          className="max-sm:min-h-11"
          variant="outline"
          disabled={busy}
          onClick={() => run.mutate("archive")}
        >
          {t("project.archive", "بایگانی")}
        </Button>
      ) : null}
    </div>
  );
}
