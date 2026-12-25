import { AlertTriangle, Filter } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { WBSFlatNode } from "@/app/lib/api/wbs";

export function isIncompleteWorkPackage(node: {
  responsible?: string | null;
  acceptance_criteria?: string;
}): boolean {
  const missingResponsible = !node.responsible;
  const missingAcceptance = !(node.acceptance_criteria ?? "").trim();
  return missingResponsible || missingAcceptance;
}

/** Non-blocking soft-warn for progress/budget when package metadata is incomplete (T036). */
export function WbsPackageMetaWarning({
  nodes,
  testId = "wbs-package-meta-warning",
  filterActive = false,
  onToggleFilter,
}: {
  nodes: Pick<WBSFlatNode, "wbs_code" | "wbs_name" | "responsible" | "acceptance_criteria">[];
  testId?: string;
  filterActive?: boolean;
  onToggleFilter?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const isFa = (i18n.language || "fa").startsWith("fa");
  const incomplete = nodes.filter(isIncompleteWorkPackage);
  if (incomplete.length === 0) return null;

  const preview = incomplete
    .slice(0, 3)
    .map((n) => n.wbs_code)
    .join(", ");
  const more =
    incomplete.length > 3
      ? t("wbs.packageMetaMore", { count: incomplete.length - 3 })
      : "";

  return (
    <div
      className="flex flex-col gap-2.5 rounded-2xl border border-warning-300/80 bg-warning-50/90 px-4 py-3 text-sm text-warning-900 shadow-2xs sm:flex-row sm:items-center sm:justify-between dark:border-warning-800 dark:bg-warning-950/40 dark:text-warning-100"
      data-testid={testId}
      role="status"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg bg-warning-500/15 text-warning-700 dark:text-warning-300">
          <AlertTriangle className="size-3.5" aria-hidden="true" />
        </span>
        <p className="leading-relaxed">
          {t("wbs.packageMetaWarning", { codes: preview, more })}
        </p>
      </div>
      {onToggleFilter ? (
        <button
          type="button"
          onClick={onToggleFilter}
          className={`inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 self-start rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors sm:self-center ${
            filterActive
              ? "border-warning-600 bg-warning-600 text-white hover:bg-warning-700"
              : "border-warning-400/80 bg-background/80 text-warning-900 hover:bg-background dark:border-warning-700 dark:text-warning-200"
          }`}
        >
          <Filter className="size-3.5" aria-hidden="true" />
          <span>
            {filterActive
              ? isFa
                ? "نمایش همه گره‌ها"
                : "Show all nodes"
              : isFa
                ? `فیلتر بسته‌های ناقص (${incomplete.length})`
                : `Filter incomplete (${incomplete.length})`}
          </span>
        </button>
      ) : null}
    </div>
  );
}
