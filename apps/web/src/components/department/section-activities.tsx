import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ClipboardList,
  Gauge,
  HelpCircle,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { PATHS } from "@/app/routeVars";
import { jalaliToIso } from "@/app/lib/jalali-utils";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";

import {
  useCreateUnitReportActivity,
  useDeleteUnitReportActivity,
  useUnitReportActivitiesQuery,
  useUpdateUnitReportActivity,
} from "@/app/hooks/queries";
import { useSubmitIdempotencyKey } from "@/app/hooks/useSubmitIdempotencyKey";
import { UnsetQuantityBadge } from "@/components/daily_reports/UnsetQuantityBadge";
import {
  createActivity,
  fetchActivities,
  type Activity,
} from "@/app/lib/api/activities";
import {
  asList,
  createStakeholder,
  fetchProjectContractors,
} from "@/app/lib/api/central-data";
import {
  extractSectionErrors,
  type CanonicalUnit,
  type SectionFieldError,
  type UnitReport,
  type UnitReportActivityPayload,
  type UnitReportActivityRow,
  uploadUnitReportAttachment,
} from "@/app/lib/api/unit-reports";
import { createWBSNode, fetchWBSFlat } from "@/app/lib/api/wbs";
import {
  CONSTRUCTION_UNIT_OPTIONS,
  ELECTRICAL_MEASUREMENT_UNITS,
} from "@/app/lib/construction-units";
import { RowSyncStatusBadge } from "./row-sync-status-badge";
import {
  Button,
  Checkbox,
  CreatableSelect,
  Field as BaseField,
  type FieldProps,
  Input,
  TextArea,
} from "@/components/form";
import type { SelectOption } from "@/components/form/Select";

function Field({ label, name, children, ...props }: Omit<FieldProps, "children" | "name"> & { name?: string; children: ReactNode | (() => ReactNode) }) {
  const resolvedName = name ?? `section-${String(label).replace(/\s+/g, "-")}`;
  return <BaseField {...props} name={resolvedName} label={label}>{typeof children === "function" ? children : () => children}</BaseField>;
}

export interface SectionActivitiesProps {
  businessId: string;
  unit: CanonicalUnit;
  report: UnitReport;
}

interface ActivityFormState {
  activity_ref: string;
  activity_description: string;
  shift: string;
  contractor_ref: string;
  crew_name: string;
  foreman_count: string;
  worker_count: string;
  parcel: string;
  block: string;
  floor: string;
  zone: string;
  quantity: string;
  unit: string;
  execution_percentage: string;
  shift_hours: string;
  is_hydrostatic_tested: boolean;
  test_pressure_bar: string;
  test_duration_minutes: string;
  test_outcome: string;
  tested_segment: string;
  notes: string;
}

const EMPTY_ACTIVITY_FORM: ActivityFormState = {
  activity_ref: "",
  activity_description: "",
  shift: "shift_1",
  contractor_ref: "",
  crew_name: "",
  foreman_count: "0",
  worker_count: "1",
  parcel: "",
  block: "",
  floor: "",
  zone: "",
  quantity: "",
  unit: "m3",
  execution_percentage: "",
  shift_hours: "8.00",
  is_hydrostatic_tested: false,
  test_pressure_bar: "",
  test_duration_minutes: "",
  test_outcome: "PASSED",
  tested_segment: "",
  notes: "",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VALID_SHIFTS = new Set(["shift_1", "shift_2", "shift_3"]);
const VALID_TEST_OUTCOMES = new Set(["PASSED", "FAILED"]);

const FIELD_CONTROL_IDS: Record<string, string> = {
  activity_ref: "select-unitActivityRef",
  activity_description: "input-unitActivityDescription",
  shift: "select-unitActivityShift",
  contractor_ref: "select-unitActivityContractor",
  crew_name: "input-unitActivityCrewName",
  foreman_count: "input-unitActivityForemanCount",
  worker_count: "input-unitActivityWorkerCount",
  parcel: "input-unitActivityParcel",
  block: "input-unitActivityBlock",
  floor: "input-unitActivityFloor",
  zone: "input-unitActivityZone",
  quantity: "input-unitActivityQuantity",
  unit: "select-unitActivityUnit",
  execution_percentage: "input-unitActivityExecutionPercentage",
  shift_hours: "input-unitActivityShiftHours",
  test_pressure_bar: "input-unitActivityTestPressure",
  test_duration_minutes: "input-unitActivityTestDuration",
  test_outcome: "select-unitActivityTestOutcome",
  tested_segment: "input-unitActivityTestedSegment",
  notes: "input-unitActivityNotes",
};

const FIELD_LABEL_KEYS: Record<string, string> = {
  activity_ref: "businessDepartment.unitReport.sections.activities.fields.activityRef",
  activity_description:
    "businessDepartment.unitReport.sections.activities.fields.activityDescription",
  shift: "businessDepartment.unitReport.sections.activities.fields.shift",
  contractor_ref: "businessDepartment.unitReport.sections.activities.fields.contractor",
  crew_name: "businessDepartment.unitReport.sections.activities.fields.crewName",
  foreman_count: "businessDepartment.unitReport.sections.activities.fields.foremanCount",
  worker_count: "businessDepartment.unitReport.sections.activities.fields.workerCount",
  quantity: "businessDepartment.unitReport.sections.activities.fields.quantity",
  unit: "businessDepartment.unitReport.sections.activities.fields.unit",
  execution_percentage:
    "businessDepartment.unitReport.sections.activities.fields.executionPercentage",
  shift_hours: "businessDepartment.unitReport.sections.activities.fields.shiftHours",
  test_pressure_bar:
    "businessDepartment.unitReport.sections.activities.fields.testPressureBar",
  test_duration_minutes:
    "businessDepartment.unitReport.sections.activities.fields.testDurationMinutes",
  test_outcome: "businessDepartment.unitReport.sections.activities.fields.testOutcome",
  tested_segment:
    "businessDepartment.unitReport.sections.activities.fields.testedSegment",
};

const FIELD_ORDER = [
  "activity_ref",
  "activity_description",
  "shift",
  "contractor_ref",
  "crew_name",
  "foreman_count",
  "worker_count",
  "quantity",
  "unit",
  "execution_percentage",
  "shift_hours",
  "test_pressure_bar",
  "test_duration_minutes",
  "test_outcome",
  "tested_segment",
] as const;

function parseOptionalInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.trunc(num);
}

function validateActivityField(
  field: keyof ActivityFormState,
  state: ActivityFormState,
): SectionFieldError | null {
  switch (field) {
    case "activity_ref": {
      if (!state.activity_ref.trim()) {
        return {
          field: "activity_ref",
          code: "activity_ref_required",
          message: "انتخاب فعالیت WBS الزامی است.",
        };
      }
      return null;
    }
    case "shift": {
      if (!state.shift.trim() || !VALID_SHIFTS.has(state.shift.trim())) {
        return {
          field: "shift",
          code: "invalid_shift",
          message: "شیفت انتخاب‌شده معتبر نیست (فقط شیفت ۱ تا ۳ مجاز است).",
        };
      }
      return null;
    }
    case "foreman_count":
    case "worker_count": {
      const raw = state[field].trim();
      if (!raw) return null;
      const num = Number(raw);
      if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0) {
        return {
          field,
          code: "headcount_must_be_non_negative",
          message: "تعداد نفرات باید عددی صحیح و غیرمنفی باشد.",
        };
      }
      return null;
    }
    case "quantity": {
      const raw = state.quantity.trim();
      if (!raw) return null;
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 0) {
        return {
          field: "quantity",
          code: "quantity_must_be_positive",
          message: "مقدار فعالیت اجرایی نمی‌تواند منفی باشد (صفر یا بیشتر مجاز است).",
        };
      }
      return null;
    }
    case "execution_percentage": {
      const raw = state.execution_percentage.trim();
      if (!raw) return null;
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 0 || num > 100) {
        return {
          field: "execution_percentage",
          code: "percent_must_be_between_0_and_100",
          message: "درصد پیشرفت باید بین ۰ تا ۱۰۰ باشد.",
        };
      }
      return null;
    }
    case "shift_hours": {
      const raw = state.shift_hours.trim();
      if (!raw) return null;
      const num = Number(raw);
      if (!Number.isFinite(num) || num < 0 || num > 24) {
        return {
          field: "shift_hours",
          code: "shift_hours_out_of_range",
          message: "ساعت شیفت باید بین ۰ تا ۲۴ ساعت باشد.",
        };
      }
      return null;
    }
    case "test_pressure_bar": {
      if (!state.is_hydrostatic_tested) return null;
      const raw = state.test_pressure_bar.trim();
      const num = Number(raw);
      if (!raw || !Number.isFinite(num) || num <= 0) {
        return {
          field: "test_pressure_bar",
          code: "invalid_test_pressure_value",
          message: "فشار آزمون باید عددی مثبت باشد.",
        };
      }
      return null;
    }
    case "test_duration_minutes": {
      if (!state.is_hydrostatic_tested) return null;
      const raw = state.test_duration_minutes.trim();
      if (!raw) return null;
      const num = Number(raw);
      if (!Number.isFinite(num) || !Number.isInteger(num) || num < 1) {
        return {
          field: "test_duration_minutes",
          code: "invalid_test_duration",
          message: "مدت آزمون باید عددی صحیح و بزرگتر از صفر باشد.",
        };
      }
      return null;
    }
    case "test_outcome": {
      if (!state.is_hydrostatic_tested) return null;
      if (!VALID_TEST_OUTCOMES.has(state.test_outcome)) {
        return {
          field: "test_outcome",
          code: "invalid_test_outcome",
          message: "نتیجه آزمون باید قبول یا مردود باشد.",
        };
      }
      return null;
    }
    default:
      return null;
  }
}

