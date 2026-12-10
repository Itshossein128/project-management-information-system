import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Trash2 } from "lucide-react";

import { ApiRequestError } from "@/app/lib/api-client";
import { getLocalSnapshot, getOperationsForReport } from "@/app/lib/offlineDB";
import { getStoredActorId, requireStoredActorId } from "@/app/lib/auth-storage";
import { queueUnitReportOperation } from "@/app/lib/offlineWrite";
import { reconcileServerWithLocalSnapshot } from "@/app/lib/offlineHydration";
import { RowSyncStatusBadge } from "./row-sync-status-badge";
import {
  createUnitSection,
  deleteUnitSection,
  extractSectionErrors,
  fetchUnitSection,
  type CanonicalUnit,
  type UnitReport,
  type UnitSectionRow,
} from "@/app/lib/api/unit-reports";
import { Button, Field as BaseField, Input, Select, type FieldProps } from "@/components/form";

function Field({ label, name, children, ...props }: Omit<FieldProps, "children" | "name"> & { name?: string; children: ReactNode | (() => ReactNode) }) {
  const resolvedName = name ?? `section-${String(label).replace(/\s+/g, "-")}`;
  return <BaseField {...props} name={resolvedName} label={label}>{typeof children === "function" ? children : () => children}</BaseField>;
}

export interface StructuredSectionProps {
  businessId: string;
  unit: CanonicalUnit;
  report: UnitReport;
  section: string;
  titleKey: string;
  emptyKey: string;
  addKey: string;
  fields: Array<"text" | "description" | "concrete" | "hse" | "barrier">;
}

