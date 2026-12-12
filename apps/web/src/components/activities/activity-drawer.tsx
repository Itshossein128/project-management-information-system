import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  createActivity,
  fetchWeightSummary,
  updateActivity,
  type Activity,
  type ActivityPayload,
  type ActivityStatus,
} from "@/app/lib/api/activities";
import { fetchMembers } from "@/app/lib/api/members";
import { fetchWorkingCalendars } from "@/app/lib/api/schedule";
import { fetchWBSFlat } from "@/app/lib/api/wbs";
import { JalaliDatePicker } from "@/components/form/JalaliDatePicker";
import { Checkbox, Input } from "@/components/form";
import { Label } from "@/components/ui/label";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/sprint-button";
import { cn } from "@/app/lib/utils";
import { MeasurementEditor } from "@/components/progress/MeasurementEditor";

const STATUS_OPTIONS_KEYS: { value: ActivityStatus; key: string }[] = [
  { value: "not_started", key: "activities.statusNotStarted" },
  { value: "in_progress", key: "activities.statusInProgress" },
  { value: "suspended", key: "activities.statusSuspended" },
  { value: "completed", key: "activities.statusCompleted" },
];

function weightToPercent(weight: string | null | undefined): string {
  if (weight == null || weight === "") return "";
  return String(Math.round(parseFloat(weight) * 10000) / 100);
}

function percentToWeight(percent: string): number | null {
  if (percent.trim() === "") return null;
  const n = parseFloat(percent);
  if (Number.isNaN(n)) return null;
  return n / 100;
}

function calcDuration(start: string | null, finish: string | null): number | null {
  if (!start || !finish) return null;
  const s = new Date(start);
  const f = new Date(finish);
  const diff = Math.round((f.getTime() - s.getTime()) / 86400000) + 1;
  return diff > 0 ? diff : null;
}

export interface ActivityDrawerProps {
  projectId: string;
  isOpen: boolean;
  onClose: () => void;
  activity: Activity | null;
  readOnly?: boolean;
  onSaved: (result: {
    mode: "create" | "update";
    activity: Activity;
    previous: Activity | null;
  }) => void;
  onError: (message: string) => void;
}