function validateActivityForm(
  state: ActivityFormState,
): Record<string, SectionFieldError[]> {
  const errors: Record<string, SectionFieldError[]> = {};
  for (const field of FIELD_ORDER) {
    const err = validateActivityField(field, state);
    if (err) {
      errors[field] = [err];
    }
  }
  return errors;
}

export function SectionActivities({
  businessId,
  unit,
  report,
}: SectionActivitiesProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const canEdit =
    report.capabilities.can_edit &&
    (report.status === "draft" || report.status === "rejected");

  const activitiesSectionQuery = useUnitReportActivitiesQuery(
    businessId,
    unit,
    report.id,
    Boolean(report.id),
  );
  const rows = activitiesSectionQuery.data ?? [];

  const normalizedReportDate = report.report_date?.includes("/")
    ? jalaliToIso(report.report_date)
    : report.report_date;
  const createMutation = useCreateUnitReportActivity(
    businessId,
    unit,
    report.id,
    normalizedReportDate,
  );
  const { getKeyForPayload, resetKey } = useSubmitIdempotencyKey();
  const updateMutation = useUpdateUnitReportActivity(
    businessId,
    unit,
    report.id,
    normalizedReportDate,
  );
  const deleteMutation = useDeleteUnitReportActivity(
    businessId,
    unit,
    report.id,
    normalizedReportDate,
  );

  // Project WBS activities for searchable creatable select
  const projectActivitiesQuery = useQuery({
    queryKey: ["activities-lite", businessId],
    queryFn: () => fetchActivities(businessId, { per_page: 500 }),
    enabled: Boolean(businessId),
  });

  // Project contractors for searchable creatable select
  const projectContractorsQuery = useQuery({
    queryKey: ["project-contractors", businessId],
    queryFn: async () => asList(await fetchProjectContractors(businessId)),
    enabled: Boolean(businessId),
  });

  const wbsActivityOptions = useMemo<SelectOption[]>(() => {
    const list: Activity[] = projectActivitiesQuery.data?.results ?? [];
    return list
      .filter((a) => a.status === "not_started" || a.status === "in_progress")
      .map((a) => ({
        value: String(a.activity_id),
        label: `${a.activity_code} — ${a.activity_name}`,
      }));
  }, [projectActivitiesQuery.data]);

  const activityById = useMemo(() => {
    const map = new Map<string, Activity>();
    for (const a of projectActivitiesQuery.data?.results ?? []) {
      map.set(String(a.activity_id), a);
    }
    return map;
  }, [projectActivitiesQuery.data]);

  const contractorOptions = useMemo<SelectOption[]>(() => {
    const list = asList(projectContractorsQuery.data);
    return list.map((c) => ({
      value: String(c.id),
      label: c.organization_name
        ? `${c.name} (${c.organization_name})`
        : c.name,
    }));
  }, [projectContractorsQuery.data]);

  const contractorLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of asList(projectContractorsQuery.data)) {
      map.set(
        String(c.id),
        c.organization_name ? `${c.name} (${c.organization_name})` : c.name,
      );
    }
    return map;
  }, [projectContractorsQuery.data]);

  const shiftOptions = useMemo<SelectOption[]>(
    () => [
      {
        value: "shift_1",
        label: t(
          "businessDepartment.unitReport.sections.activities.shifts.shift_1",
        ),
      },
      {
        value: "shift_2",
        label: t(
          "businessDepartment.unitReport.sections.activities.shifts.shift_2",
        ),
      },
      {
        value: "shift_3",
        label: t(
          "businessDepartment.unitReport.sections.activities.shifts.shift_3",
        ),
      },
    ],
    [t],
  );

  const [form, setForm] = useState<ActivityFormState>(EMPTY_ACTIVITY_FORM);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<
    Record<string, SectionFieldError[]>
  >({});
  const [bannerError, setBannerError] = useState<{
    code: string | null;
    message: string;
    isValidationSummary?: boolean;
  } | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const interactedFieldsRef = useRef<Set<string>>(new Set());
  const announceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [attachmentRowId, setAttachmentRowId] = useState("");
  const [attachmentMessage, setAttachmentMessage] = useState<string | null>(null);
  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!attachmentFile || !attachmentRowId) throw new Error("attachment_selection_required");
      if (!["image/jpeg", "image/png"].includes(attachmentFile.type)) {
        throw new Error("unsupported_file_format");
      }
      if (attachmentFile.size > 10 * 1024 * 1024) throw new Error("file_too_large");
      return uploadUnitReportAttachment(businessId, unit, report.id, {
        file: attachmentFile,
        rowId: attachmentRowId,
      });
    },
    onSuccess: () => {
      setAttachmentFile(null);
      setAttachmentRowId("");
      setAttachmentMessage(t("businessDepartment.unitReport.sections.attachments.saved", "تصویر ثبت شد؛ دریافت فایل به فضای ذخیره‌سازی پیکربندی‌شده وابسته است."));
    },
    onError: (err) => {
      const code = err instanceof Error ? err.message : "upload_failed";
      const parsed = extractSectionErrors(err);
      setAttachmentMessage(t(`businessDepartment.unitReport.sections.attachments.errors.${code}`, {
        defaultValue: parsed.topMessage || code,
      }));
    },
  });

  const computedHeadcount = useMemo(() => {
    const f = parseOptionalInt(form.foreman_count) ?? 0;
    const w = parseOptionalInt(form.worker_count) ?? 0;
    return f + w;
  }, [form.foreman_count, form.worker_count]);

  const translateErrorCode = (code: string, fallback?: string): string => {
    const sectionKey = `businessDepartment.unitReport.sections.activities.errors.${code}`;
    const sectionTranslated = t(sectionKey);
    if (sectionTranslated !== sectionKey) {
      return sectionTranslated;
    }
    const globalKey = `errors.${code}`;
    const globalTranslated = t(globalKey);
    if (globalTranslated !== globalKey) {
      return globalTranslated;
    }
    return fallback || code;
  };

  const focusFieldControl = (field: string) => {
    const controlId = FIELD_CONTROL_IDS[field];
    if (!controlId) return;
    requestAnimationFrame(() => {
      const el = document.getElementById(controlId);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.focus({ preventScroll: true });
      }
    });
  };

  const announceFieldError = (field: string, message: string) => {
    if (announceTimerRef.current) clearTimeout(announceTimerRef.current);
    const labelKey = FIELD_LABEL_KEYS[field];
    const fieldLabel = labelKey ? t(labelKey) : field;
    setLiveAnnouncement("");
    announceTimerRef.current = setTimeout(() => {
      setLiveAnnouncement(`${fieldLabel}: ${message}`);
    }, 300);
  };

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      if (Object.keys(next).length === 0) {
        setBannerError((current) =>
          current?.isValidationSummary ? null : current,
        );
      }
      return next;
    });
  };

  const setFieldValue = <K extends keyof ActivityFormState>(
    field: K,
    value: ActivityFormState[K],
  ) => {
    interactedFieldsRef.current.add(field);
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === "is_hydrostatic_tested" && value === false) {
        clearFieldError("test_pressure_bar");
        clearFieldError("test_duration_minutes");
        clearFieldError("test_outcome");
      }
      return next;
    });
    clearFieldError(field);
    setBannerError((current) =>
      current && !current.isValidationSummary ? null : current,
    );
  };

  const handleFieldBlur = (field: keyof ActivityFormState) => {
    if (!interactedFieldsRef.current.has(field)) return;
    const err = validateActivityField(field, form);
    if (err) {
      const translated = translateErrorCode(err.code, err.message);
      setFieldErrors((prev) => ({ ...prev, [field]: [err] }));
      announceFieldError(field, translated);
    } else {
      clearFieldError(field);
    }
  };

  const handleSelectWbsActivity = (nextActivityId: string) => {
    interactedFieldsRef.current.add("activity_ref");
    const found = activityById.get(nextActivityId);
    setForm((prev) => ({
      ...prev,
      activity_ref: nextActivityId,
      activity_description:
        prev.activity_description.trim() === "" && found
          ? found.activity_name
          : prev.activity_description,
    }));
    clearFieldError("activity_ref");
    setBannerError((current) =>
      current && !current.isValidationSummary ? null : current,
    );
  };

  const handleCreateWbsActivityOption = async (
    rawQuery: string,
  ): Promise<SelectOption> => {
    const trimmed = rawQuery.trim();
    if (UUID_REGEX.test(trimmed)) {
      return { value: trimmed, label: trimmed };
    }
    let wbsNodes = await fetchWBSFlat(businessId);
    let wbsId = wbsNodes[0]?.wbs_id;
    if (!wbsId) {
      const createdWbs = await createWBSNode(businessId, {
        wbs_code: "1",
        wbs_name: trimmed,
        status: "active",
      });
      wbsId = createdWbs.wbs_id;
    }
    const code = `ACT-${Date.now().toString().slice(-5)}`;
    const created = await createActivity(businessId, {
      wbs_id: wbsId,
      activity_code: code,
      activity_name: trimmed,
      status: "in_progress",
    });
    await queryClient.invalidateQueries({
      queryKey: ["activities-lite", businessId],
    });
    if (!form.activity_description.trim()) {
      setForm((prev) => ({
        ...prev,
        activity_description: created.activity_name,
      }));
    }
    return {
      value: String(created.activity_id),
      label: `${created.activity_code} — ${created.activity_name}`,
    };
  };

  const handleCreateContractorOption = async (
    rawQuery: string,
  ): Promise<SelectOption> => {
    const trimmed = rawQuery.trim();
    if (UUID_REGEX.test(trimmed)) {
      return { value: trimmed, label: trimmed };
    }
    const created = await createStakeholder(businessId, {
      name: trimmed,
      role: "contractor",
      status: "active",
    });
    await queryClient.invalidateQueries({
      queryKey: ["project-contractors", businessId],
    });
    return {
      value: String(created.id),
      label: created.name,
    };
  };

  const resetForm = () => {
    setForm(EMPTY_ACTIVITY_FORM);
    setEditingRowId(null);
    setFieldErrors({});
    setBannerError(null);
    setLiveAnnouncement("");
    interactedFieldsRef.current.clear();
    resetKey();
  };

  const startEditRow = (row: UnitReportActivityRow) => {
    setEditingRowId(row.id);
    setFieldErrors({});
    setBannerError(null);
    setLiveAnnouncement("");
    interactedFieldsRef.current.clear();
    setForm({
      activity_ref: row.activity_ref ?? "",
      activity_description: row.activity_description ?? "",
      shift: row.shift ?? "shift_1",
      contractor_ref: row.contractor_ref ?? "",
      crew_name: row.crew_name ?? "",
      foreman_count:
        row.foreman_count != null ? String(row.foreman_count) : "0",
      worker_count: row.worker_count != null ? String(row.worker_count) : "0",
      parcel: row.parcel ?? "",
      block: row.block ?? "",
      floor: row.floor ?? "",
      zone: row.zone ?? "",
      quantity: row.quantity != null ? String(row.quantity) : "",
      unit: row.unit ?? "",
      execution_percentage:
        row.execution_percentage != null ? String(row.execution_percentage) : "",
      shift_hours:
        row.shift_hours != null ? String(row.shift_hours) : "8.00",
      is_hydrostatic_tested: Boolean(row.is_hydrostatic_tested),
      test_pressure_bar:
        row.test_pressure_bar != null ? String(row.test_pressure_bar) : "",
      test_duration_minutes:
        row.test_duration_minutes != null ? String(row.test_duration_minutes) : "",
      test_outcome: row.test_outcome ?? "PASSED",
      tested_segment: row.tested_segment ?? "",
      notes: row.notes ?? "",
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;

    // Client-side validation before sending network request
    const clientErrors = validateActivityForm(form);
    const invalidFields = Object.keys(clientErrors);
    if (invalidFields.length > 0) {
      for (const f of invalidFields) {
        interactedFieldsRef.current.add(f);
      }
      setFieldErrors(clientErrors);
      const firstField = invalidFields[0]!;
      const firstErr = clientErrors[firstField]![0]!;
      setBannerError({
        code: firstErr.code,
        message: t(
          "businessDepartment.unitReport.sections.activities.form.validationSummary",
          {
            count: invalidFields.length,
            defaultValue: `لطفاً ${invalidFields.length} مورد خطا را در فرم بررسی و اصلاح کنید:`,
          },
        ),
        isValidationSummary: true,
      });
      focusFieldControl(firstField);
      return;
    }

    setFieldErrors({});
    setBannerError(null);

    const payload: UnitReportActivityPayload = {
      activity_ref: form.activity_ref.trim() || null,
      activity_description: form.activity_description.trim(),
      shift: form.shift.trim(),
      contractor_ref: form.contractor_ref.trim() || null,
      crew_name: form.crew_name.trim(),
      foreman_count: parseOptionalInt(form.foreman_count),
      worker_count: parseOptionalInt(form.worker_count),
      parcel: form.parcel.trim() || null,
      block: form.block.trim() || null,
      floor: form.floor.trim() || null,
      zone: form.zone.trim() || null,
      quantity: form.quantity.trim() !== "" ? form.quantity.trim() : null,
      unit: form.unit.trim() || null,
      execution_percentage:
        form.execution_percentage.trim() !== ""
          ? form.execution_percentage.trim()
          : null,
      shift_hours:
        form.shift_hours.trim() !== "" ? form.shift_hours.trim() : null,
      is_hydrostatic_tested: form.is_hydrostatic_tested,
      test_pressure_bar:
        form.is_hydrostatic_tested && form.test_pressure_bar.trim() !== ""
          ? form.test_pressure_bar.trim()
          : null,
      test_duration_minutes:
        form.is_hydrostatic_tested && form.test_duration_minutes.trim() !== ""
          ? parseOptionalInt(form.test_duration_minutes)
          : null,
      // CharField/ChoiceField on the API reject null; blank string is the unset value.
      test_outcome: form.is_hydrostatic_tested ? form.test_outcome : "",
      tested_segment:
        form.is_hydrostatic_tested && form.tested_segment.trim() !== ""
          ? form.tested_segment.trim()
          : "",
      notes: form.notes.trim(),
    };

    try {
      if (editingRowId) {
        await updateMutation.mutateAsync({
          rowId: editingRowId,
          patch: payload,
        });
      } else {
        await createMutation.mutateAsync({
          payload,
          idempotencyKey: getKeyForPayload(payload),
        });
      }
      resetForm();
    } catch (err) {
      const parsed = extractSectionErrors(err);
      setFieldErrors(parsed.fieldErrors);
      const serverInvalidFields = Object.keys(parsed.fieldErrors);
      const topCode = parsed.topCode ?? parsed.allErrors[0]?.code ?? null;
      const topMessage = topCode
        ? translateErrorCode(topCode, parsed.topMessage)
        : parsed.topMessage;
      setBannerError({
        code: topCode,
        message:
          serverInvalidFields.length > 1
            ? t(
                "businessDepartment.unitReport.sections.activities.form.validationSummary",
                {
                  count: serverInvalidFields.length,
                  defaultValue: `لطفاً ${serverInvalidFields.length} مورد خطا را در فرم بررسی و اصلاح کنید:`,
                },
              )
            : topMessage,
        isValidationSummary: serverInvalidFields.length > 0,
      });
      if (serverInvalidFields.length > 0) {
        focusFieldControl(serverInvalidFields[0]!);
      }
    }
  };

  const handleDeleteRow = async (rowId: string) => {
    if (!canEdit) return;
    setBannerError(null);
    try {
      await deleteMutation.mutateAsync(rowId);
      if (editingRowId === rowId) {
        resetForm();
      }
    } catch (err) {
      const parsed = extractSectionErrors(err);
      const topCode = parsed.topCode ?? parsed.allErrors[0]?.code ?? null;
      setBannerError({
        code: topCode,
        message: topCode
          ? translateErrorCode(topCode, parsed.topMessage)
          : parsed.topMessage,
      });
    }
  };

  const hasFieldError = (field: string) =>
    Boolean(fieldErrors[field] && fieldErrors[field]!.length > 0);

  const fieldErrorId = (field: string) =>
    hasFieldError(field) ? `chip-unitActivityError-${field}` : undefined;

  const renderFieldErrorChip = (field: string) => {
    const errs = fieldErrors[field];
    if (!errs || errs.length === 0) return null;
    const first = errs[0]!;
    return (
      <div
        id={`chip-unitActivityError-${field}`}
        data-testid={`activity-error-chip-${field}`}
        data-error-code={first.code}
        className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-danger-700 dark:text-danger-300"
      >
        <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>{translateErrorCode(first.code, first.message)}</span>
      </div>
    );
  };

  const activeFieldErrorEntries = useMemo(() => {
    const ordered: Array<{ field: string; error: SectionFieldError }> = [];
    const seen = new Set<string>();
    for (const field of FIELD_ORDER) {
      const first = fieldErrors[field]?.[0];
      if (first) {
        ordered.push({ field, error: first });
        seen.add(field);
      }
    }
    for (const [field, list] of Object.entries(fieldErrors)) {
      if (!seen.has(field) && list[0]) {
        ordered.push({ field, error: list[0] });
      }
    }
    return ordered;
  }, [fieldErrors]);

  const formatShiftLabel = (shiftValue: string): string => {
    const key = `businessDepartment.unitReport.sections.activities.shifts.${shiftValue}`;
    const translated = t(key);
    return translated !== key ? translated : shiftValue;
  };

  const inputClass =
    "bg-card border-input text-foreground placeholder:text-muted-foreground/70 hover:border-neutral-400 focus-visible:border-primary focus-visible:ring-primary/20 dark:bg-card dark:hover:border-neutral-600 aria-invalid:border-destructive aria-invalid:bg-danger-50/70 dark:aria-invalid:bg-destructive/15";
  const numericInputClass = `${inputClass} font-mono`;
  const fieldsetClass =
    "min-w-0 space-y-3.5 rounded-xl border border-border/80 bg-neutral-100/75 p-4 dark:bg-muted/25";
  const legendClass =
    "inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-card px-2.5 py-0.5 text-xs font-semibold text-foreground/85 shadow-2xs";

  const isSaving = createMutation.isPending || updateMutation.isPending;

  const measurementGuideHref = `/${PATHS.PROJECT}/${businessId}/${PATHS.PROJECT_PROGRESS}?guide=measurement`;

  const { startTour } = useProductTour({
    tourId: "unit-report-activities",
    steps: [
      {
        element: "[data-tour='unit-activities-section']",
        popover: {
          title: t("tour.unitReportActivities.sectionTitle"),
          description: t("tour.unitReportActivities.sectionDesc"),
          side: "bottom",
        },
      },
      {
        element: "[data-tour='unit-activities-prerequisite']",
        popover: {
          title: t("tour.unitReportActivities.prerequisiteTitle"),
          description: t("tour.unitReportActivities.prerequisiteDesc"),
          side: "bottom",
        },
      },
      {
        element: "[data-tour='unit-activities-form']",
        popover: {
          title: t("tour.unitReportActivities.formTitle"),
          description: t("tour.unitReportActivities.formDesc"),
          side: "top",
        },
      },
      {
        element: "[data-tour='unit-activities-submit']",
        popover: {
          title: t("tour.unitReportActivities.submitTitle"),
          description: t("tour.unitReportActivities.submitDesc"),
          side: "top",
        },
      },
    ],
  });

  const { startTour: startMeasurementErrorTour } = useProductTour({
    tourId: "unit-report-measurement-error",
    autoStart: false,
    steps: [
      {
        element: "[data-tour='unit-activities-error-banner']",
        popover: {
          title: t("tour.unitReportMeasurementError.bannerTitle"),
          description: t("tour.unitReportMeasurementError.bannerDesc"),
          side: "bottom",
        },
      },
      {
        element: "[data-tour='unit-activities-measurement-cta']",
        popover: {
          title: t("tour.unitReportMeasurementError.ctaTitle"),
          description: t("tour.unitReportMeasurementError.ctaDesc"),
          side: "bottom",
        },
      },
      {
        element: "[data-tour='unit-activities-prerequisite']",
        popover: {
          title: t("tour.unitReportMeasurementError.prerequisiteTitle"),
          description: t("tour.unitReportMeasurementError.prerequisiteDesc"),
          side: "bottom",
        },
      },
    ],
  });

  useEffect(() => {
    if (bannerError?.code !== "measurement_not_approved") return;
    const timer = window.setTimeout(() => startMeasurementErrorTour(), 350);
    return () => window.clearTimeout(timer);
  }, [bannerError?.code, startMeasurementErrorTour]);

  return (
    <div
      id="section-unitReportActivities"
      data-testid="unit-section-activities"
      data-tour="unit-activities-section"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3
            id="text-unitSectionActivitiesTitle"
            className="text-sm font-bold tracking-tight text-foreground sm:text-base"
          >
            {t("businessDepartment.unitReport.sections.activities.title")}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t("businessDepartment.unitReport.sections.activities.subtitle")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            id="badge-unitActivitiesCount"
            className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
          >
            {t("businessDepartment.unitReport.sections.activities.rowCount", {
              count: rows.length,
            })}
          </span>
          {canEdit ? <ProductTourButton onClick={startTour} /> : null}
        </div>
      </div>

      {canEdit ? (
        <aside
          data-tour="unit-activities-prerequisite"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning-300/60 bg-warning-50/70 px-3.5 py-2.5 text-xs text-warning-950 dark:border-warning-500/35 dark:bg-warning-950/25 dark:text-warning-100"
        >
          <div className="min-w-0 flex-1">
            <span className="font-semibold">
              {t("tour.unitReportActivities.prerequisiteCalloutTitle")}:{" "}
            </span>
            <span className="opacity-90">
              {t("tour.unitReportActivities.prerequisiteCalloutBody")}
            </span>
          </div>
          <Link
            to={measurementGuideHref}
            data-tour="unit-activities-measurement-cta"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-warning-400/50 bg-white/70 px-2.5 py-1 text-xs font-semibold text-warning-900 transition-colors hover:bg-white dark:bg-warning-950/60 dark:text-warning-50"
          >
            <HelpCircle className="size-3.5" aria-hidden="true" />
            {t("tour.unitReportActivities.openMeasurementGuide")}
          </Link>
        </aside>
      ) : null}

      {/* Single polite live region for blur-time validation error announcements */}
      <div aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      {bannerError ? (
        <div
          id="alert-unitActivitySectionError"
          data-testid="activity-section-error-banner"
          data-tour="unit-activities-error-banner"
          data-error-code={bannerError.code || undefined}
          role="alert"
          className="rounded-xl border border-danger-300 bg-danger-50/90 p-3.5 text-sm text-danger-800 dark:border-danger-500/40 dark:bg-danger-950/40 dark:text-danger-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 size-4 shrink-0 text-danger-600 dark:text-danger-400"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="font-semibold leading-snug">{bannerError.message}</p>
              {bannerError.code === "measurement_not_approved" ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => startMeasurementErrorTour()}
                    className="h-auto gap-1 border-danger-200 bg-card px-2.5 py-1 text-xs font-medium text-danger-700 shadow-2xs hover:bg-danger-100/60 hover:text-danger-800 dark:border-danger-500/35 dark:text-danger-200 dark:hover:bg-danger-900/50"
                  >
                    <HelpCircle className="size-3.5" aria-hidden="true" />
                    {t("tour.unitReportMeasurementError.showGuide")}
                  </Button>
                  <Link
                    to={measurementGuideHref}
                    className="inline-flex items-center gap-1 rounded-md border border-danger-200 bg-card px-2.5 py-1 text-xs font-semibold text-danger-800 shadow-2xs hover:bg-danger-100/60 dark:border-danger-500/35 dark:text-danger-100"
                  >
                    {t("tour.unitReportActivities.openMeasurementGuide")}
                  </Link>
                </div>
              ) : null}
              {activeFieldErrorEntries.length > 0 ? (
                <ul className="flex flex-wrap gap-1.5">
                  {activeFieldErrorEntries.map(({ field, error }) => {
                    const labelKey = FIELD_LABEL_KEYS[field];
                    const fieldLabel = labelKey ? t(labelKey) : field;
                    const errText = translateErrorCode(
                      error.code,
                      error.message,
                    );
                    return (
                      <li key={field}>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => focusFieldControl(field)}
                          className="h-auto gap-1 border-danger-200 bg-card px-2.5 py-1 text-xs font-medium text-danger-700 shadow-2xs hover:border-danger-300 hover:bg-danger-100/60 hover:text-danger-800 focus-visible:ring-2 focus-visible:ring-danger-500/40 dark:border-danger-500/35 dark:bg-card/80 dark:text-danger-200 dark:hover:bg-danger-900/50"
                        >
                          <span className="font-semibold">{fieldLabel}:</span>
                          <span>{errText}</span>
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <div data-tour="unit-activities-error-banner" className="hidden" aria-hidden="true" />
      )}

      {canEdit ? (
        <form
          id="form-unitReportActivityRow"
          data-testid="unit-activity-row-form"
          data-tour="unit-activities-form"
          aria-labelledby="text-unitActivityFormHeading"
          noValidate
          onSubmit={(e) => void handleSubmit(e)}
          className="overflow-hidden rounded-xl border border-neutral-300/80 bg-card shadow-xs dark:border-border"
        >
          {/* Form header strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-neutral-100/80 px-4 py-3 sm:px-5 dark:bg-muted/35">
            <div className="flex items-center gap-2">
              <h4
                id="text-unitActivityFormHeading"
                className="text-sm font-semibold text-foreground"
              >
                {editingRowId
                  ? t(
                      "businessDepartment.unitReport.sections.activities.form.editTitle",
                      "ویرایش ردیف فعالیت",
                    )
                  : t(
                      "businessDepartment.unitReport.sections.activities.form.newTitle",
                      "ثبت ردیف فعالیت جدید",
                    )}
              </h4>
              {editingRowId ? (
                <span className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                  {t("common.edit")}
                </span>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              {t(
                "businessDepartment.unitReport.sections.activities.form.requiredHint",
                "فیلدهای ستاره‌دار (*) الزامی هستند",
              ).split("*").map((part, idx, arr) => (
                <span key={idx}>
                  {part}
                  {idx < arr.length - 1 ? (
                    <span className="font-semibold text-destructive" aria-hidden="true">
                      *
                    </span>
                  ) : null}
                </span>
              ))}
            </p>
          </div>

          <div className="space-y-5 p-4 sm:p-5">
            {/* Group 1: Activity & Execution */}
            <fieldset className={fieldsetClass}>
              <legend className={legendClass}>
                <ClipboardList className="size-3.5 text-primary" aria-hidden="true" />
                {t(
                  "businessDepartment.unitReport.sections.activities.form.groups.activity",
                  "مشخصات فعالیت و اجرا",
                )}
              </legend>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                {/* WBS Activity (required) */}
                <div id="container-unitActivityRef" className="md:col-span-6">
                  <CreatableSelect
                    id="select-unitActivityRef"
                    name="unitActivityRef"
                    label={t(
                      "businessDepartment.unitReport.sections.activities.fields.activityRef",
                    )}
                    value={form.activity_ref}
                    onChange={handleSelectWbsActivity}
                    onBlur={() => handleFieldBlur("activity_ref")}
                    options={wbsActivityOptions}
                    onCreateOption={handleCreateWbsActivityOption}
                    placeholder={t(
                      "businessDepartment.unitReport.sections.activities.fields.activityRefPlaceholder",
                    )}
                    searchPlaceholder={t(
                      "businessDepartment.unitReport.sections.activities.fields.activityRefSearch",
                    )}
                    addLabel={t(
                      "businessDepartment.unitReport.sections.activities.fields.activityRefAdd",
                    )}
                    invalid={hasFieldError("activity_ref")}
                    ariaDescribedBy={fieldErrorId("activity_ref")}
                    required
                  />
                  {renderFieldErrorChip("activity_ref")}
                </div>

                {/* Activity Description */}
                <div
                  id="container-unitActivityDescription"
                  className="md:col-span-6"
                >
                  <Field
                    name="unitActivityDescription"
                    label={t(
                      "businessDepartment.unitReport.sections.activities.fields.activityDescription",
                    )}
                    htmlFor="input-unitActivityDescription"
                  >
                    {() => (
                      <Input
                        id="input-unitActivityDescription"
                        name="unitActivityDescription"
                        dir="auto"
                        className={inputClass}
                        value={form.activity_description}
                        onChange={(e) =>
                          setFieldValue("activity_description", e.target.value)
                        }
                        onBlur={() => handleFieldBlur("activity_description")}
                        aria-invalid={hasFieldError("activity_description")}
                        aria-describedby={fieldErrorId("activity_description")}
                        placeholder={t(
                          "businessDepartment.unitReport.sections.activities.fields.activityDescriptionPlaceholder",
                        )}
                      />
                    )}
                  </Field>
                  {renderFieldErrorChip("activity_description")}
                </div>

                {/* Shift (required) */}
                <div id="container-unitActivityShift" className="md:col-span-4">
                  <CreatableSelect
                    id="select-unitActivityShift"
                    name="unitActivityShift"
                    label={t(
                      "businessDepartment.unitReport.sections.activities.fields.shift",
                    )}
                    value={form.shift}
                    onChange={(next) => setFieldValue("shift", next)}
                    onBlur={() => handleFieldBlur("shift")}
                    options={shiftOptions}
                    placeholder={t(
                      "businessDepartment.unitReport.sections.activities.fields.shiftPlaceholder",
                    )}
                    invalid={hasFieldError("shift")}
                    ariaDescribedBy={fieldErrorId("shift")}
                    required
                  />
                  {renderFieldErrorChip("shift")}
                </div>

                {/* Contractor */}
                <div
                  id="container-unitActivityContractor"
                  className="md:col-span-4"
                >
                  <CreatableSelect
                    id="select-unitActivityContractor"
                    name="unitActivityContractor"
                    label={t(
                      "businessDepartment.unitReport.sections.activities.fields.contractor",
                    )}
                    value={form.contractor_ref}
                    onChange={(next) => setFieldValue("contractor_ref", next)}
                    onBlur={() => handleFieldBlur("contractor_ref")}
                    options={contractorOptions}
                    onCreateOption={handleCreateContractorOption}
                    placeholder={t(
                      "businessDepartment.unitReport.sections.activities.fields.contractorPlaceholder",
                    )}
                    searchPlaceholder={t(
                      "businessDepartment.unitReport.sections.activities.fields.contractorSearch",
                    )}
                    addLabel={t(
                      "businessDepartment.unitReport.sections.activities.fields.contractorAdd",
                    )}
                    invalid={hasFieldError("contractor_ref")}
                    ariaDescribedBy={fieldErrorId("contractor_ref")}
                  />
                  {renderFieldErrorChip("contractor_ref")}
                </div>

                {/* Crew Name */}
                <div
                  id="container-unitActivityCrewName"
                  className="md:col-span-4"
                >
                  <Field
                    name="unitActivityCrewName"
                    label={t(
                      "businessDepartment.unitReport.sections.activities.fields.crewName",
                    )}
                    htmlFor="input-unitActivityCrewName"
                  >
                    {() => (
                      <Input
                        id="input-unitActivityCrewName"
                        name="unitActivityCrewName"
                        dir="auto"
                        className={inputClass}
                        value={form.crew_name}
                        onChange={(e) =>
                          setFieldValue("crew_name", e.target.value)
                        }
                        onBlur={() => handleFieldBlur("crew_name")}
                        aria-invalid={hasFieldError("crew_name")}
                        aria-describedby={fieldErrorId("crew_name")}
                        placeholder={t(
                          "businessDepartment.unitReport.sections.activities.fields.crewNamePlaceholder",
                        )}
                      />
                    )}
                  </Field>
                  {renderFieldErrorChip("crew_name")}
                </div>
              </div>
            </fieldset>

            {/* Group 2: Manpower & Executed Quantities */}
            <fieldset className={fieldsetClass}>
              <legend className={legendClass}>
                <Users className="size-3.5 text-primary" aria-hidden="true" />
                {t(
                  "businessDepartment.unitReport.sections.activities.form.groups.manpowerAndProgress",
                  "نیروی انسانی و حجم اجرا",
                )}
              </legend>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Foreman + Worker + Derived Headcount — evenly aligned */}
                <div
                  id="container-unitActivityHeadcounts"
                  className="grid grid-cols-2 items-start gap-3 sm:grid-cols-3 lg:col-span-5"
                >
                  <div>
                    <Field
                      name="unitActivityForemanCount"
                      label={t(
                        "businessDepartment.unitReport.sections.activities.fields.foremanCount",
                      )}
                      htmlFor="input-unitActivityForemanCount"
                    >
                      {() => (
                        <Input
                          id="input-unitActivityForemanCount"
                          name="unitActivityForemanCount"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1}
                          className={numericInputClass}
                          value={form.foreman_count}
                          onChange={(e) =>
                            setFieldValue("foreman_count", e.target.value)
                          }
                          onBlur={() => handleFieldBlur("foreman_count")}
                          aria-invalid={hasFieldError("foreman_count")}
                          aria-describedby={fieldErrorId("foreman_count")}
                        />
                      )}
                    </Field>
                    {renderFieldErrorChip("foreman_count")}
                  </div>

                  <div>
                    <Field
                      name="unitActivityWorkerCount"
                      label={t(
                        "businessDepartment.unitReport.sections.activities.fields.workerCount",
                      )}
                      htmlFor="input-unitActivityWorkerCount"
                    >
                      {() => (
                        <Input
                          id="input-unitActivityWorkerCount"
                          name="unitActivityWorkerCount"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1}
                          className={numericInputClass}
                          value={form.worker_count}
                          onChange={(e) =>
                            setFieldValue("worker_count", e.target.value)
                          }
                          onBlur={() => handleFieldBlur("worker_count")}
                          aria-invalid={hasFieldError("worker_count")}
                          aria-describedby={fieldErrorId("worker_count")}
                        />
                      )}
                    </Field>
                    {renderFieldErrorChip("worker_count")}
                  </div>

                  <div className="col-span-2 grid gap-1.5 sm:col-span-1">
                    <span className="text-sm font-medium leading-snug text-foreground/90">
                      {t(
                        "businessDepartment.unitReport.sections.activities.fields.headcount",
                      )}
                    </span>
                    <div
                      id="text-unitActivityHeadcount"
                      data-testid="unit-activity-headcount"
                      className="flex h-9 items-center justify-center rounded-md border border-brand-200 bg-brand-50/90 px-3 font-mono text-sm font-semibold text-brand-800 dark:border-brand-700/60 dark:bg-brand-900/40 dark:text-brand-200"
                    >
                      {computedHeadcount}
                    </div>
                  </div>
                </div>

                {/* Quantities, Unit, Progress %, Shift Hours */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4 lg:col-span-7">
                  {/* Completed Quantity */}
                  <div id="container-unitActivityQuantity">
                    <Field
                      name="unitActivityQuantity"
                      label={t(
                        "businessDepartment.unitReport.sections.activities.fields.quantity",
                      )}
                      htmlFor="input-unitActivityQuantity"
                    >
                      {() => (
                        <Input
                          id="input-unitActivityQuantity"
                          name="unitActivityQuantity"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          className={numericInputClass}
                          value={form.quantity}
                          onChange={(e) =>
                            setFieldValue("quantity", e.target.value)
                          }
                          onBlur={() => handleFieldBlur("quantity")}
                          aria-invalid={hasFieldError("quantity")}
                          aria-describedby={fieldErrorId("quantity")}
                          placeholder="0"
                        />
                      )}
                    </Field>
                    {renderFieldErrorChip("quantity")}
                  </div>

                  {/* Unit */}
                  <div id="container-unitActivityUnit">
                    <CreatableSelect
                      id="select-unitActivityUnit"
                      name="unitActivityUnit"
                      label={t(
                        "businessDepartment.unitReport.sections.activities.fields.unit",
                      )}
                      value={form.unit}
                      onChange={(next) => setFieldValue("unit", next)}
                      onBlur={() => handleFieldBlur("unit")}
                      options={CONSTRUCTION_UNIT_OPTIONS}
                      placeholder={t(
                        "businessDepartment.activityLog.fields.unitPlaceholder",
                      )}
                      addPlaceholder={t(
                        "businessDepartment.activityLog.fields.unitCustomPlaceholder",
                      )}
                      addLabel={t("businessDepartment.activityLog.fields.unitAdd")}
                      invalid={hasFieldError("unit")}
                      ariaDescribedBy={fieldErrorId("unit")}
                    />
                    {renderFieldErrorChip("unit")}
                  </div>

                  {/* Execution Percentage */}
                  <div id="container-unitActivityExecutionPercentage">
                    <Field
                      name="unitActivityExecutionPercentage"
                      label={t(
                        "businessDepartment.unitReport.sections.activities.fields.executionPercentage",
                        "درصد پیشرفت (%)",
                      )}
                      htmlFor="input-unitActivityExecutionPercentage"
                    >
                      {() => (
                        <Input
                          id="input-unitActivityExecutionPercentage"
                          name="unitActivityExecutionPercentage"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={100}
                          step="0.01"
                          className={numericInputClass}
                          value={form.execution_percentage}
                          onChange={(e) =>
                            setFieldValue("execution_percentage", e.target.value)
                          }
                          onBlur={() => handleFieldBlur("execution_percentage")}
                          aria-invalid={hasFieldError("execution_percentage")}
                          aria-describedby={fieldErrorId("execution_percentage")}
                          placeholder="0.00"
                        />
                      )}
                    </Field>
                    {renderFieldErrorChip("execution_percentage")}
                  </div>

                  {/* Shift Hours */}
                  <div id="container-unitActivityShiftHours">
                    <Field
                      name="unitActivityShiftHours"
                      label={t(
                        "businessDepartment.unitReport.sections.activities.fields.shiftHours",
                        "ساعت شیفت",
                      )}
                      htmlFor="input-unitActivityShiftHours"
                    >
                      {() => (
                        <Input
                          id="input-unitActivityShiftHours"
                          name="unitActivityShiftHours"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={24}
                          step="0.25"
                          className={numericInputClass}
                          value={form.shift_hours}
                          onChange={(e) =>
                            setFieldValue("shift_hours", e.target.value)
                          }
                          onBlur={() => handleFieldBlur("shift_hours")}
                          aria-invalid={hasFieldError("shift_hours")}
                          aria-describedby={fieldErrorId("shift_hours")}
                          placeholder="8.00"
                        />
                      )}
                    </Field>
                    {renderFieldErrorChip("shift_hours")}
                  </div>
                </div>
              </div>

              {unit === "electrical" ? (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-border/50 pt-2.5">
                  <span className="text-xs text-muted-foreground">
                    {t(
                      "businessDepartment.unitReport.sections.activities.electricalUnits",
                      "واحدهای برق:",
                    )}
                  </span>
                  {ELECTRICAL_MEASUREMENT_UNITS.map((u) => (
                    <Button
                      key={u}
                      type="button"
                      size="xs"
                      variant={form.unit === u ? "default" : "outline"}
                      onClick={() => setFieldValue("unit", u)}
                      className="h-auto px-2.5 py-0.5 text-xs font-medium"
                    >
                      {u}
                    </Button>
                  ))}
                </div>
              ) : null}
            </fieldset>

            {/* Group 3: Location & Notes */}
            <fieldset className={fieldsetClass}>
              <legend className={legendClass}>
                <MapPin className="size-3.5 text-primary" aria-hidden="true" />
                {t(
                  "businessDepartment.unitReport.sections.activities.form.groups.locationAndNotes",
                  "موقعیت مکانی و توضیحات",
                )}
              </legend>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {/* Parcel */}
                <div id="container-unitActivityParcel">
                  <Field
                    name="unitActivityParcel"
                    label={t(
                      "businessDepartment.unitReport.sections.activities.fields.parcel",
                    )}
                    htmlFor="input-unitActivityParcel"
                  >
                    {() => (
                      <Input
                        id="input-unitActivityParcel"
                        name="unitActivityParcel"
                        dir="auto"
                        className={inputClass}
                        value={form.parcel}
                        onChange={(e) =>
                          setFieldValue("parcel", e.target.value)
                        }
                        aria-invalid={false}
                      />
                    )}
                  </Field>
                </div>

                {/* Block */}
                <div id="container-unitActivityBlock">
                  <Field
                    name="unitActivityBlock"
                    label={t(
                      "businessDepartment.unitReport.sections.activities.fields.block",
                    )}
                    htmlFor="input-unitActivityBlock"
                  >
                    {() => (
                      <Input
                        id="input-unitActivityBlock"
                        name="unitActivityBlock"
                        dir="auto"
                        className={inputClass}
                        value={form.block}
                        onChange={(e) => setFieldValue("block", e.target.value)}
                        aria-invalid={false}
                      />
                    )}
                  </Field>
                </div>

                {/* Floor */}
                <div id="container-unitActivityFloor">
                  <Field
                    name="unitActivityFloor"
                    label={t(
                      "businessDepartment.unitReport.sections.activities.fields.floor",
                    )}
                    htmlFor="input-unitActivityFloor"
                  >
                    {() => (
                      <Input
                        id="input-unitActivityFloor"
                        name="unitActivityFloor"
                        dir="auto"
                        className={inputClass}
                        value={form.floor}
                        onChange={(e) => setFieldValue("floor", e.target.value)}
                        aria-invalid={false}
                      />
                    )}
                  </Field>
                </div>

                {/* Location / Zone */}
                <div id="container-unitActivityZone">
                  <Field
                    name="unitActivityZone"
                    label={t(
                      "businessDepartment.unitReport.sections.activities.fields.location",
                    )}
                    htmlFor="input-unitActivityZone"
                  >
                    {() => (
                      <Input
                        id="input-unitActivityZone"
                        name="unitActivityZone"
                        dir="auto"
                        className={inputClass}
                        value={form.zone}
                        onChange={(e) => setFieldValue("zone", e.target.value)}
                        aria-invalid={false}
                      />
                    )}
                  </Field>
                </div>

                {/* Notes (full width, compact height) */}
                <div
                  id="container-unitActivityNotes"
                  className="sm:col-span-2 lg:col-span-4"
                >
                  <TextArea
                    id="input-unitActivityNotes"
                    name="unitActivityNotes"
                    dir="auto"
                    rows={2}
                    className={`min-h-16 ${inputClass}`}
                    label={t(
                      "businessDepartment.unitReport.sections.activities.fields.notes",
                    )}
                    value={form.notes}
                    onChange={(e) => setFieldValue("notes", e.target.value)}
                  />
                </div>
              </div>
            </fieldset>

            {/* Group 4: Hydrostatic Test Panel (QC) */}
            <fieldset
              className={`min-w-0 rounded-xl border p-4 transition-colors ${
                form.is_hydrostatic_tested
                  ? "border-brand-300 bg-brand-50/60 dark:border-brand-700/60 dark:bg-brand-950/35"
                  : "border-border/80 bg-neutral-100/75 dark:bg-muted/25"
              }`}
            >
              <legend className={legendClass}>
                <Gauge className="size-3.5 text-primary" aria-hidden="true" />
                {t(
                  "businessDepartment.unitReport.sections.activities.form.groups.qcHydrostatic",
                  "کنترل کیفیت و آزمون فشار",
                )}
              </legend>

              <div className="space-y-3.5">
                <div className="flex items-start gap-2.5">
                  <Checkbox
                    id="checkbox-unitActivityHydrostatic"
                    name="unitActivityHydrostatic"
                    className="mt-0.5 border-neutral-400 bg-card data-[state=checked]:border-primary dark:border-neutral-600"
                    checked={form.is_hydrostatic_tested}
                    onChange={(event) =>
                      setFieldValue(
                        "is_hydrostatic_tested",
                        event.target.checked,
                      )
                    }
                  />
                  <div className="space-y-0.5">
                    <label
                      htmlFor="checkbox-unitActivityHydrostatic"
                      className="block cursor-pointer select-none text-sm font-medium text-foreground"
                    >
                      {t(
                        "businessDepartment.unitReport.sections.activities.fields.isHydrostaticTested",
                        "آزمون هیدرواستاتیک / تست فشار خطوط لوله (QC)",
                      )}
                    </label>
                    <p className="text-xs text-muted-foreground">
                      {t(
                        "businessDepartment.unitReport.sections.activities.form.hydrostaticHint",
                        "در صورت انجام تست فشار خطوط لوله، مشخصات آزمون را ثبت کنید.",
                      )}
                    </p>
                  </div>
                </div>

                {form.is_hydrostatic_tested ? (
                  <div className="grid grid-cols-1 gap-4 border-t border-border/60 pt-3.5 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <Field
                        name="unitActivityTestPressure"
                        label={t(
                          "businessDepartment.unitReport.sections.activities.fields.testPressureBar",
                          "فشار آزمون (bar)",
                        )}
                        htmlFor="input-unitActivityTestPressure"
                        required
                      >
                        {() => (
                          <Input
                            id="input-unitActivityTestPressure"
                            name="unitActivityTestPressure"
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min={0}
                            required
                            className={numericInputClass}
                            value={form.test_pressure_bar}
                            onChange={(e) =>
                              setFieldValue("test_pressure_bar", e.target.value)
                            }
                            onBlur={() => handleFieldBlur("test_pressure_bar")}
                            aria-invalid={hasFieldError("test_pressure_bar")}
                            aria-describedby={fieldErrorId("test_pressure_bar")}
                            placeholder="10.5"
                          />
                        )}
                      </Field>
                      {renderFieldErrorChip("test_pressure_bar")}
                    </div>

                    <div>
                      <Field
                        name="unitActivityTestDuration"
                        label={t(
                          "businessDepartment.unitReport.sections.activities.fields.testDurationMinutes",
                          "مدت آزمون (دقیقه)",
                        )}
                        htmlFor="input-unitActivityTestDuration"
                      >
                        {() => (
                          <Input
                            id="input-unitActivityTestDuration"
                            name="unitActivityTestDuration"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            step={1}
                            className={numericInputClass}
                            value={form.test_duration_minutes}
                            onChange={(e) =>
                              setFieldValue(
                                "test_duration_minutes",
                                e.target.value,
                              )
                            }
                            onBlur={() =>
                              handleFieldBlur("test_duration_minutes")
                            }
                            aria-invalid={hasFieldError("test_duration_minutes")}
                            aria-describedby={fieldErrorId(
                              "test_duration_minutes",
                            )}
                            placeholder="120"
                          />
                        )}
                      </Field>
                      {renderFieldErrorChip("test_duration_minutes")}
                    </div>

                    <div>
                      <Field
                        name="unitActivityTestOutcome"
                        label={t(
                          "businessDepartment.unitReport.sections.activities.fields.testOutcome",
                          "نتیجه آزمون",
                        )}
                        htmlFor="select-unitActivityTestOutcome"
                        required
                      >
                        {() => (
                          <select
                            id="select-unitActivityTestOutcome"
                            name="unitActivityTestOutcome"
                            required
                            value={form.test_outcome}
                            onChange={(e) =>
                              setFieldValue("test_outcome", e.target.value)
                            }
                            onBlur={() => handleFieldBlur("test_outcome")}
                            aria-invalid={hasFieldError("test_outcome")}
                            aria-describedby={fieldErrorId("test_outcome")}
                            className={`flex h-9 w-full rounded-md border px-3 py-1 text-sm shadow-xs transition-[color,box-shadow,border-color] outline-none focus-visible:ring-[3px] ${inputClass}`}
                          >
                            <option value="PASSED">
                              {t(
                                "businessDepartment.unitReport.sections.activities.outcomes.pass",
                                "قبول (Pass)",
                              )}
                            </option>
                            <option value="FAILED">
                              {t(
                                "businessDepartment.unitReport.sections.activities.outcomes.fail",
                                "مردود (Fail)",
                              )}
                            </option>
                          </select>
                        )}
                      </Field>
                      {renderFieldErrorChip("test_outcome")}
                    </div>

                    <div>
                      <Field
                        name="unitActivityTestedSegment"
                        label={t(
                          "businessDepartment.unitReport.sections.activities.fields.testedSegment",
                          "قطعه / رایزر تحت آزمون",
                        )}
                        htmlFor="input-unitActivityTestedSegment"
                      >
                        {() => (
                          <Input
                            id="input-unitActivityTestedSegment"
                            name="unitActivityTestedSegment"
                            dir="auto"
                            className={inputClass}
                            value={form.tested_segment}
                            onChange={(e) =>
                              setFieldValue("tested_segment", e.target.value)
                            }
                            onBlur={() => handleFieldBlur("tested_segment")}
                            aria-invalid={hasFieldError("tested_segment")}
                            aria-describedby={fieldErrorId("tested_segment")}
                            placeholder={t(
                              "businessDepartment.unitReport.sections.activities.fields.testedSegmentPlaceholder",
                              "مثال: رایزر اصلی آب سرد",
                            )}
                          />
                        )}
                      </Field>
                      {renderFieldErrorChip("tested_segment")}
                    </div>
                  </div>
                ) : null}
              </div>
            </fieldset>
          </div>

          {/* Form Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-neutral-100/80 px-4 py-3 sm:px-5 dark:bg-muted/35">
            {editingRowId ? (
              <Button
                id="button-cancelEditUnitActivityRow"
                type="button"
                size="sm"
                variant="outline"
                onClick={resetForm}
              >
                <X className="size-4" aria-hidden />
                {t("common.cancel")}
              </Button>
            ) : (
              <Button
                id="button-resetUnitActivityRow"
                type="button"
                size="sm"
                variant="ghost"
                onClick={resetForm}
                disabled={isSaving}
              >
                <RotateCcw className="size-3.5" aria-hidden />
                {t(
                  "businessDepartment.unitReport.sections.activities.form.clearForm",
                  "پاک کردن فرم",
                )}
              </Button>
            )}
            <Button
              id="button-saveUnitActivityRow"
              data-testid="save-unit-activity-row-btn"
              data-tour="unit-activities-submit"
              type="submit"
              size="sm"
              disabled={isSaving}
            >
              <Plus className="size-4" aria-hidden />
              {isSaving
                ? t("common.loading")
                : editingRowId
                  ? t(
                      "businessDepartment.unitReport.sections.activities.updateRow",
                    )
                  : t(
                      "businessDepartment.unitReport.sections.activities.addRow",
                    )}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div data-tour="unit-activities-form" className="hidden" aria-hidden="true" />
          <div data-tour="unit-activities-submit" className="hidden" aria-hidden="true" />
        </>
      )}

      {/* Activity rows table */}
      <div className="unit-activities-table-shell">
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="text-unitSectionActivitiesTitle"
          className="unit-activities-table-region rounded-xl border border-neutral-300/80 bg-card shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 dark:border-border"
        >
          <table
            id="table-unitReportActivities"
            data-testid="unit-activities-table"
            style={
              {
                "--col-label-1": `"#"`,
                "--col-label-2": `"${t("businessDepartment.unitReport.sections.activities.columns.wbsActivity")}"`,
                "--col-label-3": `"${t("businessDepartment.unitReport.sections.activities.columns.description")}"`,
                "--col-label-4": `"${t("businessDepartment.unitReport.sections.activities.columns.shift")}"`,
                "--col-label-5": `"${t("businessDepartment.unitReport.sections.activities.columns.contractor")}"`,
                "--col-label-6": `"${t("businessDepartment.unitReport.sections.activities.columns.crewName")}"`,
                "--col-label-7": `"${t("businessDepartment.unitReport.sections.activities.columns.headcount")}"`,
                "--col-label-8": `"${t("businessDepartment.unitReport.sections.activities.columns.parcel")}"`,
                "--col-label-9": `"${t("businessDepartment.unitReport.sections.activities.columns.blockFloorZone")}"`,
                "--col-label-10": `"${t("businessDepartment.unitReport.sections.activities.columns.quantity")}"`,
                "--col-label-11": `"${t("businessDepartment.unitReport.sections.activities.columns.unit")}"`,
                "--col-label-12": `"${t("businessDepartment.unitReport.sections.activities.columns.executionPercentage", "% پیشرفت")}"`,
                "--col-label-13": `"${t("businessDepartment.unitReport.sections.activities.columns.hydrostaticTest", "تست QC / هیدرواستاتیک")}"`,
                "--col-label-14": `"${t("businessDepartment.unitReport.sections.activities.columns.notes")}"`,
                "--col-label-15": `"${t("common.status", "وضعیت")}"`,
                "--col-label-16": `"${t("common.actions")}"`,
              } as React.CSSProperties
            }
            className="w-full min-w-[1320px] text-start text-xs sm:text-sm"
          >
            <caption className="sr-only">
              {t("businessDepartment.unitReport.sections.activities.title")}
            </caption>
            <thead>
              <tr className="bg-neutral-100 text-xs font-semibold text-neutral-700 dark:bg-muted dark:text-muted-foreground">
                <th
                  scope="col"
                  className="w-12 border-b border-e border-border bg-neutral-100 px-3 py-3 text-center font-semibold whitespace-nowrap dark:bg-muted"
                >
                  #
                </th>
                <th
                  scope="col"
                  className="border-b border-border px-3.5 py-3 text-start font-semibold whitespace-nowrap"
                >
                  {t(
                    "businessDepartment.unitReport.sections.activities.columns.wbsActivity",
                  )}
                </th>
                <th
                  scope="col"
                  className="border-b border-border px-3.5 py-3 text-start font-semibold whitespace-nowrap"
                >
                  {t(
                    "businessDepartment.unitReport.sections.activities.columns.description",
                  )}
                </th>
                <th
                  scope="col"
                  className="border-b border-border px-3.5 py-3 text-start font-semibold whitespace-nowrap"
                >
                  {t(
                    "businessDepartment.unitReport.sections.activities.columns.shift",
                  )}
                </th>
                <th
                  scope="col"
                  data-testid="col-header-contractor"
                  className="border-b border-border px-3.5 py-3 text-start font-semibold whitespace-nowrap"
                >
                  {t(
                    "businessDepartment.unitReport.sections.activities.columns.contractor",
                  )}
                </th>
                <th
                  scope="col"
                  data-testid="col-header-crew"
                  className="border-b border-border px-3.5 py-3 text-start font-semibold whitespace-nowrap"
                >
                  {t(
                    "businessDepartment.unitReport.sections.activities.columns.crewName",
                  )}
                </th>
                <th
                  scope="col"
                  className="border-b border-border px-3.5 py-3 text-start font-semibold whitespace-nowrap"
                >
                  {t(
                    "businessDepartment.unitReport.sections.activities.columns.headcount",
                  )}
                </th>
                <th
                  scope="col"
                  className="border-b border-border px-3.5 py-3 text-start font-semibold whitespace-nowrap"
                >
                  {t(
                    "businessDepartment.unitReport.sections.activities.columns.parcel",
                  )}
                </th>
                <th
                  scope="col"
                  className="border-b border-border px-3.5 py-3 text-start font-semibold whitespace-nowrap"
                >
                  {t(
                    "businessDepartment.unitReport.sections.activities.columns.blockFloorZone",
                  )}
                </th>
                <th
                  scope="col"
                  className="border-b border-border px-3.5 py-3 text-start font-semibold whitespace-nowrap"
                >
                  {t(
                    "businessDepartment.unitReport.sections.activities.columns.quantity",
                  )}
                </th>
                <th
                  scope="col"
                  className="border-b border-border px-3.5 py-3 text-start font-semibold whitespace-nowrap"
                >
                  {t(
                    "businessDepartment.unitReport.sections.activities.columns.unit",
                  )}
                </th>
                <th
                  scope="col"
                  className="border-b border-border px-3.5 py-3 text-start font-semibold whitespace-nowrap"
                >
                  {t(
                    "businessDepartment.unitReport.sections.activities.columns.executionPercentage",
                    "% پیشرفت",
                  )}
                </th>
                <th
                  scope="col"
                  className="border-b border-border px-3.5 py-3 text-start font-semibold whitespace-nowrap"
                >
                  {t(
                    "businessDepartment.unitReport.sections.activities.columns.hydrostaticTest",
                    "تست QC / هیدرواستاتیک",
                  )}
                </th>
                <th
                  scope="col"
                  className="border-b border-border px-3.5 py-3 text-start font-semibold whitespace-nowrap"
                >
                  {t(
                    "businessDepartment.unitReport.sections.activities.columns.notes",
                  )}
                </th>
                <th
                  scope="col"
                  className="border-b border-border px-3.5 py-3 text-start font-semibold whitespace-nowrap"
                >
                  {t("common.status", "وضعیت")}
                </th>
                {canEdit ? (
                  <th
                    scope="col"
                    data-sticky-end="true"
                    className="border-b border-s border-border bg-neutral-100 px-3.5 py-3 text-end font-semibold whitespace-nowrap dark:bg-muted"
                  >
                    {t("common.actions")}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {activitiesSectionQuery.isLoading ? (
                <tr data-state="loading">
                  <td
                    colSpan={canEdit ? 16 : 15}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    {t("common.loading")}
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr data-state="empty">
                  <td
                    id="text-unitActivitiesEmpty"
                    colSpan={canEdit ? 16 : 15}
                    className="px-4 py-10 text-center"
                  >
                    <div className="mx-auto flex max-w-sm flex-col items-center gap-2 text-muted-foreground">
                      <span className="inline-flex size-10 items-center justify-center rounded-full border border-border bg-neutral-100 text-muted-foreground dark:bg-muted">
                        <ClipboardList className="size-5" aria-hidden="true" />
                      </span>
                      <p className="text-sm font-medium text-foreground/80">
                        {t(
                          "businessDepartment.unitReport.sections.activities.empty",
                        )}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const wbsAct = activityById.get(row.activity_ref);
                  const wbsCode = row.activity_code || wbsAct?.activity_code || null;
                  const wbsName = row.activity_name || wbsAct?.activity_name || null;
                  const wbsLabel =
                    wbsCode && wbsName
                      ? `${wbsCode} — ${wbsName}`
                      : wbsName || row.activity_ref || "—";
                  const contractorLabel =
                    row.contractor_name ||
                    contractorLabelById.get(row.contractor_ref) ||
                    row.contractor_ref ||
                    "—";
                  const locationJoined = [row.block, row.floor, row.zone]
                    .filter(Boolean)
                    .join(" / ");
                  const isEditingThisRow = editingRowId === row.id;
                  const pctNum =
                    row.execution_percentage != null
                      ? Math.min(
                          100,
                          Math.max(0, Number(row.execution_percentage)),
                        )
                      : null;

                  return (
                    <tr
                      key={row.id}
                      id={`row-unitActivity-${row.id}`}
                      data-testid="unit-activity-row"
                      className={`group transition-colors ${
                        isEditingThisRow
                          ? "bg-brand-50/80 dark:bg-brand-950/35"
                          : "bg-card even:bg-neutral-50/75 hover:bg-brand-50/45 dark:even:bg-muted/20 dark:hover:bg-muted/40"
                      }`}
                    >
                      <th
                        scope="row"
                        className={`border-b border-e border-border/70 px-3 py-3 text-center font-mono text-xs font-semibold tabular-nums text-muted-foreground ${
                          isEditingThisRow
                            ? "bg-brand-50 dark:bg-brand-950/60"
                            : "bg-card group-even:bg-neutral-50 group-hover:bg-brand-50/60 dark:group-even:bg-muted/30"
                        }`}
                      >
                        <span className="inline-flex min-w-6 items-center justify-center rounded-md border border-border/80 bg-neutral-100/80 px-1.5 py-0.5 text-xs font-semibold text-foreground/80 dark:bg-muted">
                          {row.row_number}
                        </span>
                      </th>
                      <td className="border-b border-border/70 px-3.5 py-3 font-medium text-foreground">
                        {wbsCode && wbsName ? (
                          <div
                            className="flex max-w-[260px] items-center gap-1.5"
                            title={wbsLabel}
                          >
                            <span
                              dir="ltr"
                              className="shrink-0 rounded border border-border bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground/80 dark:bg-muted"
                            >
                              {wbsCode}
                            </span>
                            <span className="truncate" dir="auto">
                              {wbsName}
                            </span>
                          </div>
                        ) : (
                          <span
                            className="block max-w-[240px] truncate"
                            dir="auto"
                            title={wbsLabel}
                          >
                            {wbsLabel}
                          </span>
                        )}
                      </td>
                      <td
                        className="border-b border-border/70 px-3.5 py-3 text-foreground/90"
                        dir="auto"
                      >
                        <span
                          className="block max-w-[240px] truncate"
                          title={row.activity_description || undefined}
                        >
                          {row.activity_description || "—"}
                        </span>
                      </td>
                      <td className="border-b border-border/70 px-3.5 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center rounded-md border border-border bg-neutral-100/80 px-2 py-0.5 text-xs font-medium text-foreground/85 dark:bg-muted">
                          {formatShiftLabel(row.shift)}
                        </span>
                      </td>
                      <td
                        data-testid="cell-activity-contractor"
                        className="border-b border-border/70 px-3.5 py-3 text-foreground/90"
                        dir="auto"
                      >
                        <span
                          className="block max-w-[180px] truncate"
                          title={contractorLabel}
                        >
                          {contractorLabel}
                        </span>
                      </td>
                      <td
                        data-testid="cell-activity-crew"
                        className="border-b border-border/70 px-3.5 py-3 text-foreground/85"
                        dir="auto"
                      >
                        <span
                          className="block max-w-[160px] truncate"
                          title={row.crew_name || undefined}
                        >
                          {row.crew_name || "—"}
                        </span>
                      </td>
                      <td className="border-b border-border/70 px-3.5 py-3 whitespace-nowrap">
                        {row.headcount != null ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="inline-flex items-center rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-brand-800 dark:border-brand-700/60 dark:bg-brand-900/40 dark:text-brand-200">
                              {row.headcount}
                            </span>
                            {row.foreman_count != null ||
                            row.worker_count != null ? (
                              <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                                ({row.foreman_count ?? 0}/{row.worker_count ?? 0})
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td
                        className="border-b border-border/70 px-3.5 py-3 text-foreground/85 whitespace-nowrap"
                        dir="auto"
                      >
                        {row.parcel || "—"}
                      </td>
                      <td
                        className="border-b border-border/70 px-3.5 py-3 text-foreground/85"
                        dir="auto"
                      >
                        <span
                          className="block max-w-[180px] truncate"
                          title={locationJoined || undefined}
                        >
                          {locationJoined || "—"}
                        </span>
                      </td>
                      <td className="border-b border-border/70 px-3.5 py-3 font-mono font-semibold tabular-nums text-foreground whitespace-nowrap">
                        <UnsetQuantityBadge
                          quantity={row.quantity}
                          quantityMeasured={undefined}
                        />
                      </td>
                      <td
                        className="border-b border-border/70 px-3.5 py-3 whitespace-nowrap"
                        dir="auto"
                      >
                        {row.unit ? (
                          <span className="inline-flex rounded border border-border/80 bg-neutral-100/70 px-1.5 py-0.5 font-mono text-xs text-foreground/85 dark:bg-muted">
                            {row.unit}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="border-b border-border/70 px-3.5 py-3 whitespace-nowrap">
                        {pctNum != null && Number.isFinite(pctNum) ? (
                          <div className="inline-flex items-center gap-2">
                            <div
                              className="h-1.5 w-14 overflow-hidden rounded-full bg-neutral-200 dark:bg-muted"
                              aria-hidden="true"
                            >
                              <div
                                className="h-full rounded-full bg-primary transition-all"
                                style={{ width: `${pctNum}%` }}
                              />
                            </div>
                            <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                              {row.execution_percentage}%
                            </span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="border-b border-border/70 px-3.5 py-3 whitespace-nowrap">
                        {row.is_hydrostatic_tested ? (
                          <span
                            data-testid={`badge-hydrostatic-${row.id}`}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${
                              row.test_outcome === "PASSED"
                                ? "border-success/35 bg-success/10 text-success"
                                : row.test_outcome === "FAILED"
                                  ? "border-danger-300 bg-danger-50 text-danger-700 dark:border-danger-500/40 dark:bg-danger-950/40 dark:text-danger-300"
                                  : "border-warning/35 bg-warning/10 text-warning"
                            }`}
                          >
                            <span className="font-mono tabular-nums">
                              {row.test_pressure_bar
                                ? `${row.test_pressure_bar} bar`
                                : "—"}
                            </span>
                            <span>({row.test_outcome || "PASSED"})</span>
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td
                        className="border-b border-border/70 px-3.5 py-3 text-muted-foreground"
                        dir="auto"
                      >
                        <span
                          className="block max-w-[200px] truncate"
                          title={row.notes || undefined}
                        >
                          {row.notes || "—"}
                        </span>
                      </td>
                      <td className="border-b border-border/70 px-3.5 py-3 whitespace-nowrap">
                        <RowSyncStatusBadge
                          status={
                            (row as { sync_status?: string; _offline?: boolean })
                              .sync_status ??
                            ((row as { _offline?: boolean })._offline
                              ? "pending"
                              : "synced")
                          }
                        />
                        {(row as { field_error?: { field: string; code: string } })
                          .field_error ? (
                          <p
                            role="alert"
                            data-testid="row-field-error"
                            className="mt-1 text-xs text-danger-700 dark:text-danger-300"
                          >
                            {t(
                              "offline.fieldError",
                              (
                                row as unknown as {
                                  field_error: { field: string; code: string };
                                }
                              ).field_error,
                            )}
                          </p>
                        ) : null}
                      </td>
                      {canEdit ? (
                        <td
                          data-sticky-end="true"
                          className={`border-b border-s border-border/70 px-3 py-2.5 text-end whitespace-nowrap ${
                            isEditingThisRow
                              ? "bg-brand-50 dark:bg-brand-950/60"
                              : "bg-card group-even:bg-neutral-50 group-hover:bg-brand-50/60 dark:group-even:bg-muted/30"
                          }`}
                        >
                          <div className="inline-flex items-center gap-1">
                            <Button
                              id={`button-editUnitActivity-${row.id}`}
                              type="button"
                              size="sm"
                              variant={isEditingThisRow ? "secondary" : "ghost"}
                              className="size-8 p-0"
                              onClick={() => startEditRow(row)}
                              aria-label={t("common.edit")}
                            >
                              <Pencil className="size-3.5" aria-hidden />
                            </Button>
                            <Button
                              id={`button-deleteUnitActivity-${row.id}`}
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="size-8 p-0 hover:bg-danger-50 hover:text-danger-700 dark:hover:bg-danger-950/40"
                              disabled={deleteMutation.isPending}
                              onClick={() => void handleDeleteRow(row.id)}
                              aria-label={t("common.delete")}
                            >
                              <Trash2
                                className="size-3.5 text-destructive"
                                aria-hidden
                              />
                            </Button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      {canEdit && rows.length > 0 ? (
        <form
          className="grid gap-3 rounded-lg border border-border/60 bg-muted/15 p-3 sm:grid-cols-3"
          onSubmit={(event) => { event.preventDefault(); uploadMutation.mutate(); }}
          data-testid="unit-activity-attachment-form"
        >
          <Field label={t("businessDepartment.unitReport.sections.attachments.activity", "فعالیت") }>
            <select
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={attachmentRowId}
              onChange={(event) => setAttachmentRowId(event.target.value)}
              required
            >
              <option value="">{t("businessDepartment.unitReport.sections.attachments.selectActivity", "انتخاب فعالیت")}</option>
              {rows.map((row) => <option key={row.id} value={row.id}>{row.activity_description}</option>)}
            </select>
          </Field>
          <Field label={t("businessDepartment.unitReport.sections.attachments.label")}>
            <Input
              type="file"
              accept="image/jpeg,image/png"
              onChange={(event) => setAttachmentFile(event.target.files?.[0] ?? null)}
              required
            />
          </Field>
          <div className="flex flex-col justify-end gap-1">
            <Button type="submit" disabled={uploadMutation.isPending}>
              {t("businessDepartment.unitReport.sections.attachments.upload", "بارگذاری تصویر")}
            </Button>
            <span className="text-xs text-muted-foreground">{t("businessDepartment.unitReport.sections.attachments.hint")}</span>
          </div>
          {attachmentMessage ? <p className="text-xs sm:col-span-3" role="status">{attachmentMessage}</p> : null}
        </form>
      ) : null}
    </div>
  );
}
