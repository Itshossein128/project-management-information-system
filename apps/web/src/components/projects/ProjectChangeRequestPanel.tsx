import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FileEdit, GitPullRequest } from "lucide-react";
import { usePermission } from "@/app/contexts/project-context";
import {
  approveProjectChangeRequest,
  cancelProjectChangeRequest,
  createProjectChangeRequest,
  fetchProjectChangeRequests,
  fetchProject,
  rejectProjectChangeRequest,
  submitProjectChangeRequest,
  type ProjectChangeRequest,
} from "@/app/lib/api/projects";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/sprint-button";
import { Input, Label } from "@/components/form";
import { useToast } from "@/components/ui/toast";

interface Props {
  projectId: string;
}

function crStatusVariant(status: string): "neutral" | "info" | "success" | "danger" {
  switch (status) {
    case "submitted":
      return "info";
    case "approved":
      return "success";
    case "rejected":
      return "danger";
    default:
      return "neutral";
  }
}

export function ProjectChangeRequestPanel({ projectId }: Props) {
  const { t, i18n } = useTranslation();
  const isFa = (i18n.language || "fa").startsWith("fa");
  const toast = useToast();
  const qc = useQueryClient();
  const { has } = usePermission(projectId);
  const canEdit = has("edit_project");
  const canApprove = has("approve_project");
  const { data: project } = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => fetchProject(projectId),
  });
  const archived = project?.status === "archived";
  const completed = project?.status === "completed";
  const repair = archived || completed;
  const canCreate = archived
    ? project?.can_create_restore_remediation === true
    : completed
      ? project?.status_undo_remediation?.can_create_change_request === true
      : canEdit;

  const [reason, setReason] = useState("");
  const [employer, setEmployer] = useState("");
  const [contractAmount, setContractAmount] = useState("");
  const [scope, setScope] = useState("");

  const { data: requests = [], isLoading } = useQuery({
    queryKey: ["project-change-requests", projectId],
    queryFn: () => fetchProjectChangeRequests(projectId),
  });

  const open = requests.find((r) => r.status === "draft" || r.status === "submitted");

  const repairActions = repair || Boolean(open?.restore_completion_event_id);
  const allowed = (action: "submit" | "approve" | "reject" | "cancel") =>
    repairActions
      ? Boolean(open?.restore_remediation_actions?.includes(action))
      : action === "submit" || action === "cancel"
        ? canEdit
        : canApprove;

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["project", projectId] });
    void qc.invalidateQueries({ queryKey: ["project-change-requests", projectId] });
  };

  const createMutation = useMutation({
    mutationFn: () => {
      const proposed_changes: Record<string, unknown> = {};
      if (!repair && employer.trim()) proposed_changes.employer = employer.trim();
      if ((!repair || project?.contract_amount == null) && contractAmount.trim()) {
        proposed_changes.contract_amount = contractAmount.trim();
      }
      if ((!repair || !project?.scope_description?.trim()) && scope.trim()) {
        proposed_changes.scope_description = scope.trim();
      }
      return createProjectChangeRequest(projectId, reason.trim(), proposed_changes);
    },
    onSuccess: () => {
      toast.success(t("project.crCreated", "درخواست تغییر ایجاد شد"));
      setReason("");
      setEmployer("");
      setContractAmount("");
      setScope("");
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const actionMutation = useMutation({
    mutationFn: async ({
      cr,
      action,
    }: {
      cr: ProjectChangeRequest;
      action: "submit" | "approve" | "reject" | "cancel";
    }) => {
      if (action === "cancel") return cancelProjectChangeRequest(projectId, cr.id);
      if (action === "submit") return submitProjectChangeRequest(projectId, cr.id);
      if (action === "approve") return approveProjectChangeRequest(projectId, cr.id);
      return rejectProjectChangeRequest(projectId, cr.id);
    },
    onSuccess: () => {
      toast.success(t("common.saved", "ذخیره شد"));
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const fieldLabel = (field: string) => {
    if (repair) return t(`projectRestore.fields.${field}`, field);
    const map: Record<string, string> = {
      employer: t("project.employer", "کارفرما"),
      contract_amount: t("project.amount", "مبلغ قرارداد"),
      scope_description: t("project.scope", "شرح محدوده"),
    };
    return map[field] ?? field;
  };

  return (
    <section
      className="velora-surface overflow-hidden"
      data-testid="project-change-request-panel"
      id="project-change-requests"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-muted/20 px-5 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-warning-300/70 bg-warning-100/75 text-warning-800 dark:border-warning-500/40 dark:bg-warning-950/50 dark:text-warning-300">
            <GitPullRequest className="size-4" aria-hidden="true" />
          </span>
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              {t("project.changeRequests", "درخواست‌های تغییر")}
            </h2>
            <p className="text-xs text-muted-foreground">
              {t(
                "project.changeRequestsHint",
                "پس از فعال‌سازی، فیلدهای محافظت‌شده فقط از مسیر درخواست تغییر قابل ویرایش هستند.",
              )}
            </p>
          </div>
        </div>
        {open ? (
          <Badge
            variant={crStatusVariant(open.status)}
            label={
              repair
                ? t(`projectRestore.crStates.${open.status}`)
                : t(`status.${open.status}`, open.status)
            }
          />
        ) : null}
      </div>

      <div className="space-y-4 p-5 sm:p-6">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
        ) : null}

        {repair ? (
          <div className="rounded-xl border border-warning-400/40 bg-warning-50/70 px-3.5 py-2.5 text-xs text-warning-950 dark:border-warning-500/35 dark:bg-warning-950/30 dark:text-warning-100">
            {t("projectRestore.approvalHint")}
          </div>
        ) : null}

        {open ? (
          <div
            className="space-y-4 rounded-xl border border-border/80 bg-muted/15 p-4 text-sm"
            data-testid={`cr-item-${open.status}`}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground">
                  {t("project.crStatus", "وضعیت")}
                </span>
                <p className="font-semibold text-foreground">
                  {repair ? t(`projectRestore.crStates.${open.status}`) : open.status}
                </p>
              </div>
              <div className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground">
                  {t("project.crReason", "دلیل")}
                </span>
                <p className="leading-relaxed text-foreground">{open.reason}</p>
              </div>
            </div>

            <dl className="grid grid-cols-1 gap-2 rounded-xl border border-border/70 bg-background/70 p-3 text-sm sm:grid-cols-2">
              {Object.entries(open.proposed_changes).map(([field, value]) => (
                <div key={field} className="space-y-0.5">
                  <dt className="text-xs font-medium text-muted-foreground">
                    {fieldLabel(field)}
                  </dt>
                  <dd className="whitespace-pre-wrap break-words font-medium text-foreground">
                    {value == null ? t("projectRestore.notSet", "—") : String(value)}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
              {repairActions && allowed("cancel") ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  data-testid="cr-cancel-btn"
                  loading={actionMutation.isPending}
                  onClick={() => actionMutation.mutate({ cr: open, action: "cancel" })}
                >
                  {t("common.cancel")}
                </Button>
              ) : null}
              {open.status === "draft" && allowed("submit") ? (
                <Button
                  type="button"
                  size="sm"
                  data-testid="cr-submit-btn"
                  loading={actionMutation.isPending}
                  onClick={() => actionMutation.mutate({ cr: open, action: "submit" })}
                >
                  {t("project.crSubmit", "ارسال")}
                </Button>
              ) : null}
              {open.status === "submitted" && (allowed("approve") || allowed("reject")) ? (
                <>
                  {allowed("approve") ? (
                    <Button
                      type="button"
                      size="sm"
                      data-testid="cr-approve-btn"
                      hidden={!allowed("approve")}
                      loading={actionMutation.isPending}
                      onClick={() => actionMutation.mutate({ cr: open, action: "approve" })}
                    >
                      {t("project.crApprove", "تایید")}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    data-testid="cr-reject-btn"
                    loading={actionMutation.isPending}
                    onClick={() => actionMutation.mutate({ cr: open, action: "reject" })}
                  >
                    {t("project.crReject", "رد")}
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        ) : canCreate ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (reason.trim().length < 10) {
                toast.error(t("project.crReasonMin", "دلیل باید حداقل ۱۰ کاراکتر باشد"));
                return;
              }
              if (!employer && !contractAmount && !scope) {
                toast.error(t("project.crNeedField", "حداقل یک فیلد پیشنهادی لازم است"));
                return;
              }
              createMutation.mutate();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="cr-reason">{t("project.crReason", "دلیل")}</Label>
              <Input
                id="cr-reason"
                data-testid="cr-reason"
                value={reason}
                placeholder={
                  isFa
                    ? "توضیح دلیل تغییر فیلدهای محافظت‌شده (حداقل ۱۰ کاراکتر)..."
                    : "Explain the reason for changing protected fields (min 10 chars)..."
                }
                onChange={(e) => setReason(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div hidden={repair} className="space-y-1.5">
                <Label htmlFor="cr-field-employer">{t("project.employer", "کارفرما")}</Label>
                <Input
                  id="cr-field-employer"
                  data-testid="cr-field-employer"
                  value={employer}
                  onChange={(e) => setEmployer(e.target.value)}
                />
              </div>
              <div hidden={repair && project?.contract_amount != null} className="space-y-1.5">
                <Label htmlFor="cr-field-amount">{t("project.amount", "مبلغ قرارداد")}</Label>
                <Input
                  id="cr-field-amount"
                  data-testid="cr-field-amount"
                  dir="ltr"
                  className="font-mono tabular-nums"
                  value={contractAmount}
                  onChange={(e) => setContractAmount(e.target.value)}
                />
              </div>
              <div
                hidden={repair && Boolean(project?.scope_description?.trim())}
                className="space-y-1.5 sm:col-span-2"
              >
                <Label htmlFor="cr-field-scope">{t("project.scope", "شرح محدوده")}</Label>
                <Input
                  id="cr-field-scope"
                  data-testid="cr-field-scope"
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                />
              </div>
            </div>

            <div className="flex justify-end border-t border-border/60 pt-4">
              <Button
                type="submit"
                data-testid="cr-create-btn"
                loading={createMutation.isPending}
                className="gap-2"
              >
                <FileEdit className="size-4" aria-hidden="true" />
                {t("project.crCreate", "ایجاد درخواست تغییر")}
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-sm text-muted-foreground">
            {isFa
              ? "درخواست تغییر فعالی برای این پروژه ثبت نشده است."
              : "No active change request for this project."}
          </p>
        )}
      </div>
    </section>
  );
}