export function StructuredSection({
  businessId,
  unit,
  report,
  section,
  titleKey,
  emptyKey,
  addKey,
  fields,
}: StructuredSectionProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const editable = report.capabilities.can_edit &&
    (report.status === "draft" || report.status === "rejected");
  const [text, setText] = useState("");
  const [description, setDescription] = useState("");
  const [volume, setVolume] = useState("");
  const [location, setLocation] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unitName, setUnitName] = useState("");
  const [notes, setNotes] = useState("");
  const [structuralElement, setStructuralElement] = useState("");
  const [parcel, setParcel] = useState("");
  const [zone, setZone] = useState("");
  const [block, setBlock] = useState("");
  const [floor, setFloor] = useState("");
  const [batchingPlant, setBatchingPlant] = useState("");
  const [deliveryNote, setDeliveryNote] = useState("");
  const [labSampleCode, setLabSampleCode] = useState("");
  const [samplingState, setSamplingState] = useState("not_sampled");
  const [testSheetCount, setTestSheetCount] = useState("");
  const [severity, setSeverity] = useState("minor");
  const [action, setAction] = useState("");
  const [kind, setKind] = useState("issue");
  const [ownerUser, setOwnerUser] = useState("");
  const [due, setDue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const queryKey = ["unit-section", businessId, unit, report.id, section];

  const query = useQuery({
    networkMode: "always",
    queryKey,
    queryFn: async () => {
      const scopedSnapshot = async () => {
        const actor = getStoredActorId();
        if (!actor) return undefined;
        const snapshot = await getLocalSnapshot(report.id);
        return snapshot?.actor_id === actor && snapshot.project_id === String(businessId) && snapshot.unit === unit ? snapshot : undefined;
      };
      const applyLocal = async (rows: UnitSectionRow[]) => {
        const local = await scopedSnapshot();
        if (!local) return rows;
        return reconcileServerWithLocalSnapshot({}, rows, local, section, await getOperationsForReport(local.local_report_id)).rows as UnitSectionRow[];
      };
      const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
      if (isOffline) {
        const local = await scopedSnapshot();
        const base = (local?.base_rows?.[section] ?? []) as UnitSectionRow[];
        return applyLocal(base);
      }
      try {
        const rows = await fetchUnitSection(businessId, unit, report.id, section);
        return applyLocal(rows);
      } catch (err) {
        const local = await scopedSnapshot();
        if (local) {
          const base = (local.base_rows?.[section] ?? []) as UnitSectionRow[];
          return applyLocal(base);
        }
        throw err;
      }
    },
  });

  const create = useMutation({
    networkMode: "always",
    mutationFn: async () => {
      const payload: Record<string, unknown> = { row_number: (query.data?.length ?? 0) + 1 };
      if (fields.includes("text")) payload.text = text;
      if (fields.includes("description")) {
        payload.activity_description = description;
        payload.location = location;
        payload.quantity = quantity || null;
        payload.unit = unitName || null;
        payload.notes = notes;
      }
      if (fields.includes("concrete")) {
        payload.concrete_description = description || text;
        payload.volume_m3 = volume;
        payload.structural_element = structuralElement;
        payload.parcel = parcel || null;
        payload.zone = zone || null;
        payload.block = block || null;
        payload.floor = floor || null;
        payload.batching_plant = batchingPlant;
        payload.truck_delivery_note_number = deliveryNote;
        payload.lab_sample_code = labSampleCode;
        payload.sampling_state = samplingState;
        payload.test_sheet_count = testSheetCount || null;
        payload.notes = notes;
      }
      if (fields.includes("hse")) {
        payload.text = text;
        payload.severity = severity;
        payload.immediate_action = action;
      }
      if (fields.includes("barrier")) {
        payload.kind = kind;
        payload.text = text;
        payload.owner_user = ownerUser || null;
        payload.due_date = due || null;
      }
      if (!navigator.onLine) {
        return queueUnitReportOperation({ actorId: requireStoredActorId(), projectId: String(businessId), unit,
          reportDate: report.report_date, localReportId: report.id, operationKind: "create", targetType: section, payload });
      }
      return createUnitSection(businessId, unit, report.id, section, payload);
    },
    onSuccess: async () => {
      setText("");
      setDescription("");
      setVolume("");
      setLocation("");
      setQuantity("");
      setUnitName("");
      setNotes("");
      setStructuralElement("");
      setParcel("");
      setZone("");
      setBlock("");
      setFloor("");
      setBatchingPlant("");
      setDeliveryNote("");
      setLabSampleCode("");
      setSamplingState("not_sampled");
      setTestSheetCount("");
      setAction("");
      setOwnerUser("");
      setError(null);
      await qc.invalidateQueries({ queryKey });
    },
    onError: (err) => {
      const parsed = extractSectionErrors(err);
      const code = parsed.allErrors[0]?.code;
      setError(
        code
          ? t(`businessDepartment.unitReport.sections.${sectionKey(section)}.errors.${code}`, {
              defaultValue: parsed.topMessage || (err instanceof ApiRequestError ? err.message : ""),
            })
          : parsed.topMessage,
      );
    },
  });

  const remove = useMutation({
    networkMode: "always",
    mutationFn: async (row: UnitSectionRow & { client_id?: string }) => {
      if (!navigator.onLine) {
        await queueUnitReportOperation({ actorId: requireStoredActorId(), projectId: String(businessId), unit,
        reportDate: report.report_date, localReportId: report.id, operationKind: "delete", targetType: section,
        clientId: row.client_id, targetServerId: row.id || null, payload: {} });
        return;
      }
      await deleteUnitSection(businessId, unit, report.id, section, row.id);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey });
    },
  });

  const rows = query.data ?? [];

  return (
    <section className="space-y-4" data-testid={`unit-section-${section}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold tracking-tight">{t(titleKey)}</h3>
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
          {rows.length.toLocaleString("fa-IR")}
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border bg-muted/30 px-4 py-6 text-center text-sm text-muted-foreground">
          {t(emptyKey)}
        </p>
      ) : null}
      <ul className="space-y-2.5">
        {rows.map((row) => (
          <li
            key={row.id || (row as UnitSectionRow & { client_id?: string }).client_id}
            className="flex items-start justify-between gap-3 rounded-xl border border-border/70 bg-card p-3.5 text-sm shadow-2xs transition-colors hover:border-border"
          >
            <div className="flex min-w-0 flex-1 items-start gap-3">
              <div className="pt-0.5 shrink-0">
                <RowSyncStatusBadge
                  status={(row as UnitSectionRow & { sync_status?: string }).sync_status ?? "synced"}
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                {(row as UnitSectionRow & { field_error?: { field: string; code: string } }).field_error ? (
                  <p role="alert" data-testid="row-field-error" className="text-xs text-destructive">
                    {t("offline.fieldError", (row as unknown as { field_error: { field: string; code: string } }).field_error)}
                  </p>
                ) : null}
                <RowSummary row={row} overdueLabel={t("businessDepartment.unitReport.sections.issues.overdue")} />
              </div>
            </div>
            {editable ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="shrink-0 text-muted-foreground hover:text-destructive"
                onClick={() => remove.mutate(row)}
                aria-label={t("common.delete", { defaultValue: "Delete" })}
              >
                <Trash2 className="size-4" />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {editable ? (
        <form
          className="grid gap-2 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate();
          }}
        >
          {fields.includes("concrete") || fields.includes("description") ? (
            <Field label={t("businessDepartment.unitReport.sections.fields.description", "شرح") }>
              <Input value={description} onChange={(event) => setDescription(event.target.value)} required />
            </Field>
          ) : null}
          {fields.includes("concrete") ? (
            <Field label={t("businessDepartment.unitReport.sections.concrete.fields.volume", "حجم (مترمکعب)")}>
              <Input inputMode="decimal" value={volume} onChange={(event) => setVolume(event.target.value)} required />
            </Field>
          ) : null}
          {fields.includes("description") ? (
            <>
              <Field label={t("businessDepartment.unitReport.sections.fields.location", "محل") }><Input value={location} onChange={(event) => setLocation(event.target.value)} /></Field>
              <Field label={t("businessDepartment.unitReport.sections.fields.quantity", "مقدار") }><Input inputMode="decimal" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></Field>
              <Field label={t("businessDepartment.unitReport.sections.fields.unit", "واحد") }><Input value={unitName} onChange={(event) => setUnitName(event.target.value)} /></Field>
              <Field label={t("businessDepartment.unitReport.sections.fields.notes", "توضیحات") }><Input value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
            </>
          ) : null}
          {fields.includes("concrete") ? (
            <>
              <Field label={t("businessDepartment.unitReport.sections.concrete.fields.structuralElement", "عضو سازه‌ای") }><Input value={structuralElement} onChange={(event) => setStructuralElement(event.target.value)} /></Field>
              <Field label={t("businessDepartment.unitReport.sections.fields.parcel", "پارسل") }><Input value={parcel} onChange={(event) => setParcel(event.target.value)} /></Field>
              <Field label={t("businessDepartment.unitReport.sections.fields.location", "زون") }><Input value={zone} onChange={(event) => setZone(event.target.value)} /></Field>
              <Field label={t("businessDepartment.unitReport.sections.fields.block", "بلوک") }><Input value={block} onChange={(event) => setBlock(event.target.value)} /></Field>
              <Field label={t("businessDepartment.unitReport.sections.fields.floor", "طبقه") }><Input value={floor} onChange={(event) => setFloor(event.target.value)} /></Field>
              <Field label={t("businessDepartment.unitReport.sections.concrete.fields.batchingPlant", "بچینگ") }><Input value={batchingPlant} onChange={(event) => setBatchingPlant(event.target.value)} /></Field>
              <Field label={t("businessDepartment.unitReport.sections.concrete.fields.deliveryNote", "شماره حواله") }><Input value={deliveryNote} onChange={(event) => setDeliveryNote(event.target.value)} /></Field>
              <Field label={t("businessDepartment.unitReport.sections.concrete.fields.samplingState", "وضعیت نمونه‌گیری") }>
                <Select name="samplingState" value={samplingState} onChange={(event) => setSamplingState(event.target.value)} options={[
                  { value: "not_sampled", label: t("businessDepartment.unitReport.sections.concrete.samplingNotTaken", "نمونه‌گیری نشده") },
                  { value: "sampling_declared", label: t("businessDepartment.unitReport.sections.concrete.sampling", "نمونه‌گیری اعلام شده") },
                ]} />
              </Field>
              {samplingState === "sampling_declared" ? <>
                <Field label={t("businessDepartment.unitReport.sections.concrete.fields.labSampleCode", "کد نمونه آزمایشگاه") }><Input value={labSampleCode} onChange={(event) => setLabSampleCode(event.target.value)} required /></Field>
                <Field label={t("businessDepartment.unitReport.sections.concrete.fields.testSheetCount", "تعداد برگه آزمایش") }><Input inputMode="numeric" value={testSheetCount} onChange={(event) => setTestSheetCount(event.target.value)} required /></Field>
              </> : null}
              <Field label={t("businessDepartment.unitReport.sections.fields.notes", "توضیحات") }><Input value={notes} onChange={(event) => setNotes(event.target.value)} /></Field>
            </>
          ) : null}
          {fields.includes("barrier") ? (
            <Field label={t("businessDepartment.unitReport.sections.issues.tab")}>
              <Select
                name="issueKind"
                value={kind}
                onChange={(event) => setKind(event.target.value)}
                options={[
                  { value: "issue", label: t("businessDepartment.unitReport.sections.issues.kindIssue", "مسئله") },
                  { value: "barrier", label: t("businessDepartment.unitReport.sections.issues.kindBarrier", "مانع") },
                ]}
              />
            </Field>
          ) : null}
          {fields.includes("text") || fields.includes("hse") || fields.includes("barrier") ? (
            <Field label={t(titleKey)}>
              <Input value={text} onChange={(event) => setText(event.target.value)} required />
            </Field>
          ) : null}
          {fields.includes("hse") ? (
            <>
              <Field label={t("businessDepartment.unitReport.sections.hse.severity", "شدت") }>
                <Select
                  name="severity"
                  value={severity}
                  onChange={(event) => setSeverity(event.target.value)}
                  options={[
                    { value: "minor", label: t("businessDepartment.unitReport.sections.hse.minor", "جزئی") },
                    { value: "moderate", label: t("businessDepartment.unitReport.sections.hse.moderate", "متوسط") },
                    { value: "major", label: t("businessDepartment.unitReport.sections.hse.major", "عمده") },
                  ]}
                />
              </Field>
              <Field label={t("businessDepartment.unitReport.sections.hse.immediateAction", "اقدام فوری") }>
                <Input value={action} onChange={(event) => setAction(event.target.value)} required />
              </Field>
            </>
          ) : null}
          {fields.includes("barrier") ? (
            <Field label={t("businessDepartment.unitReport.sections.issues.dueDate", "تاریخ سررسید") }>
              <Input type="date" value={due} onChange={(event) => setDue(event.target.value)} />
            </Field>
          ) : null}
          {fields.includes("barrier") ? (
            <Field label={t("businessDepartment.unitReport.sections.issues.owner", "شناسه مسئول پیگیری") }>
              <Input value={ownerUser} onChange={(event) => setOwnerUser(event.target.value)} required={kind === "barrier"} />
            </Field>
          ) : null}
          {error ? (
            <p className="text-xs text-destructive sm:col-span-2" role="alert">
              {error}
            </p>
          ) : null}
          <div>
            <Button type="submit" disabled={create.isPending}>
              {t(addKey)}
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

function sectionKey(section: string): string {
  if (section === "general-activities") return "general";
  if (section === "hse-incidents") return "hse";
  if (section === "concrete") return "concrete";
  if (section === "issues") return "issues";
  return "visits";
}

const SEVERITY_META: Record<string, { labelFa: string; className: string }> = {
  minor: {
    labelFa: "جزئی",
    className: "bg-warning-500/15 text-warning-700 dark:text-warning-300 border-warning-500/30",
  },
  moderate: {
    labelFa: "متوسط",
    className: "bg-safety-500/15 text-safety-700 dark:text-safety-300 border-safety-500/30",
  },
  major: {
    labelFa: "شدید",
    className: "bg-danger-500/15 text-danger-700 dark:text-danger-300 border-danger-500/30",
  },
};

const ISSUE_KIND_META: Record<string, { labelFa: string; className: string }> = {
  barrier: {
    labelFa: "مانع اجرایی",
    className: "bg-danger-500/15 text-danger-700 dark:text-danger-300 border-danger-500/30",
  },
  issue: {
    labelFa: "مشکل",
    className: "bg-warning-500/15 text-warning-700 dark:text-warning-300 border-warning-500/30",
  },
};

function RowSummary({ row, overdueLabel }: { row: UnitSectionRow; overdueLabel: string }) {
  const label =
    row.activity_description ||
    row.concrete_description ||
    row.text ||
    row.volume_m3 ||
    row.id;
  const overdue = row.due_date ? row.due_date < new Date().toISOString().slice(0, 10) : false;
  const severityInfo = row.severity ? SEVERITY_META[row.severity] : null;
  const kindInfo = row.kind ? ISSUE_KIND_META[row.kind] : null;
  const extra = row as UnitSectionRow & {
    immediate_action?: string;
    structural_element?: string;
    batching_plant?: string;
    sampling_state?: string;
    location?: string;
    quantity?: string | number | null;
    unit?: string | null;
    notes?: string;
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {kindInfo ? (
          <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${kindInfo.className}`}>
            {kindInfo.labelFa}
          </span>
        ) : null}
        {severityInfo ? (
          <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${severityInfo.className}`}>
            شدت: {severityInfo.labelFa}
          </span>
        ) : row.severity ? (
          <span className="inline-flex items-center rounded-md border border-border bg-muted px-2 py-0.5 text-[11px] font-medium">
            {row.severity}
          </span>
        ) : null}
        {row.volume_m3 ? (
          <span className="inline-flex items-center rounded-md border border-brand-500/30 bg-brand-500/10 px-2 py-0.5 text-[11px] font-semibold text-brand-700 dark:text-brand-300">
            {row.volume_m3} m³
          </span>
        ) : null}
        {extra.sampling_state === "sampling_declared" ? (
          <span className="inline-flex items-center rounded-md border border-success-500/30 bg-success-500/10 px-2 py-0.5 text-[11px] font-medium text-success-700 dark:text-success-300">
            نمونه‌گیری شده
          </span>
        ) : null}
        {overdue ? (
          <span className="inline-flex items-center rounded-md border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
            {overdueLabel}
          </span>
        ) : null}
      </div>
      <p className="font-medium leading-relaxed text-foreground">{label}</p>
      {(extra.immediate_action || extra.structural_element || extra.batching_plant || extra.location || extra.quantity || extra.notes || row.due_date) ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {extra.immediate_action ? <span>اقدام فوری: {extra.immediate_action}</span> : null}
          {extra.structural_element ? <span>عضو: {extra.structural_element}</span> : null}
          {extra.batching_plant ? <span>بچینگ: {extra.batching_plant}</span> : null}
          {extra.location ? <span>محل: {extra.location}</span> : null}
          {extra.quantity ? <span>مقدار: {extra.quantity} {extra.unit || ""}</span> : null}
          {row.due_date ? <span>سررسید: {row.due_date}</span> : null}
          {extra.notes ? <span>یادداشت: {extra.notes}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