export function ActivityDrawer({
  projectId,
  isOpen,
  onClose,
  activity,
  readOnly = false,
  onSaved,
  onError,
}: ActivityDrawerProps) {
  const { t } = useTranslation();
  const isEdit = Boolean(activity);

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [quantity, setQuantity] = useState("");
  const [weightPct, setWeightPct] = useState("");
  const [description, setDescription] = useState("");
  const [plannedStart, setPlannedStart] = useState("");
  const [plannedFinish, setPlannedFinish] = useState("");
  const [actualStart, setActualStart] = useState("");
  const [actualFinish, setActualFinish] = useState("");
  const [forecastStart, setForecastStart] = useState("");
  const [forecastFinish, setForecastFinish] = useState("");
  const [durationDays, setDurationDays] = useState("");
  const [isMilestone, setIsMilestone] = useState(false);
  const [workingCalendarId, setWorkingCalendarId] = useState("");
  const [responsibleId, setResponsibleId] = useState("");
  const [wbsId, setWbsId] = useState("");
  const [status, setStatus] = useState<ActivityStatus>("not_started");
  const [saving, setSaving] = useState(false);
  const [wbsSearch, setWbsSearch] = useState("");

  const { data: wbsFlat = [] } = useQuery({
    queryKey: ["wbs-flat", projectId],
    queryFn: () => fetchWBSFlat(projectId),
    enabled: isOpen,
  });

  const { data: members = [] } = useQuery({
    queryKey: ["members", projectId],
    queryFn: () => fetchMembers(projectId),
    enabled: isOpen,
  });

  const { data: calendars = [] } = useQuery({
    queryKey: ["working-calendars", projectId],
    queryFn: () => fetchWorkingCalendars(projectId),
    enabled: isOpen,
  });

  const { data: weightSummary, refetch: refetchWeight } = useQuery({
    queryKey: ["activity-weight-summary", projectId],
    queryFn: () => fetchWeightSummary(projectId),
    enabled: isOpen,
  });

  useEffect(() => {
    if (!isOpen) return;
    if (activity) {
      setCode(activity.activity_code);
      setName(activity.activity_name);
      setUnit(activity.unit_name ?? "");
      setQuantity(activity.total_quantity ?? "");
      setWeightPct(weightToPercent(activity.weight));
      setDescription(activity.description ?? "");
      setPlannedStart(activity.planned_start ?? "");
      setPlannedFinish(activity.planned_finish ?? "");
      setActualStart(activity.actual_start ?? "");
      setActualFinish(activity.actual_finish ?? "");
      setForecastStart(activity.forecast_start ?? "");
      setForecastFinish(activity.forecast_finish ?? "");
      setDurationDays(
        activity.duration_days != null ? String(activity.duration_days) : "",
      );
      setIsMilestone(Boolean(activity.is_milestone));
      setWorkingCalendarId(activity.working_calendar_id ?? "");
      setResponsibleId(activity.responsible_id ?? "");
      setWbsId(activity.wbs_id);
      setStatus(activity.status);
    } else {
      setCode("");
      setName("");
      setUnit("");
      setQuantity("");
      setWeightPct("");
      setDescription("");
      setPlannedStart("");
      setPlannedFinish("");
      setActualStart("");
      setActualFinish("");
      setForecastStart("");
      setForecastFinish("");
      setDurationDays("");
      setIsMilestone(false);
      setWorkingCalendarId("");
      setResponsibleId("");
      setWbsId("");
      setStatus("not_started");
    }
    setWbsSearch("");
  }, [isOpen, activity]);

  const defaultWbsId = wbsFlat[0]?.wbs_id;
  useEffect(() => {
    // WBS may arrive after the user starts filling the drawer.
    if (isOpen && !activity && defaultWbsId) {
      setWbsId((current) => current || defaultWbsId);
    }
  }, [isOpen, activity, defaultWbsId]);

  const filteredWbs = useMemo(() => {
    const q = wbsSearch.trim().toLowerCase();
    if (!q) return wbsFlat;
    return wbsFlat.filter(
      (n) => n.wbs_code.toLowerCase().includes(q) || n.wbs_name.toLowerCase().includes(q),
    );
  }, [wbsFlat, wbsSearch]);

  const plannedDuration = calcDuration(plannedStart || null, plannedFinish || null);

  const weightBarColor = weightSummary
    ? weightSummary.is_balanced
      ? "bg-success-500"
      : weightSummary.total_weight < 0.99 || weightSummary.total_weight > 1.01
        ? "bg-danger-500"
        : "bg-warning-500"
    : "bg-muted";

  async function handleSave() {
    if (!code.trim() || !name.trim() || !wbsId) {
      onError("کد، نام و WBS الزامی هستند.");
      return;
    }
    const parsedDuration =
      durationDays.trim() === ""
        ? null
        : Number.parseInt(durationDays, 10);
    const payload: ActivityPayload = {
      activity_code: code.trim(),
      activity_name: name.trim(),
      wbs_id: wbsId,
      total_quantity: quantity ? quantity : null,
      weight: percentToWeight(weightPct),
      planned_start: plannedStart || null,
      planned_finish: plannedFinish || null,
      actual_start: actualStart || null,
      actual_finish: actualFinish || null,
      forecast_start: forecastStart || null,
      forecast_finish: forecastFinish || null,
      duration_days: Number.isNaN(parsedDuration as number)
        ? null
        : parsedDuration,
      is_milestone: isMilestone,
      working_calendar_id: workingCalendarId || null,
      responsible_id: responsibleId || null,
      status,
      description,
    };
    setSaving(true);
    try {
      if (isEdit && activity) {
        const updated = await updateActivity(projectId, activity.activity_id, payload);
        await refetchWeight();
        onSaved({ mode: "update", activity: updated, previous: activity });
      } else {
        const created = await createActivity(projectId, payload);
        await refetchWeight();
        onSaved({ mode: "create", activity: created, previous: null });
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : "خطا در ذخیره فعالیت");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={
        isEdit
          ? readOnly
            ? `${t("common.view")} ${t("pages.activities.title")}`
            : t("activities.editActivity")
          : t("activities.addActivity")
      }
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          {!readOnly ? <Button onClick={() => void handleSave()} disabled={saving}>
            {saving ? t("common.loading") : t("common.save")}
          </Button> : null}
        </div>
      }
    >
      <div className="space-y-6">
        <fieldset disabled={readOnly} className="space-y-6">
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">{t("projectWizard.stepBasic")}</h3>
          <div className="space-y-2">
            <Label htmlFor="act-code">{t("activities.colCode")}</Label>
            <Input id="act-code" value={code} onChange={(e) => setCode(e.target.value)} className="font-mono" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="act-name">{t("activities.colName")}</Label>
            <Input id="act-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="act-unit">{t("common.unit")}</Label>
              <Input id="act-unit" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="—" disabled />
            </div>
            <div className="space-y-2">
              <Label htmlFor="act-qty">{t("activities.colTotalQty")}</Label>
              <Input id="act-qty" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="act-weight">{t("activities.weightPercent")}</Label>
            <Input
              id="act-weight"
              value={weightPct}
              onChange={(e) => setWeightPct(e.target.value)}
              placeholder="12.5"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="act-desc">{t("activities.description")}</Label>
            <textarea
              id="act-desc"
              className="min-h-20 w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">{t("activities.scheduleSection")}</h3>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>{t("schedule.colPlannedStart")}</Label>
              <JalaliDatePicker name="planned_start" value={plannedStart} onChange={setPlannedStart} />
            </div>
            <div className="space-y-2">
              <Label>{t("schedule.colPlannedFinish")}</Label>
              <JalaliDatePicker name="planned_finish" value={plannedFinish} onChange={setPlannedFinish} />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            {t("activities.plannedDuration")}:{" "}
            {plannedDuration != null ? t("activities.daysCount", { count: plannedDuration }) : "—"}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="act-duration">{t("schedule.durationDays")}</Label>
              <Input
                id="act-duration"
                type="number"
                min={0}
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
                disabled={isMilestone}
              />
            </div>
            <div className="flex items-end pb-2">
              <Checkbox
                name="is_milestone"
                label={t("schedule.isMilestone")}
                checked={isMilestone}
                onChange={(e) => {
                  const checked = Boolean(
                    (e.target as unknown as { value: boolean }).value,
                  );
                  setIsMilestone(checked);
                  if (checked) setDurationDays("0");
                }}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>{t("schedule.forecastStart")}</Label>
              <JalaliDatePicker name="forecast_start" value={forecastStart} onChange={setForecastStart} />
            </div>
            <div className="space-y-2">
              <Label>{t("schedule.forecastFinish")}</Label>
              <JalaliDatePicker name="forecast_finish" value={forecastFinish} onChange={setForecastFinish} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>{t("activities.actualStart")}</Label>
              <JalaliDatePicker name="actual_start" value={actualStart} onChange={setActualStart} />
            </div>
            <div className="space-y-2">
              <Label>{t("activities.actualFinish")}</Label>
              <JalaliDatePicker name="actual_finish" value={actualFinish} onChange={setActualFinish} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="act-calendar">{t("schedule.workingCalendar")}</Label>
            <select
              id="act-calendar"
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
              value={workingCalendarId}
              onChange={(e) => setWorkingCalendarId(e.target.value)}
            >
              <option value="">{t("schedule.calendarDefault")}</option>
              {calendars.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.is_default ? ` (${t("schedule.calendarDefault")})` : ""}
                </option>
              ))}
            </select>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">{t("common.owner")}</h3>
          <select
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            value={responsibleId}
            onChange={(e) => setResponsibleId(e.target.value)}
          >
            <option value="">—</option>
            {members.filter((m) => m.user_id).map((m) => (
              <option key={m.user_id!} value={m.user_id!}>{m.full_name}</option>
            ))}
          </select>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">WBS</h3>
          <Input
            placeholder={t("activities.searchWbs")}
            value={wbsSearch}
            onChange={(e) => setWbsSearch(e.target.value)}
          />
          <select
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            value={wbsId}
            onChange={(e) => setWbsId(e.target.value)}
          >
            {filteredWbs.map((n) => (
              <option key={n.wbs_id} value={n.wbs_id}>
                {"—".repeat(Math.max(0, n.depth - 1))} {n.wbs_code} — {n.wbs_name}
              </option>
            ))}
          </select>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-muted-foreground">{t("common.status")}</h3>
          <select
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
            value={status}
            onChange={(e) => setStatus(e.target.value as ActivityStatus)}
          >
            {STATUS_OPTIONS_KEYS.map((o) => (
              <option key={o.value} value={o.value}>{t(o.key)}</option>
            ))}
          </select>
        </section>

        </fieldset>
        {activity ? (
          <section className="space-y-2 text-sm" data-testid="activity-import-facts">
            <h3 className="text-sm font-semibold text-muted-foreground">{t("activities.importedFacts", "Imported schedule facts")}</h3>
            <dl className="grid grid-cols-2 gap-2">
              <div>
                <dt>{t("activities.plannedPercent", "Planned percent")}</dt>
                <dd>{activity.planned_percent ?? t("activities.unknown", "Unknown")}</dd>
              </div>
              <div>
                <dt>{t("activities.critical", "Critical")}</dt>
                <dd>
                  {activity.is_critical == null
                    ? t("activities.unknown", "Unknown")
                    : activity.is_critical
                      ? t("activities.criticalYes", "Yes")
                      : t("activities.criticalNo", "No")}
                </dd>
              </div>
              <div>
                <dt>{t("activities.totalSlack", "Total slack (days)")}</dt>
                <dd>{activity.total_slack_days ?? t("activities.unknown", "Unknown")}</dd>
              </div>
              <div>
                <dt>{t("activities.freeSlack", "Free slack (days)")}</dt>
                <dd>{activity.free_slack_days ?? t("activities.unknown", "Unknown")}</dd>
              </div>
            </dl>
          </section>
        ) : null}
        {isEdit && activity ? (
          <MeasurementEditor projectId={projectId} activityId={activity.activity_id} />
        ) : (
          <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
            {t("activities.measurementAfterSaveHint")}
          </p>
        )}

        {weightSummary ? (
          <div className="rounded-lg border border-border p-3">
            <div className="mb-2 flex justify-between text-xs text-muted-foreground">
              <span>{t("activities.totalWeight")}</span>
              <span>{Math.round(weightSummary.total_weight * 1000) / 10}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div
                className={cn("h-full transition-all", weightBarColor)}
                style={{ width: `${Math.min(100, weightSummary.total_weight * 100)}%` }}
              />
            </div>
            {weightSummary.warning ? (
              <p className="mt-2 text-xs text-warning-700 dark:text-warning-400">{weightSummary.warning}</p>
            ) : null}
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}
