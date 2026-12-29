import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import {
  updateProgressWeights,
  type ReconciledEffectiveWeights,
  type ReconciledProgress,
} from "@/app/lib/api/progress";
import { isoToJalali } from "@/app/lib/jalali-utils";
import { PATHS } from "@/app/routeVars";
import { Button } from "@/components/ui/button";
import { findDepartmentBySlug } from "@/config/business-departments.config";

function formatTehranDateTime(iso: string, locale: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(locale.startsWith("fa") ? "fa-IR-u-ca-persian" : "en-GB", {
      timeZone: "Asia/Tehran",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(parsed);
  } catch {
    return iso;
  }
}

export function ReconciledProgressCard({
  projectId,
  reconciliation,
  canEditWeights,
  onWeightsSaved,
}: {
  projectId: string;
  reconciliation: ReconciledProgress;
  canEditWeights: boolean;
  onWeightsSaved: () => Promise<void>;
}) {
  const { t, i18n } = useTranslation("translation", { keyPrefix: "progress.reconciliation" });
  const { t: tRoot } = useTranslation();
  const locale = i18n.resolvedLanguage ?? "fa";
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 });
  const reportDate = (date: string) => (locale.startsWith("fa") ? isoToJalali(date) : date);
  const [timeWeight, setTimeWeight] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const weights = useMutation({
    mutationFn: (timePercent: string | null) => updateProgressWeights(projectId, timePercent),
    onSuccess: async () => {
      await onWeightsSaved();
      setValidationError(null);
      setTimeWeight(null);
    },
  });

  const effectiveWeights: ReconciledEffectiveWeights | undefined = reconciliation.effective_weights;
  const formatContractRef = (ew?: ReconciledEffectiveWeights): string | null => {
    if (!ew) return null;
    const parts: string[] = [];
    if (ew.contract_number?.trim()) {
      parts.push(t("contractNumber", { value: ew.contract_number.trim() }));
    }
    if (ew.contract_type?.trim()) {
      parts.push(t("contractType", { value: ew.contract_type.trim() }));
    }
    return parts.length ? parts.join(" · ") : null;
  };

  const contractRefText = formatContractRef(effectiveWeights);
  const weightOriginLabel = effectiveWeights
    ? effectiveWeights.origin === "contract_override" || effectiveWeights.is_override
      ? t("weightOrigin.contractOverride")
      : t("weightOrigin.default")
    : null;

  const parsedInputTime = timeWeight !== null && timeWeight.trim() !== "" ? Number(timeWeight) : NaN;
  const inputTimeValid = Number.isFinite(parsedInputTime) && parsedInputTime >= 0 && parsedInputTime <= 100;

  return (
    <section
      aria-labelledby="reconciled-progress-title"
      className="space-y-4 rounded-lg border p-4"
      data-testid="progress-reconciliation-card"
    >
      <div>
        <h2 id="reconciled-progress-title" className="text-lg font-semibold">
          {t("title")}
        </h2>
        {reconciliation.report_date ? (
          <p className="text-sm text-muted-foreground">
            {t("reportDate", { date: reportDate(reconciliation.report_date) })}
          </p>
        ) : null}
      </div>

      {canEditWeights ? (
        timeWeight === null ? (
          <Button
            type="button"
            size="sm"
            variant="link"
            className="h-auto p-0"
            onClick={() => {
              weights.reset();
              setValidationError(null);
              setTimeWeight(String(effectiveWeights ? Number(effectiveWeights.time_pct) : 40));
            }}
          >
            {t("editWeights")}
          </Button>
        ) : (
          <form
            className="flex flex-wrap items-end gap-3 text-sm"
            onSubmit={(event) => {
              event.preventDefault();
              if (!inputTimeValid) {
                setValidationError(t("invalidWeightRange"));
                return;
              }
              setValidationError(null);
              weights.mutate(timeWeight);
            }}
          >
            <label className="grid gap-1">
              {t("timeWeight")}
              <input
                className="rounded border bg-background px-2 py-1"
                type="number"
                min="0"
                max="100"
                step="0.01"
                required
                dir="ltr"
                value={timeWeight}
                onChange={(event) => {
                  setValidationError(null);
                  setTimeWeight(event.target.value);
                }}
                disabled={weights.isPending}
              />
            </label>
            <span>
              {t("costWeight", {
                value: inputTimeValid ? percent.format((100 - parsedInputTime) / 100) : "—",
              })}
            </span>
            <Button type="submit" size="sm" variant="outline" disabled={weights.isPending}>
              {t("save")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="link"
              disabled={weights.isPending}
              onClick={() => {
                setValidationError(null);
                weights.mutate(null);
              }}
            >
              {t("restoreDefault")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={weights.isPending}
              onClick={() => {
                setValidationError(null);
                setTimeWeight(null);
              }}
            >
              {t("cancel")}
            </Button>
            {validationError ? (
              <p role="alert" className="w-full text-destructive">
                {validationError}
              </p>
            ) : null}
            {weights.isError ? (
              <p role="alert" className="w-full text-destructive">
                {(weights.error instanceof Error && weights.error.message) || t("saveError")}
              </p>
            ) : null}
          </form>
        )
      ) : null}

      {reconciliation.status !== "available" ? (
        <div className="space-y-2">
          <p role="status">{t(`reasons.${reconciliation.reason}`, { defaultValue: t("unavailable") })}</p>
          {effectiveWeights ? (
            <div className="space-y-1 text-sm text-muted-foreground" data-testid="reconciliation-weight-origin">
              <p>
                {t("weights", {
                  time: percent.format(Number(effectiveWeights.time_pct) / 100),
                  cost: percent.format(Number(effectiveWeights.cost_pct) / 100),
                })}
                {weightOriginLabel ? ` · ${weightOriginLabel}` : ""}
              </p>
              {contractRefText ? (
                <p>{t("contractReference", { value: contractRefText })}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <p
            className="text-2xl font-semibold tabular-nums"
            data-testid="reconciled-progress-value"
            data-value={Number(reconciliation.approved_physical_progress_pct)}
          >
            {percent.format(Number(reconciliation.approved_physical_progress_pct) / 100)}
          </p>

          <div className="space-y-1 text-sm" data-testid="reconciliation-weight-origin">
            <div className="flex flex-wrap items-center gap-2">
              <span>
                {t("weights", {
                  time: percent.format(Number(reconciliation.effective_weights.time_pct) / 100),
                  cost: percent.format(Number(reconciliation.effective_weights.cost_pct) / 100),
                })}
              </span>
              {weightOriginLabel ? (
                <span className="inline-flex items-center rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium">
                  {weightOriginLabel}
                </span>
              ) : null}
            </div>
            {contractRefText ? (
              <p className="text-muted-foreground">
                {t("contractReference", { value: contractRefText })}
              </p>
            ) : null}
          </div>

          {reconciliation.cost_redacted ? (
            <div className="space-y-1 text-sm text-muted-foreground" data-testid="reconciliation-cost-redacted">
              <p>
                {t("basisCostRedacted", {
                  schedule: reconciliation.basis.baseline_schedule_version,
                })}
              </p>
              <p role="status">{t("costRedactedNotice")}</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t("basis", {
                schedule: reconciliation.basis.baseline_schedule_version,
                budget:
                  reconciliation.basis.budget_version_name ??
                  (Number(reconciliation.effective_weights.cost_pct) === 0
                    ? t("budgetNotRequiredZeroCost")
                    : "—"),
              })}
            </p>
          )}

          {reconciliation.sources_redacted ? (
            <p
              role="status"
              className="text-sm text-muted-foreground"
              data-testid="reconciliation-sources-redacted"
            >
              {t("sourcesRedactedNotice")}
            </p>
          ) : null}

          <ul className="space-y-2">
            {reconciliation.activities.map((activity) => {
              const weightLabel =
                activity.weight == null
                  ? t("redactedValue")
                  : percent.format(Number(activity.weight));
              const durationLabel =
                activity.planned_duration == null
                  ? "—"
                  : number.format(activity.planned_duration);
              const measuredLabel = number.format(Number(activity.approved_cumulative_quantity));
              const totalLabel =
                activity.total_approved_quantity == null
                  ? "—"
                  : number.format(Number(activity.total_approved_quantity));
              const plannedCostLabel =
                activity.planned_cost == null
                  ? "—"
                  : number.format(Number(activity.planned_cost));

              return (
                <li key={activity.activity_id}>
                  <details className="rounded border px-3 py-2">
                    <summary className="cursor-pointer rounded-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <bdi>{activity.activity_code}</bdi> · {activity.activity_name}
                      {" · "}
                      {t("completion", {
                        value: percent.format(Number(activity.completion_pct) / 100),
                      })}
                    </summary>

                    <p className="mt-2 text-sm">
                      {reconciliation.cost_redacted
                        ? t("activityBasisCostRedacted", {
                            weight: weightLabel,
                            measured: measuredLabel,
                            total: totalLabel,
                            duration: durationLabel,
                          })
                        : t("activityBasis", {
                            weight: weightLabel,
                            measured: measuredLabel,
                            total: totalLabel,
                            duration: durationLabel,
                            cost: plannedCostLabel,
                          })}
                    </p>

                    {reconciliation.sources_redacted ? (
                      <p className="mt-2 text-sm text-muted-foreground">
                        {t("sourcesRedactedNotice")}
                      </p>
                    ) : activity.sources.length ? (
                      <ul className="mt-2 space-y-3 border-t pt-2 text-sm">
                        {activity.sources.map((source, sourceIndex) => {
                          const dept = source.unit ? findDepartmentBySlug(source.unit) : undefined;
                          const unitLabel = dept
                            ? tRoot(dept.labelI18nKey, { defaultValue: source.unit ?? "" })
                            : source.unit ?? "";
                          const unitDate = source.original_report_date || source.report_date;
                          const unitDeepLink =
                            source.can_view_source && dept && source.unit && source.source_report_id
                              ? `/${PATHS.BUSINESS}/${projectId}/${source.unit}?${new URLSearchParams({
                                  date: unitDate,
                                  reportVersion: source.source_report_id,
                                }).toString()}`
                              : null;

                          const dailyStatusText = t(
                            `statuses.${source.daily_report_status ?? "approved"}`,
                            { defaultValue: t("statuses.unknown") },
                          );
                          const unitStatusText = t(`statuses.${source.status}`, {
                            defaultValue: t("statuses.unknown"),
                          });
                          const contributionText =
                            source.contribution_value == null
                              ? t("unknownQuantity")
                              : number.format(Number(source.contribution_value));

                          const showCorrectionMeta =
                            source.is_correction ||
                            Boolean(source.correction_reason) ||
                            source.predecessor_version != null ||
                            Boolean(
                              source.original_report_date &&
                                source.original_report_date !== source.report_date,
                            );

                          return (
                            <li
                              key={`${source.daily_activity_id}:${source.source_row_id ?? sourceIndex}`}
                              className="space-y-1 rounded-md border border-border/60 bg-muted/20 p-2.5"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <Link
                                  data-testid="reconciliation-daily-report-link"
                                  className="rounded-xs font-medium underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_DAILY_REPORTS}/${source.daily_report_id}/view`}
                                >
                                  {t("dailyVersion", {
                                    date: reportDate(source.report_date),
                                    version: number.format(source.daily_report_version),
                                  })}
                                </Link>
                                <span
                                  data-testid="reconciliation-daily-status"
                                  className="inline-flex items-center rounded border border-border bg-background px-2 py-0.5 text-xs"
                                >
                                  {t("dailyStatusLabel", { status: dailyStatusText })}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {unitDeepLink ? (
                                  <>
                                    <Link
                                      data-testid="reconciliation-unit-source-link"
                                      className="rounded-xs font-medium text-primary underline underline-offset-2 hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                      to={unitDeepLink}
                                    >
                                      {t("unitSourceLink", {
                                        unit: unitLabel,
                                        version:
                                          source.source_report_version == null
                                            ? "—"
                                            : number.format(source.source_report_version),
                                      })}
                                    </Link>
                                    <span className="text-muted-foreground">
                                      {t("contributionLabel", { quantity: contributionText })}
                                    </span>
                                  </>
                                ) : (
                                  <span
                                    data-testid="reconciliation-unit-source-restricted"
                                    className="text-muted-foreground"
                                  >
                                    {t("unitSourceRestricted")}
                                  </span>
                                )}
                                <span
                                  data-testid="reconciliation-unit-status"
                                  className="inline-flex items-center rounded border border-border bg-background px-2 py-0.5 text-xs"
                                >
                                  {t("unitStatusLabel", { status: unitStatusText })}
                                </span>
                              </div>

                              {showCorrectionMeta ? (
                                <div
                                  data-testid="reconciliation-correction-meta"
                                  className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-warning-500/35 bg-warning-500/10 px-2.5 py-1.5 text-xs text-warning-900 dark:text-warning-200"
                                >
                                  <span className="font-semibold">{t("correctionBadge")}</span>
                                  <span>
                                    {t("originalReportDate", {
                                      date: reportDate(
                                        source.original_report_date || source.report_date,
                                      ),
                                    })}
                                  </span>
                                  {source.actual_change_at ? (
                                    <span>
                                      {t("actualChangeAt", {
                                        datetime: formatTehranDateTime(
                                          source.actual_change_at,
                                          locale,
                                        ),
                                      })}
                                    </span>
                                  ) : null}
                                  {source.predecessor_version != null ? (
                                    <span>
                                      {t("predecessorVersion", {
                                        version: number.format(source.predecessor_version),
                                      })}
                                    </span>
                                  ) : null}
                                  {source.correction_reason ? (
                                    <span>
                                      {t("correctionReason", {
                                        reason: source.correction_reason,
                                      })}
                                    </span>
                                  ) : null}
                                </div>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-muted-foreground">{t("noSources")}</p>
                    )}
                  </details>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
