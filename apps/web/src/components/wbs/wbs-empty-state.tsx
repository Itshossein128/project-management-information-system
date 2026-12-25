import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, FolderTree, Plus, Upload } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiRequestError } from "@/app/lib/api-client";
import { createWBSNode, deleteWBSNode } from "@/app/lib/api/wbs";
import { Input, Label } from "@/components/form";
import { Button } from "@/components/ui/sprint-button";
import { useToast } from "@/components/ui/toast";

const UNDO_DURATION_MS = 10_000;

interface WbsEmptyStateProps {
  projectId: string;
  onCreated: () => void;
  onOpenImport?: () => void;
}

export function WbsEmptyState({
  projectId,
  onCreated,
  onOpenImport,
}: WbsEmptyStateProps) {
  const { t, i18n } = useTranslation();
  const isFa = (i18n.language || "fa").startsWith("fa");
  const toast = useToast();
  const qc = useQueryClient();
  const [code, setCode] = useState("1");
  const [name, setName] = useState("");

  const createMutation = useMutation({
    mutationFn: () =>
      createWBSNode(projectId, {
        wbs_code: code.trim(),
        wbs_name: name.trim(),
      }),
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: ["wbs", projectId] });
      onCreated();
      toast.success(t("wbs.created"), {
        duration: UNDO_DURATION_MS,
        action: {
          label: t("common.undo"),
          onClick: () => {
            void deleteWBSNode(projectId, created.wbs_id)
              .then(() => {
                void qc.invalidateQueries({ queryKey: ["wbs", projectId] });
                toast.success(t("common.undoSuccess"));
              })
              .catch((err: Error) => toast.error(err.message));
          },
        },
      });
    },
    onError: (err: Error) =>
      toast.error(
        err instanceof ApiRequestError && err.code === "duplicate_wbs_code"
          ? t("wbs.duplicateCode")
          : err.message,
      ),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !code.trim() || createMutation.isPending) return;
    createMutation.mutate();
  };

  return (
    <div className={`grid gap-4 ${onOpenImport ? "lg:grid-cols-5" : "mx-auto max-w-lg"}`}>
      <form
        onSubmit={handleSubmit}
        className={`flex flex-col justify-between space-y-5 rounded-2xl border border-border/80 bg-card p-5 shadow-sm sm:p-6 ${
          onOpenImport ? "lg:col-span-3" : ""
        }`}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-brand-500/25 bg-brand-500/12 text-brand-700 dark:text-brand-300">
              <FolderTree className="size-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-foreground">
                {isFa ? "ایجاد دستی ساختار شکست کار" : "Create WBS Manually"}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                {t("wbs.emptyHint")}
              </p>
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-1">
              <Label htmlFor="input-rootWbsCode">{t("wbs.code")}</Label>
              <Input
                id="input-rootWbsCode"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                dir={code ? "ltr" : undefined}
                placeholder="1"
                className="min-h-11 font-mono text-base sm:min-h-10 sm:text-sm"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="input-rootWbsName">
                {t("wbs.name")} <span className="text-destructive">*</span>
              </Label>
              <Input
                id="input-rootWbsName"
                value={name}
                onChange={(e) => setName(e.target.value)}
                dir={name ? "auto" : undefined}
                placeholder={
                  isFa
                    ? "مثلاً: کارهای ابتدایی، سازه، تأسیسات..."
                    : "e.g., Site Preparation, Structure..."
                }
                required
                className="min-h-11 text-base sm:min-h-10 sm:text-sm"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end border-t border-border/60 pt-4">
          <Button
            type="submit"
            variant="primary"
            disabled={!name.trim() || !code.trim()}
            loading={createMutation.isPending}
            className="min-h-11 w-full sm:min-h-10 sm:w-auto"
          >
            <Plus className="size-4" aria-hidden="true" />
            {t("wbs.addRoot")}
          </Button>
        </div>
      </form>

      {onOpenImport ? (
        <div className="flex flex-col justify-between space-y-5 rounded-2xl border border-dashed border-border bg-muted/25 p-5 sm:p-6 lg:col-span-2">
          <div className="space-y-3">
            <div className="flex size-10 items-center justify-center rounded-xl border border-safety-500/25 bg-safety-500/12 text-safety-700 dark:text-safety-300">
              <FileSpreadsheet className="size-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground">
                {isFa ? "بارگذاری سریع از برنامه زمان‌بندی" : "Import from Schedule File"}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                {isFa
                  ? "اگر ساختار WBS و فعالیت‌ها را در Microsoft Project یا Primavera P6 آماده دارید، مستقیماً وارد کنید."
                  : "Already have a schedule in Microsoft Project or Primavera P6? Import WBS, activities, and links in one step."}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1" dir="ltr">
              {[".mpp", ".xml", ".xer"].map((ext) => (
                <span
                  key={ext}
                  className="rounded-lg border border-border bg-card px-2 py-0.5 font-mono text-xs font-medium text-muted-foreground"
                >
                  {ext}
                </span>
              ))}
            </div>
          </div>

          <Button
            type="button"
            variant="secondary"
            onClick={onOpenImport}
            className="min-h-11 w-full sm:min-h-10"
          >
            <Upload className="size-4" aria-hidden="true" />
            {t("wbs.importFromMsp")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
