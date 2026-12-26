import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  FileSpreadsheet,
  FolderTree,
  Info,
  Plus,
  Sparkles,
  Upload,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiRequestError } from "@/app/lib/api-client";
import { createWBSNode, deleteWBSNode } from "@/app/lib/api/wbs";
import { Input, Label } from "@/components/form";
import { Button } from "@/components/ui/sprint-button";
import { useToast } from "@/components/ui/toast";

const UNDO_DURATION_MS = 10_000;

const QUICK_STARTER_FA = [
  "تجهیز کارگاه و کارهای ابتدایی",
  "سازه و اسکلت",
  "تأسیسات برقی و مکانیکی",
  "نازک‌کاری و نما",
];

const QUICK_STARTER_EN = [
  "Site Preparation",
  "Structure & Civil",
  "MEP Installations",
  "Architectural Finishes",
];

interface WbsEmptyStateProps {
  projectId: string;
  onCreated: () => void;
  onOpenImport?: () => void;
  warningText?: string;
}

export function WbsEmptyState({
  projectId,
  onCreated,
  onOpenImport,
  warningText,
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

  const quickStarters = isFa ? QUICK_STARTER_FA : QUICK_STARTER_EN;

  return (
    <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
      <div className={`grid ${onOpenImport ? "lg:grid-cols-12" : ""}`}>
        {/* Primary Pane: Manual WBS Creation */}
        <form
          onSubmit={handleSubmit}
          className={`flex flex-col justify-between gap-6 p-5 sm:p-7 ${
            onOpenImport ? "lg:col-span-7" : "mx-auto w-full max-w-2xl"
          }`}
        >
          <div className="space-y-5">
            {warningText ? (
              <div
                data-testid="wbs-empty-warning"
                role="status"
                className="inline-flex max-w-full items-start gap-2 rounded-xl border border-info-500/25 bg-info-500/8 px-3.5 py-2 text-xs leading-relaxed text-info-800 dark:text-info-200"
              >
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{warningText}</span>
              </div>
            ) : null}

            <div className="flex items-start gap-3.5">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-brand-500/25 bg-brand-500/12 text-brand-700 dark:text-brand-300">
                <FolderTree className="size-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-foreground sm:text-lg">
                  {isFa ? "ایجاد دستی ساختار شکست کار" : "Build Your WBS Manually"}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {t("wbs.emptyHint")}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="space-y-1.5 sm:w-28 sm:shrink-0">
                <Label htmlFor="input-rootWbsCode">{t("wbs.code")}</Label>
                <Input
                  id="input-rootWbsCode"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  dir={code ? "ltr" : undefined}
                  placeholder="1"
                  className="min-h-11 text-center font-mono text-base sm:min-h-10 sm:text-sm"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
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

              <Button
                type="submit"
                variant="primary"
                disabled={!name.trim() || !code.trim()}
                loading={createMutation.isPending}
                className="min-h-11 w-full shrink-0 sm:min-h-10 sm:w-auto"
              >
                <Plus className="size-4" aria-hidden="true" />
                {t("wbs.addRoot")}
              </Button>
            </div>

            {/* Quick-fill starter chips */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Sparkles className="size-3.5 text-safety-600 dark:text-safety-400" aria-hidden="true" />
                <span>
                  {isFa ? "پیشنهادهای سریع برای اولین سرفصل:" : "Quick suggestions for your first root node:"}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {quickStarters.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setName(suggestion)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      name === suggestion
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border/80 bg-muted/40 text-muted-foreground hover:border-foreground/25 hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Mini hierarchy example */}
          <div className="rounded-xl border border-border/60 bg-muted/25 px-4 py-3 text-xs text-muted-foreground">
            <p className="mb-2 font-medium text-foreground/85">
              {isFa ? "نمونه ساختار استاندارد WBS:" : "Standard WBS hierarchy example:"}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-brand-500/20 bg-card px-2 py-1 font-medium text-foreground">
                <span dir="ltr" className="font-mono text-[11px] text-brand-700 dark:text-brand-300">
                  1
                </span>
                <span>{isFa ? "سازه و ابنیه" : "Structure"}</span>
              </span>
              <span aria-hidden="true" className="text-muted-foreground/60">
                ←
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1">
                <span dir="ltr" className="font-mono text-[11px] text-muted-foreground">
                  1.1
                </span>
                <span>{isFa ? "فونداسیون" : "Foundation"}</span>
              </span>
              <span aria-hidden="true" className="text-muted-foreground/60">
                ←
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1">
                <span dir="ltr" className="font-mono text-[11px] text-muted-foreground">
                  1.1.1
                </span>
                <span>{isFa ? "آرماتوربندی و بتن‌ریزی" : "Rebar & Concrete"}</span>
              </span>
            </div>
          </div>
        </form>

        {/* Secondary Pane: Direct Schedule Import */}
        {onOpenImport ? (
          <div className="flex flex-col justify-between gap-6 border-t border-border/70 bg-muted/25 p-5 sm:p-7 lg:col-span-5 lg:border-s lg:border-t-0">
            <div className="space-y-4">
              <div className="flex items-start gap-3.5">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-safety-500/25 bg-safety-500/12 text-safety-700 dark:text-safety-300">
                  <FileSpreadsheet className="size-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-foreground">
                    {isFa ? "بارگذاری مستقیم از MSP / P6" : "Import from MSP / P6"}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {isFa
                      ? "فایل زمان‌بندی پروژه را یک‌جا وارد کنید تا ساختار درختی و فعالیت‌ها خودکار ساخته شوند."
                      : "Upload your existing project schedule to automatically build the WBS tree and activities."}
                  </p>
                </div>
              </div>

              <ul className="space-y-2 text-xs text-muted-foreground sm:text-sm">
                {(isFa
                  ? [
                      "ایجاد خودکار سلسله‌مراتب کامل WBS و کدینگ",
                      "واردسازی فعالیت‌ها، مدت‌ها و تاریخ‌های برنامه‌ای",
                      "حفظ روابط پیش‌نیازی و پیش‌نمایش قبل از ثبت نهایی",
                    ]
                  : [
                      "Auto-builds complete WBS hierarchy & coding",
                      "Imports activities, durations & planned dates",
                      "Preserves dependencies with pre-import preview",
                    ]
                ).map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <CheckCircle2
                      className="size-4 shrink-0 text-success-600 dark:text-success-400"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap items-center gap-1.5 pt-1" dir="ltr">
                {[".mpp", ".xml", ".xer"].map((ext) => (
                  <span
                    key={ext}
                    className="rounded-lg border border-border bg-card px-2.5 py-1 font-mono text-xs font-semibold text-foreground shadow-2xs"
                  >
                    {ext}
                  </span>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold text-foreground shadow-xs transition-all hover:border-primary/40 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-10"
            >
              <Upload className="size-4 text-primary" aria-hidden="true" />
              <span>{t("wbs.importFromMsp")}</span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
