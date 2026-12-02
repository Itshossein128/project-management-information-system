import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { updateProgressWeights, type ReconciledProgress } from "@/app/lib/api/progress";
import { isoToJalali } from "@/app/lib/jalali-utils";
import { PATHS } from "@/app/routeVars";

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
  const locale = i18n.resolvedLanguage ?? "fa";
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 });
  const reportDate = (date: string) => locale.startsWith("fa") ? isoToJalali(date) : date;
  const [timeWeight, setTimeWeight] = useState<string | null>(null);
  const weights = useMutation({
    mutationFn: (timePercent: string | null) => updateProgressWeights(projectId, timePercent),
    onSuccess: async () => {
      await onWeightsSaved();
      setTimeWeight(null);
    },
  });


  return (
    <section
      aria-labelledby="reconciled-progress-title"
      className="space-y-4 rounded-lg border p-4"
      data-testid="progress-reconciliation-card"
    >
      <div>
        <h2 id="reconciled-progress-title" className="text-lg font-semibold">{t("title")}</h2>
        {reconciliation.report_date ? (
          <p className="text-sm text-muted-foreground">
            {t("reportDate", { date: reportDate(reconciliation.report_date) })}
          </p>
        ) : null}
      </div>
      {canEditWeights ? (
        timeWeight === null ? (
          <button type="button" className="text-sm underline" onClick={() => {
            weights.reset();
            setTimeWeight(String(reconciliation.status === "available" ? reconciliation.effective_weights.time_pct : 40));
          }}>{t("editWeights")}</button>
        ) : (
          <form className="flex flex-wrap items-end gap-3 text-sm" onSubmit={(event) => {
            event.preventDefault();
            weights.mutate(timeWeight);
          }}>
            <label className="grid gap-1">
              {t("timeWeight")}
              <input
                className="rounded border bg-background px-2 py-1"
                type="number" min="0" max="100" step="0.01" required dir="ltr"
                value={timeWeight} onChange={(event) => setTimeWeight(event.target.value)}
                disabled={weights.isPending}
              />
            </label>
            <span>{t("costWeight", { value: timeWeight ? percent.format((100 - Number(timeWeight)) / 100) : "—" })}</span>
            <button type="submit" className="rounded border px-2 py-1" disabled={weights.isPending}>{t("save")}</button>
            <button type="button" className="underline" disabled={weights.isPending} onClick={() => weights.mutate(null)}>
              {t("restoreDefault")}
            </button>
            <button type="button" disabled={weights.isPending} onClick={() => setTimeWeight(null)}>{t("cancel")}</button>
            {weights.isError ? <p role="alert">{t("saveError")}</p> : null}
          </form>
        )
      ) : null}
      {reconciliation.status !== "available" ? (
        <p role="status">{t(`reasons.${reconciliation.reason}`, { defaultValue: t("unavailable") })}</p>
      ) : (
        <>
          <p
            className="text-2xl font-semibold tabular-nums"
            data-testid="reconciled-progress-value"
            data-value={reconciliation.approved_physical_progress_pct}
          >
            {percent.format(reconciliation.approved_physical_progress_pct / 100)}
          </p>
          <p>{t("weights", {
            time: percent.format(reconciliation.effective_weights.time_pct / 100),
            cost: percent.format(reconciliation.effective_weights.cost_pct / 100),
          })}</p>
          <p className="text-sm text-muted-foreground">{t("basis", {
            schedule: reconciliation.basis.baseline_schedule_version,
            budget: reconciliation.basis.budget_version_name,
          })}</p>
          <ul className="space-y-2">
            {reconciliation.activities.map((activity) => (
              <li key={activity.activity_id}>
                <details className="rounded border px-3 py-2">
                  <summary className="cursor-pointer font-medium">
                    <bdi>{activity.activity_code}</bdi> · {activity.activity_name}
                    {" · "}{t("completion", { value: percent.format(activity.completion_pct / 100) })}
                  </summary>
                  <p className="mt-2 text-sm">{t("activityBasis", {
                    weight: percent.format(activity.weight),
                    measured: number.format(Number(activity.approved_cumulative_quantity)),
                    total: activity.total_approved_quantity == null ? "—" : number.format(Number(activity.total_approved_quantity)),
                    duration: number.format(activity.planned_duration),
                    cost: number.format(Number(activity.planned_cost)),
                  })}</p>
                  {activity.sources.length ? (
                    <ul className="mt-2 space-y-2 border-t pt-2 text-sm">
                      {activity.sources.map((source) => (
                        <li key={`${source.daily_activity_id}:${source.source_row_id}`}>
                          <Link
                            className="font-medium underline underline-offset-2"
                            to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_DAILY_REPORTS}/${source.daily_report_id}/view`}
                          >
                            {t("dailyVersion", {
                              date: reportDate(source.report_date),
                              version: number.format(source.daily_report_version),
                            })}
                          </Link>
                          <p>{t("unitSource", {
                            unit: source.unit,
                            version: number.format(source.source_report_version),
                            quantity: source.contribution_value == null ? t("unknownQuantity") : number.format(Number(source.contribution_value)),
                            status: t(`statuses.${source.status}`, { defaultValue: t("statuses.unknown") }),
                          })}</p>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-2 text-sm text-muted-foreground">{t("noSources")}</p>}
                </details>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
