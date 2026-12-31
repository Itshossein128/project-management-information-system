import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ClipboardList,
  Compass,
  FileText,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { PATHS } from "@/app/routeVars";
import { useActiveProjectPermission } from "@/app/contexts/project-context";
import { jalaliToIso } from "@/app/lib/jalali-utils";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";

import {
  type ActivityLocationOverlayMeta,
  useActiveExecutionLocationsQuery,
  useCreateUnitReportActivity,
  useDeleteUnitReportActivity,
  useUnitReportActivitiesQuery,
  useUpdateUnitReportActivity,
} from "@/app/hooks/queries";
import { isExecutionLocationAccessDeniedError } from "@/app/lib/executionLocationCatalog";
import { ApiRequestError } from "@/app/lib/api-client";
import { useSubmitIdempotencyKey } from "@/app/hooks/useSubmitIdempotencyKey";
import { useMeasurementUnits } from "@/app/hooks/useMeasurementUnits";
import { useOnlineStatus } from "@/app/hooks/useOnlineStatus";
import { UnsetQuantityBadge } from "@/components/daily_reports/UnsetQuantityBadge";
import {
  asList,
  createStakeholder,
  fetchProjectContractors,
} from "@/app/lib/api/central-data";
import {
  createReportActivityOption,
  fetchReportActivityOptions,
  type ReportActivityOption,
  extractSectionErrors,
  isExecutionReportUnit,
  type CanonicalUnit,
  type SectionFieldError,
  type UnitReport,
  type UnitReportActivityPayload,
  type UnitReportActivityRow,
  uploadUnitReportAttachment,
} from "@/app/lib/api/unit-reports";
import { fetchWBSFlat, type WBSFlatNode } from "@/app/lib/api/wbs";
import { CONSTRUCTION_UNIT_OPTIONS } from "@/app/lib/construction-units";
import {
  measurementUnitLabel,
  measurementUnitToken,
  measurementUnitValue,
  selectableMeasurementUnits,
} from "@/app/lib/measurement-units";
import { MeasurementUnitsLink } from "@/components/form/MeasurementUnitsLink";
import { RowSyncStatusBadge } from "./row-sync-status-badge";
import {
  Button,
  CreatableSelect,
  ExecutionLocationSelect,
  Field as BaseField,
  type FieldProps,
  Input,
  Select,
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
  wbs_id: string;
  activity_ref: string;
  activity_description: string;
  shift: string;
  contractor_ref: string;
  foreman_count: string;
  worker_count: string;
  execution_location_ref: string;
  location_detail: string;
  parcel: string;
  block: string;
  floor: string;
  zone: string;
  quantity: string;
  unit: string;
  notes: string;
}

const EMPTY_ACTIVITY_FORM: ActivityFormState = {
  wbs_id: "",
  activity_ref: "",
  activity_description: "",
  shift: "shift_1",
  contractor_ref: "",
  foreman_count: "0",
  worker_count: "1",
  execution_location_ref: "",
  location_detail: "",
  parcel: "",
  block: "",
  floor: "",
  zone: "",
  quantity: "",
  unit: "m3",
  notes: "",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VALID_SHIFTS = new Set(["shift_1", "shift_2", "shift_3"]);

const FIELD_CONTROL_IDS: Record<string, string> = {
  wbs_id: "select-unitActivityWbs",
  activity_ref: "select-unitActivityRef",
  shift: "select-unitActivityShift",
  contractor_ref: "select-unitActivityContractor",
  foreman_count: "input-unitActivityForemanCount",
  worker_count: "input-unitActivityWorkerCount",
  execution_location_ref: "select-unitActivityExecutionLocation",
  location_detail: "input-unitActivityLocationDetail",
  parcel: "input-unitActivityParcel",
  block: "input-unitActivityBlock",
  floor: "input-unitActivityFloor",
  zone: "input-unitActivityZone",
  quantity: "input-unitActivityQuantity",
  unit: "select-unitActivityUnit",
  notes: "input-unitActivityNotes",
};

const FIELD_LABEL_KEYS: Record<string, string> = {
  wbs_id: "businessDepartment.unitReport.sections.activities.fields.activityRef",
  activity_ref:
    "businessDepartment.unitReport.sections.activities.fields.activityDescription",
  shift: "businessDepartment.unitReport.sections.activities.fields.shift",
  contractor_ref: "businessDepartment.unitReport.sections.activities.fields.contractor",
  foreman_count: "businessDepartment.unitReport.sections.activities.fields.foremanCount",
  worker_count: "businessDepartment.unitReport.sections.activities.fields.workerCount",
  execution_location_ref: "executionLocations.picker.label",
  quantity: "businessDepartment.unitReport.sections.activities.fields.quantity",
  unit: "businessDepartment.unitReport.sections.activities.fields.unit",
};

const FIELD_ORDER = [
  "wbs_id",
  "activity_ref",
  "shift",
  "contractor_ref",
  "foreman_count",
  "worker_count",
  "quantity",
  "unit",
] as const;

/** True when candidate WBS code is the root or a descendant (e.g. 1.2 → 1.2.1). */
function wbsCodeInSubtree(candidateCode: string, rootCode: string): boolean {
  return candidateCode === rootCode || candidateCode.startsWith(`${rootCode}.`);
}

function collectSubtreeWbsIds(
  nodes: WBSFlatNode[],
  selectedWbsId: string,
): Set<string> {
  if (!selectedWbsId) return new Set();
  const root = nodes.find((n) => n.wbs_id === selectedWbsId);
  if (!root) return new Set([selectedWbsId]);
  const ids = new Set<string>();
  for (const node of nodes) {
    if (wbsCodeInSubtree(node.wbs_code, root.wbs_code)) {
      ids.add(node.wbs_id);
    }
  }
  return ids;
}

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
    case "wbs_id": {
      if (!UUID_REGEX.test(state.wbs_id.trim())) {
        return {
          field: "wbs_id",
          code: "wbs_required",
          message: "انتخاب گره WBS الزامی است.",
        };
      }
      return null;
    }
    case "activity_ref": {
      if (!UUID_REGEX.test(state.activity_ref.trim())) {
        return {
          field: "activity_ref",
          code: "activity_ref_required",
          message: "انتخاب فعالیت اجرا شده الزامی است.",
        };
      }
      return null;
    }
    case "contractor_ref": {
      if (state.contractor_ref.trim() && !UUID_REGEX.test(state.contractor_ref.trim())) {
        return {
          field: "contractor_ref",
          code: "contractor_selection_invalid",
          message: "پیمانکار معتبر را از فهرست انتخاب کنید.",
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
  const { pathname, search } = useLocation();
  const { has } = useActiveProjectPermission(businessId);
  const canConfigureMeasurement = has("edit_activities") || has("approve_measurement");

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
  const isExecutionUnit = isExecutionReportUnit(unit);
  const isOnline = useOnlineStatus();
  const measurementUnitsQuery = useMeasurementUnits(isExecutionUnit && canEdit);
  const measurementUnits = measurementUnitsQuery.data;
  const activeMeasurementUnits = selectableMeasurementUnits(measurementUnits ?? []);
  const defaultActivityUnit = isExecutionUnit && measurementUnits &&
      !activeMeasurementUnits.some((option) => measurementUnitToken(measurementUnitValue(option)) === "m3")
    ? ""
    : EMPTY_ACTIVITY_FORM.unit;
  const executionLocationsQuery = useActiveExecutionLocationsQuery(businessId, {
    enabled: isExecutionUnit,
  });
  const executionLocationsLoadError = executionLocationsQuery.isError
    ? isExecutionLocationAccessDeniedError(executionLocationsQuery.error)
      ? t(
          "executionLocations.picker.accessDenied",
          "دسترسی شما به موقعیت‌های اجرای فعالیت این پروژه تایید نشد.",
        )
      : t(
          "executionLocations.picker.loadFailed",
          "بارگذاری موقعیت‌های اجرای فعالیت ممکن نشد.",
        )
    : null;
  const activeExecutionLocations = executionLocationsQuery.isError
    ? []
    : (executionLocationsQuery.data?.results ?? []);
  const executionLocationsFromCache =
    !executionLocationsQuery.isError &&
    Boolean(executionLocationsQuery.data?.fromCache);
  const executionLocationsCacheUnavailable =
    !executionLocationsQuery.isError &&
    Boolean(executionLocationsQuery.data?.cacheUnavailable);
  const canManageExecutionLocations =
    !executionLocationsQuery.isError &&
    Boolean(executionLocationsQuery.data?.can_manage);
  const activeExecutionLocationById = useMemo(() => {
    const map = new Map<string, (typeof activeExecutionLocations)[number]>();
    for (const loc of activeExecutionLocations) {
      map.set(loc.id, loc);
    }
    return map;
  }, [activeExecutionLocations]);

  // Merge active locations with any historical/deactivated linked locations present in rows
  const locationFilterOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [];
    const seen = new Set<string>();
    for (const loc of activeExecutionLocations) {
      seen.add(loc.id);
      opts.push({
        value: loc.id,
        label: `${loc.full_path} (${loc.code})`,
      });
    }
    for (const row of rows) {
      const refId = row.execution_location_ref ? String(row.execution_location_ref) : "";
      if (!refId || seen.has(refId)) continue;
      seen.add(refId);
      const pathLabel =
        row.execution_location_path ||
        row.execution_location_name ||
        [row.parcel, row.block, row.floor, row.zone].filter(Boolean).join(" / ") ||
        refId;
      const codeSuffix = row.execution_location_code
        ? ` (${row.execution_location_code})`
        : "";
      const inactiveTag =
        row.execution_location_is_active === false
          ? ` — ${t("executionLocations.badges.inactive", "غیرفعال")}`
          : "";
      opts.push({
        value: refId,
        label: `${pathLabel}${codeSuffix}${inactiveTag}`,
      });
    }
    return opts;
  }, [activeExecutionLocations, rows, t]);

  const [locationFilterId, setLocationFilterId] = useState<string>("");

  // Keep active location filter coherent if a selected location retires and no rows use it
  useEffect(() => {
    if (!locationFilterId) return;
    const stillValid = locationFilterOptions.some(
      (opt) => opt.value === locationFilterId,
    );
    if (!stillValid) {
      setLocationFilterId("");
    }
  }, [locationFilterId, locationFilterOptions]);

  const displayedRows = useMemo(() => {
    if (!isExecutionUnit || !locationFilterId) return rows;
    return rows.filter(
      (r) => String(r.execution_location_ref ?? "") === locationFilterId,
    );
  }, [isExecutionUnit, locationFilterId, rows]);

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

  const projectWbsQuery = useQuery({
    queryKey: ["wbs-flat", businessId],
    queryFn: () => fetchWBSFlat(businessId),
    enabled: Boolean(businessId),
  });

  const optionsKey = ["activities", businessId, "report-options"] as const;
  const projectActivitiesQuery = useQuery({
    queryKey: optionsKey,
    queryFn: () => fetchReportActivityOptions(businessId),
    enabled: Boolean(businessId),
  });

  // Project contractors for searchable creatable select
  const projectContractorsQuery = useQuery({
    queryKey: ["project-contractors", businessId],
    queryFn: async () => asList(await fetchProjectContractors(businessId)),
    enabled: Boolean(businessId),
  });

  const wbsNodeOptions = useMemo<SelectOption[]>(() => {
    const list: WBSFlatNode[] = projectWbsQuery.data ?? [];
    return list.map((node) => ({
      value: String(node.wbs_id),
      label: `${"\u00A0".repeat(Math.max(0, node.depth) * 2)}${node.wbs_code} — ${node.wbs_name}`,
    }));
  }, [projectWbsQuery.data]);

  const activityById = useMemo(() => {
    const map = new Map<string, ReportActivityOption>();
    for (const a of projectActivitiesQuery.data ?? []) {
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

  const subtreeWbsIds = useMemo(
    () => collectSubtreeWbsIds(projectWbsQuery.data ?? [], form.wbs_id),
    [projectWbsQuery.data, form.wbs_id],
  );

  const activityOptionsUnderWbs = useMemo<SelectOption[]>(() => {
    if (!form.wbs_id) return [];
    const list = projectActivitiesQuery.data ?? [];
    return list
      .filter((a) => {
        if (!subtreeWbsIds.has(String(a.wbs_id))) return false;
        if (form.activity_ref && String(a.activity_id) === form.activity_ref) {
          return true;
        }
        return a.status === "not_started" || a.status === "in_progress";
      })
      .map((a) => ({
        value: String(a.activity_id),
        label: `${a.activity_code} — ${a.activity_name}`,
      }));
  }, [form.wbs_id, form.activity_ref, projectActivitiesQuery.data, subtreeWbsIds]);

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
  const attachmentInput = useRef<HTMLInputElement>(null);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [attachmentPreviewUrl, setAttachmentPreviewUrl] = useState<string | null>(null);
  const [attachmentRowId, setAttachmentRowId] = useState("");
  const [attachmentMessage, setAttachmentMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!attachmentFile) {
      setAttachmentPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(attachmentFile);
    setAttachmentPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [attachmentFile]);
  useEffect(() => {
    if (attachmentRowId && activitiesSectionQuery.data && !rows.some((row) => row.id === attachmentRowId)) {
      setAttachmentRowId("");
      setAttachmentFile(null);
      setAttachmentMessage(null);
      if (attachmentInput.current) attachmentInput.current.value = "";
    }
  }, [attachmentRowId, activitiesSectionQuery.data, rows]);
  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!attachmentFile) throw new Error("attachment_selection_required");
      if (!["image/jpeg", "image/png"].includes(attachmentFile.type)) {
        throw new Error("unsupported_file_format");
      }
      if (attachmentFile.size > 10 * 1024 * 1024) throw new Error("file_too_large");
      return uploadUnitReportAttachment(businessId, unit, report.id, {
        file: attachmentFile,
        rowId: attachmentRowId || report.id,
        rowKind: attachmentRowId ? "activity" : "report",
      });
    },
    onSuccess: () => {
      setAttachmentFile(null);
      if (attachmentInput.current) attachmentInput.current.value = "";
      setAttachmentMessage(t("businessDepartment.unitReport.sections.attachments.saved"));
    },
    onError: (err) => {
      const code = err instanceof ApiRequestError
        ? (err.status === 503 ? "attachment_storage_unavailable" : err.code)
        : err instanceof Error ? err.message : undefined;
      const prefix = "businessDepartment.unitReport.sections.attachments.errors";
      setAttachmentMessage(t([`${prefix}.${code}`, `${prefix}.upload_failed`]));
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
    const locationKey = `executionLocations.errors.${code}`;
    const locationTranslated = t(locationKey);
    if (locationTranslated !== locationKey) {
      return locationTranslated;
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
    setForm((prev) => ({ ...prev, [field]: value }));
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

  const handleSelectWbs = (nextWbsId: string) => {
    interactedFieldsRef.current.add("wbs_id");
    const nextSubtree = collectSubtreeWbsIds(
      projectWbsQuery.data ?? [],
      nextWbsId,
    );
    setForm((prev) => {
      const current = activityById.get(prev.activity_ref);
      const keepActivity =
        current != null && nextSubtree.has(String(current.wbs_id));
      return {
        ...prev,
        wbs_id: nextWbsId,
        activity_ref: keepActivity ? prev.activity_ref : "",
        activity_description: keepActivity ? prev.activity_description : "",
      };
    });
    clearFieldError("wbs_id");
    clearFieldError("activity_ref");
    setBannerError((current) =>
      current && !current.isValidationSummary ? null : current,
    );
  };

  const handleSelectActivity = (nextActivityId: string) => {
    interactedFieldsRef.current.add("activity_ref");
    // Creation updates the query cache before React renders the new options.
    const found = activityById.get(nextActivityId) ??
      queryClient.getQueryData<ReportActivityOption[]>(optionsKey)
        ?.find((item) => item.activity_id === nextActivityId);
    if (!found) return;
    setForm((prev) =>
      prev.wbs_id === form.wbs_id
        ? { ...prev, activity_ref: nextActivityId, activity_description: found.activity_name }
        : prev,
    );
    clearFieldError("activity_ref");
    setBannerError((current) =>
      current && !current.isValidationSummary ? null : current,
    );
  };

  const handleCreateActivityUnderWbs = async (
    rawQuery: string,
  ): Promise<SelectOption> => {
    const created = await createReportActivityOption(businessId, unit, report.id, {
      wbs_id: form.wbs_id,
      activity_name: rawQuery.trim(),
    });
    if (!UUID_REGEX.test(created.activity_id) || created.wbs_id !== form.wbs_id) {
      throw new Error("Invalid created activity reference");
    }
    await queryClient.cancelQueries({ queryKey: optionsKey });
    queryClient.setQueryData<ReportActivityOption[]>(optionsKey, (items = []) => [
      ...items.filter((item) => item.activity_id !== created.activity_id),
      created,
    ]);
    void queryClient.invalidateQueries({ queryKey: ["activities", businessId] });
    void queryClient.invalidateQueries({ queryKey: ["activities-lite", businessId] });
    return {
      value: String(created.activity_id),
      label: `${created.activity_code} — ${created.activity_name}`,
    };
  };

  const handleCreateContractorOption = async (
    rawQuery: string,
  ): Promise<SelectOption> => {
    const trimmed = rawQuery.trim();
    const created = await createStakeholder(businessId, {
      name: trimmed,
      role: "contractor",
      status: "active",
    });
    if (!UUID_REGEX.test(String(created.id))) {
      throw new Error("Invalid created contractor reference");
    }
    await queryClient.invalidateQueries({
      queryKey: ["project-contractors", businessId],
    });
    return {
      value: String(created.id),
      label: created.name,
    };
  };

  const resetForm = () => {
    setForm({ ...EMPTY_ACTIVITY_FORM, unit: defaultActivityUnit });
    setEditingRowId(null);
    setFieldErrors({});
    setBannerError(null);
    setLiveAnnouncement("");
    interactedFieldsRef.current.clear();
    resetKey();
  };

  useEffect(() => {
    if (defaultActivityUnit || editingRowId || interactedFieldsRef.current.has("unit")) return;
    setForm((prev) => prev.unit === EMPTY_ACTIVITY_FORM.unit ? { ...prev, unit: "" } : prev);
  }, [defaultActivityUnit, editingRowId]);

  const startEditRow = (row: UnitReportActivityRow) => {
    setEditingRowId(row.id);
    setFieldErrors({});
    setBannerError(null);
    setLiveAnnouncement("");
    interactedFieldsRef.current.clear();
    const linked = row.activity_ref
      ? activityById.get(String(row.activity_ref))
      : undefined;
    setForm({
      wbs_id: linked?.wbs_id ? String(linked.wbs_id) : "",
      activity_ref: row.activity_ref ?? "",
      activity_description: row.activity_description ?? "",
      shift: row.shift ?? "shift_1",
      contractor_ref: row.contractor_ref ?? "",
      foreman_count:
        row.foreman_count != null ? String(row.foreman_count) : "0",
      worker_count: row.worker_count != null ? String(row.worker_count) : "0",
      execution_location_ref: row.execution_location_ref ?? "",
      location_detail: row.location_detail ?? "",
      parcel: row.parcel ?? "",
      block: row.block ?? "",
      floor: row.floor ?? "",
      zone: row.zone ?? "",
      quantity: row.quantity != null ? String(row.quantity) : "",
      unit: row.unit ?? "",
      notes: row.notes ?? "",
    });
  };

  useEffect(() => {
    if (!form.activity_ref || form.wbs_id) return;
    const linked = activityById.get(form.activity_ref);
    if (linked?.wbs_id) {
      setForm((prev) =>
        prev.wbs_id ? prev : { ...prev, wbs_id: String(linked.wbs_id) },
      );
    }
  }, [form.activity_ref, form.wbs_id, activityById]);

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

    const normalizedLocationRef = isExecutionUnit
      ? form.execution_location_ref.trim() || null
      : null;
    const selectedLocationForSubmit =
      isExecutionUnit && normalizedLocationRef
        ? (activeExecutionLocationById.get(normalizedLocationRef) ?? null)
        : null;
    const editingRowForSubmit = editingRowId
      ? (rows.find((r) => r.id === editingRowId) ?? null)
      : null;

    const locationMeta: ActivityLocationOverlayMeta | undefined = isExecutionUnit
      ? normalizedLocationRef
        ? selectedLocationForSubmit
          ? {
              execution_location_ref: selectedLocationForSubmit.id,
              execution_location_name: selectedLocationForSubmit.name,
              execution_location_code: selectedLocationForSubmit.code,
              execution_location_path: selectedLocationForSubmit.full_path,
              execution_location_grid_axis:
                selectedLocationForSubmit.grid_axis || null,
              execution_location_elevation:
                selectedLocationForSubmit.elevation || null,
              execution_location_is_active: selectedLocationForSubmit.is_active,
            }
          : editingRowForSubmit &&
              editingRowForSubmit.execution_location_ref === normalizedLocationRef
            ? {
                execution_location_ref: normalizedLocationRef,
                execution_location_name:
                  editingRowForSubmit.execution_location_name ?? null,
                execution_location_code:
                  editingRowForSubmit.execution_location_code ?? null,
                execution_location_path:
                  editingRowForSubmit.execution_location_path ?? null,
                execution_location_grid_axis:
                  editingRowForSubmit.execution_location_grid_axis ?? null,
                execution_location_elevation:
                  editingRowForSubmit.execution_location_elevation ?? null,
                execution_location_is_active:
                  editingRowForSubmit.execution_location_is_active ?? null,
              }
            : {
                execution_location_ref: normalizedLocationRef,
                execution_location_name: null,
                execution_location_code: null,
                execution_location_path: null,
                execution_location_grid_axis: null,
                execution_location_elevation: null,
                execution_location_is_active: null,
              }
        : {
            execution_location_ref: null,
            execution_location_name: null,
            execution_location_code: null,
            execution_location_path: null,
            execution_location_grid_axis: null,
            execution_location_elevation: null,
            execution_location_is_active: null,
          }
      : undefined;

    const payload: UnitReportActivityPayload = {
      activity_ref: form.activity_ref.trim() || null,
      activity_description: form.activity_description.trim(),
      shift: form.shift.trim(),
      contractor_ref: form.contractor_ref.trim() || null,
      foreman_count: parseOptionalInt(form.foreman_count),
      worker_count: parseOptionalInt(form.worker_count),
      ...(isExecutionUnit
        ? {
            execution_location_ref: normalizedLocationRef,
            location_detail: form.location_detail.trim(),
          }
        : {}),
      parcel: selectedLocationForSubmit
        ? (selectedLocationForSubmit.spatial_breakdown.parcel ?? null)
        : form.parcel.trim() || null,
      block: selectedLocationForSubmit
        ? (selectedLocationForSubmit.spatial_breakdown.block ?? null)
        : form.block.trim() || null,
      floor: selectedLocationForSubmit
        ? (selectedLocationForSubmit.spatial_breakdown.floor ?? null)
        : form.floor.trim() || null,
      zone: selectedLocationForSubmit
        ? (selectedLocationForSubmit.spatial_breakdown.zone ?? null)
        : form.zone.trim() || null,
      quantity: form.quantity.trim() !== "" ? form.quantity.trim() : null,
      unit: form.unit.trim() || null,
      notes: form.notes.trim(),
    };

    try {
      if (editingRowId) {
        await updateMutation.mutateAsync({
          rowId: editingRowId,
          patch: payload,
          locationMeta,
        });
      } else {
        await createMutation.mutateAsync({
          payload,
          idempotencyKey: getKeyForPayload(payload),
          locationMeta,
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
      if (field !== "non_field_errors" && !seen.has(field) && list[0]) {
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
    "min-w-0 space-y-3 rounded-xl border border-border/80 bg-neutral-100/75 p-3 sm:space-y-3.5 sm:p-4 dark:bg-muted/25";
  const legendClass =
    "inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-card px-2.5 py-0.5 text-xs font-semibold text-foreground/85 shadow-2xs";

  const isSaving = createMutation.isPending || updateMutation.isPending;

  const measurementGuideHref = (activityId?: string | null) => {
    const params = new URLSearchParams({ guide: "measurement" });
    if (activityId) params.set("measurement_activity", activityId);
    return `/${PATHS.PROJECT}/${businessId}/${PATHS.PROJECT_PROGRESS}?${params}`;
  };
  const measurementReturnState = { measurementReturnTo: pathname + search };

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
          className="relative flex flex-col gap-3 overflow-hidden rounded-xl border border-warning-300/65 border-s-4 border-s-warning-500 bg-warning-50/60 p-3.5 text-xs leading-relaxed text-warning-950 shadow-2xs dark:border-warning-500/35 dark:border-s-warning-400 dark:bg-warning-950/30 dark:text-warning-100 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-lg border border-warning-400/40 bg-warning-500/15 text-warning-700 dark:border-warning-400/30 dark:bg-warning-500/20 dark:text-warning-300"
            >
              <Compass className="size-4" />
            </span>
            <div className="min-w-0 flex-1 space-y-0.5 sm:space-y-0">
              <span className="font-semibold">
                {t("tour.unitReportActivities.prerequisiteCalloutTitle")}:{" "}
              </span>
              <span className="opacity-90">
                {t(isExecutionUnit
                  ? "tour.unitReportActivities.prerequisiteCalloutBody"
                  : "tour.unitReportActivities.prerequisiteStrictBody")}
              </span>
            </div>
          </div>
          {canConfigureMeasurement ? <Link
            to={measurementGuideHref(form.activity_ref)}
            state={measurementReturnState}
            target="_blank"
            rel="noopener"
            data-tour="unit-activities-measurement-cta"
            className="group inline-flex min-h-10 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg border border-warning-400/65 bg-card/95 px-3 py-2 text-xs font-semibold text-warning-900 shadow-2xs transition-[background-color,border-color,box-shadow,transform] duration-200 hover:border-warning-500 hover:bg-card hover:shadow-sm active:scale-[0.98] dark:bg-warning-950/65 dark:text-warning-50 dark:hover:bg-warning-950/90 sm:min-h-9 sm:w-auto sm:py-1.5"
          >
            <Compass className="size-3.5 shrink-0 text-warning-600 transition-transform duration-300 group-hover:rotate-45 dark:text-warning-300" aria-hidden="true" />
            {t("tour.unitReportActivities.openMeasurementGuide")}
          </Link> : null}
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
                    <Compass className="size-3.5" aria-hidden="true" />
                    {t("tour.unitReportMeasurementError.showGuide")}
                  </Button>
                  {canConfigureMeasurement ? <Link
                    to={measurementGuideHref(form.activity_ref)}
                    state={measurementReturnState}
                    target="_blank"
                    rel="noopener"
                    className="inline-flex items-center gap-1 rounded-md border border-danger-200 bg-card px-2.5 py-1 text-xs font-semibold text-danger-800 shadow-2xs hover:bg-danger-100/60 dark:border-danger-500/35 dark:text-danger-100"
                  >
                    {t("tour.unitReportActivities.openMeasurementGuide")}
                  </Link> : null}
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
          className="overflow-x-clip rounded-xl border border-neutral-300/80 bg-card shadow-xs dark:border-border"
        >
          {/* Form header strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl border-b border-border bg-neutral-100/80 px-3 py-3 sm:px-5 dark:bg-muted/35">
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

          <div className="space-y-4 p-2.5 sm:space-y-5 sm:p-5">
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
                {/* WBS node (required) */}
                <div id="container-unitActivityWbs" className="md:col-span-6">
                  <CreatableSelect
                    id="select-unitActivityWbs"
                    name="unitActivityWbs"
                    label={t(
                      "businessDepartment.unitReport.sections.activities.fields.activityRef",
                    )}
                    value={form.wbs_id}
                    onChange={handleSelectWbs}
                    onBlur={() => handleFieldBlur("wbs_id")}
                    options={wbsNodeOptions}
                    allowCustom={false}
                    placeholder={t(
                      "businessDepartment.unitReport.sections.activities.fields.activityRefPlaceholder",
                    )}
                    searchPlaceholder={t(
                      "businessDepartment.unitReport.sections.activities.fields.activityRefSearch",
                    )}
                    invalid={hasFieldError("wbs_id")}
                    ariaDescribedBy={fieldErrorId("wbs_id")}
                    required
                  />
                  {renderFieldErrorChip("wbs_id")}
                </div>

                {/* Executed activity under selected WBS */}
                <div
                  id="container-unitActivityDescription"
                  className="md:col-span-6"
                >
                  <CreatableSelect
                    key={form.wbs_id}
                    id="select-unitActivityRef"
                    name="unitActivityRef"
                    label={t(
                      "businessDepartment.unitReport.sections.activities.fields.activityDescription",
                    )}
                    value={form.activity_ref}
                    onChange={handleSelectActivity}
                    onBlur={() => handleFieldBlur("activity_ref")}
                    options={activityOptionsUnderWbs}
                    allowCustom={isOnline && !report._offline}
                    onCreateOption={handleCreateActivityUnderWbs}
                    placeholder={t(
                      "businessDepartment.unitReport.sections.activities.fields.activityDescriptionPlaceholder",
                    )}
                    searchPlaceholder={t(
                      "businessDepartment.unitReport.sections.activities.fields.activityDescriptionSearch",
                      "جستجوی کد یا عنوان فعالیت...",
                    )}
                    addLabel={t(
                      "businessDepartment.unitReport.sections.activities.fields.activityDescriptionAdd",
                      "+ افزودن فعالیت جدید زیر این WBS",
                    )}
                    disabled={!form.wbs_id}
                    invalid={hasFieldError("activity_ref")}
                    ariaDescribedBy={fieldErrorId("activity_ref")}
                    required
                  />
                  {renderFieldErrorChip("activity_ref")}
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
                    allowCustom={false}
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
                    allowCustom={has("edit_project")}
                    onCreateOption={has("edit_project") ? handleCreateContractorOption : undefined}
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

                {/* Quantity and measurement unit */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-7">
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
                      options={isExecutionUnit && (measurementUnits || isOnline)
                        ? activeMeasurementUnits.map((option) => {
                            const value = measurementUnitValue(option);
                            return {
                              value: measurementUnitToken(form.unit) === measurementUnitToken(value)
                                ? form.unit
                                : value,
                              label: measurementUnitLabel(option, t),
                            };
                          })
                        : CONSTRUCTION_UNIT_OPTIONS}
                      allowCustom={!isExecutionUnit || !isOnline}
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
                    {isExecutionUnit && isOnline ? <MeasurementUnitsLink /> : null}
                    {measurementUnitsQuery.isError && isOnline ? (
                      <p role="alert" className="text-sm text-destructive">
                        {t("centralData.measurementUnitsUnavailable")}
                      </p>
                    ) : null}
                    {renderFieldErrorChip("unit")}
                  </div>

                </div>
              </div>
            </fieldset>

            {/* Group 3 & 4: Location and Notes */}
            {isExecutionUnit ? (
              <fieldset className={fieldsetClass}>
                <legend className={legendClass}>
                  <MapPin className="size-3.5 text-primary" aria-hidden="true" />
                  {t(
                    "executionLocations.picker.sectionTitle",
                    "موقعیت مکانی و توضیحات",
                  )}
                </legend>

                {(() => {
                  const editingRow = editingRowId
                    ? rows.find((r) => r.id === editingRowId) ?? null
                    : null;
                  const selectedLoc =
                    activeExecutionLocations.find(
                      (l) => l.id === form.execution_location_ref,
                    ) ?? null;
                  const isEditingInactiveLocation = Boolean(
                    editingRow &&
                      form.execution_location_ref &&
                      editingRow.execution_location_ref ===
                        form.execution_location_ref &&
                      !selectedLoc,
                  );
                  const legacySummary = [
                    form.parcel,
                    form.block,
                    form.floor,
                    form.zone,
                  ]
                    .filter(Boolean)
                    .join(" / ");
                  const showLegacyBanner = Boolean(
                    editingRow &&
                      !form.execution_location_ref &&
                      legacySummary,
                  );

                  return (
                    <div className="space-y-4">
                      <Field
                        name="unitActivityLocationDetail"
                        label={t("businessDepartment.unitReport.sections.activities.fields.locationDetail")}
                        helpText={t("businessDepartment.unitReport.sections.activities.fields.locationHelp")}
                        htmlFor="input-unitActivityLocationDetail"
                      >
                        <Input
                          id="input-unitActivityLocationDetail"
                          dir={form.location_detail ? "auto" : undefined}
                          maxLength={120}
                          placeholder={t("businessDepartment.unitReport.sections.activities.fields.locationExample")}
                          value={form.location_detail}
                          onChange={(e) => setFieldValue("location_detail", e.target.value)}
                          aria-invalid={hasFieldError("location_detail")}
                          aria-describedby={fieldErrorId("location_detail") ?? "text-unitActivityLocationDetailInputHelper"}
                        />
                      </Field>
                      {renderFieldErrorChip("location_detail")}
                      <div id="container-unitActivityExecutionLocation" className="min-w-0">
                        <Field
                          name="unitActivityExecutionLocation"
                          label={t(
                            "executionLocations.picker.label",
                            "موقعیت اجرای فعالیت",
                          )}
                          htmlFor="select-unitActivityExecutionLocation"
                        >
                          {() => (
                            <ExecutionLocationSelect
                              id="select-unitActivityExecutionLocation"
                              projectId={businessId}
                              locations={activeExecutionLocations}
                              value={form.execution_location_ref}
                              isLoading={executionLocationsQuery.isLoading}
                              loadError={executionLocationsLoadError}
                              fromCache={executionLocationsFromCache}
                              cacheUnavailable={executionLocationsCacheUnavailable}
                              canManageLocations={canManageExecutionLocations}
                              onReturnFromManagement={executionLocationsQuery.refetch}
                              ariaInvalid={hasFieldError("execution_location_ref")}
                              ariaDescribedBy={fieldErrorId("execution_location_ref")}
                              selectedFallback={
                                isEditingInactiveLocation && editingRow
                                  ? {
                                      id: editingRow.execution_location_ref ?? "",
                                      path:
                                        editingRow.execution_location_path ||
                                        editingRow.execution_location_name ||
                                        legacySummary,
                                      code: editingRow.execution_location_code,
                                      isInactive: true,
                                    }
                                  : null
                              }
                              onChange={(locId, loc) => {
                                setFieldValue("execution_location_ref", locId);
                                if (loc) {
                                  setFieldValue(
                                    "parcel",
                                    loc.spatial_breakdown.parcel ?? "",
                                  );
                                  setFieldValue(
                                    "block",
                                    loc.spatial_breakdown.block ?? "",
                                  );
                                  setFieldValue(
                                    "floor",
                                    loc.spatial_breakdown.floor ?? "",
                                  );
                                  setFieldValue(
                                    "zone",
                                    loc.spatial_breakdown.zone ?? "",
                                  );
                                } else if (editingRow && !editingRow.execution_location_ref) {
                                  // Clearing a tentative structured selection while editing a legacy row
                                  // restores the row's original legacy parcel/block/floor/zone values.
                                  setFieldValue("parcel", editingRow.parcel ?? "");
                                  setFieldValue("block", editingRow.block ?? "");
                                  setFieldValue("floor", editingRow.floor ?? "");
                                  setFieldValue("zone", editingRow.zone ?? "");
                                } else {
                                  setFieldValue("parcel", "");
                                  setFieldValue("block", "");
                                  setFieldValue("floor", "");
                                  setFieldValue("zone", "");
                                }
                              }}
                            />
                          )}
                        </Field>
                        {renderFieldErrorChip("execution_location_ref")}
                      </div>

                      {selectedLoc ? (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-muted/35 px-3 py-2 text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">
                            {t(
                              "executionLocations.picker.derivedPreview",
                              "تفکیک مکانی خودکار",
                            )}
                            :
                          </span>
                          {selectedLoc.spatial_breakdown.parcel ? (
                            <span className="rounded bg-background px-2 py-0.5 border border-border/60">
                              {t("businessDepartment.unitReport.sections.activities.fields.parcel")}:{" "}
                              <strong className="text-foreground">{selectedLoc.spatial_breakdown.parcel}</strong>
                            </span>
                          ) : null}
                          {selectedLoc.spatial_breakdown.block ? (
                            <span className="rounded bg-background px-2 py-0.5 border border-border/60">
                              {t("businessDepartment.unitReport.sections.activities.fields.block")}:{" "}
                              <strong className="text-foreground">{selectedLoc.spatial_breakdown.block}</strong>
                            </span>
                          ) : null}
                          {selectedLoc.spatial_breakdown.floor ? (
                            <span className="rounded bg-background px-2 py-0.5 border border-border/60">
                              {t("businessDepartment.unitReport.sections.activities.fields.floor")}:{" "}
                              <strong className="text-foreground">{selectedLoc.spatial_breakdown.floor}</strong>
                            </span>
                          ) : null}
                          {selectedLoc.spatial_breakdown.zone ? (
                            <span className="rounded bg-background px-2 py-0.5 border border-border/60">
                              {t("businessDepartment.unitReport.sections.activities.fields.location")}:{" "}
                              <strong className="text-foreground">{selectedLoc.spatial_breakdown.zone}</strong>
                            </span>
                          ) : null}
                        </div>
                      ) : null}

                      {isEditingInactiveLocation ? (
                        <div
                          role="status"
                          className="rounded-lg border border-warning-500/40 bg-warning-500/10 px-3 py-2 text-xs text-warning-900 dark:text-warning-200"
                        >
                          {t(
                            "executionLocations.picker.inactiveSelected",
                            "موقعیت انتخاب‌شده اکنون غیرفعال است اما برای حفظ سابقه این ردیف نمایش داده می‌شود.",
                          )}
                        </div>
                      ) : null}

                      {showLegacyBanner ? (
                        <div
                          role="status"
                          className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
                        >
                          {t("executionLocations.picker.legacyBanner", {
                            summary: legacySummary,
                            defaultValue: `این ردیف با مقادیر متنی قبلی ثبت شده است (${legacySummary}). در صورت تمایل می‌توانید یک موقعیت تعریف‌شده انتخاب کنید.`,
                          })}
                        </div>
                      ) : null}

                      <div id="container-unitActivityNotes">
                        <Field
                          name="unitActivityNotes"
                          label={t(
                            "businessDepartment.unitReport.sections.activities.fields.notes",
                            "توضیحات",
                          )}
                          htmlFor="input-unitActivityNotes"
                        >
                          {() => (
                            <TextArea
                              id="input-unitActivityNotes"
                              name="unitActivityNotes"
                              dir="auto"
                              rows={2}
                              className={`min-h-16 ${inputClass}`}
                              aria-label={t(
                                "businessDepartment.unitReport.sections.activities.fields.notes",
                              )}
                              value={form.notes}
                              onChange={(e) => setFieldValue("notes", e.target.value)}
                            />
                          )}
                        </Field>
                      </div>
                    </div>
                  );
                })()}
              </fieldset>
            ) : (
              <>
            {/* Group 3: Location */}
            <fieldset className={fieldsetClass}>
              <legend className={legendClass}>
                <MapPin className="size-3.5 text-primary" aria-hidden="true" />
                {t(
                  "businessDepartment.unitReport.sections.activities.form.groups.location",
                  "موقعیت مکانی",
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
              </div>
            </fieldset>

            {/* Group 4: Notes (applies to the whole activity row) */}
            <fieldset className={fieldsetClass}>
              <legend className={legendClass}>
                <FileText className="size-3.5 text-primary" aria-hidden="true" />
                {t(
                  "businessDepartment.unitReport.sections.activities.form.groups.notes",
                  "توضیحات",
                )}
              </legend>

              <div id="container-unitActivityNotes">
                <TextArea
                  id="input-unitActivityNotes"
                  name="unitActivityNotes"
                  dir="auto"
                  rows={2}
                  className={`min-h-16 ${inputClass}`}
                  aria-label={t(
                    "businessDepartment.unitReport.sections.activities.fields.notes",
                  )}
                  value={form.notes}
                  onChange={(e) => setFieldValue("notes", e.target.value)}
                />
              </div>
            </fieldset>
              </>
            )}
          </div>

          {/* Form Footer */}
          <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t border-border bg-neutral-100/80 px-3 py-3 sm:px-5 dark:bg-muted/35">
            {editingRowId ? (
              <Button
                id="button-cancelEditUnitActivityRow"
                type="button"
                size="sm"
                variant="outline"
                className="min-h-11 sm:min-h-9"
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
                className="min-h-11 sm:min-h-9"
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
              className="min-h-11 flex-1 sm:min-h-9 sm:flex-none"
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
      {isExecutionUnit && locationFilterOptions.length > 0 ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <div className="w-full sm:w-72">
            <Select
              id="select-unitActivitiesLocationFilter"
              name="unitActivitiesLocationFilter"
              aria-label={t("executionLocations.picker.label", "موقعیت اجرای فعالیت")}
              value={locationFilterId || "__all__"}
              onChange={(e) =>
                setLocationFilterId(
                  e.target.value === "__all__" ? "" : e.target.value,
                )
              }
              options={[
                {
                  value: "__all__",
                  label: t("executionLocations.picker.filterAll", "همه موقعیت‌ها"),
                },
                ...locationFilterOptions,
              ]}
            />
          </div>
        </div>
      ) : null}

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
                "--col-label-6": `"${t("businessDepartment.unitReport.sections.activities.columns.headcount")}"`,
                "--col-label-7": `"${t("businessDepartment.unitReport.sections.activities.columns.parcel")}"`,
                "--col-label-8": `"${t("businessDepartment.unitReport.sections.activities.columns.blockFloorZone")}"`,
                "--col-label-9": `"${t("businessDepartment.unitReport.sections.activities.columns.quantity")}"`,
                "--col-label-10": `"${t("businessDepartment.unitReport.sections.activities.columns.unit")}"`,
                "--col-label-11": `"${t("businessDepartment.unitReport.sections.activities.columns.notes")}"`,
                "--col-label-12": `"${t("common.status", "وضعیت")}"`,
                "--col-label-13": `"${t("common.actions")}"`,
              } as React.CSSProperties
            }
            className="w-full min-w-[1280px] text-start text-xs sm:text-sm"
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
                    colSpan={canEdit ? 13 : 12}
                    className="px-4 py-10 text-center text-sm text-muted-foreground"
                  >
                    {t("common.loading")}
                  </td>
                </tr>
              ) : displayedRows.length === 0 ? (
                <tr data-state="empty">
                  <td
                    id="text-unitActivitiesEmpty"
                    colSpan={canEdit ? 13 : 12}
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
                displayedRows.map((row) => {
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
                  const cachedLocForRow =
                    isExecutionUnit && row.execution_location_ref
                      ? activeExecutionLocationById.get(
                          String(row.execution_location_ref),
                        )
                      : undefined;
                  const locationPath =
                    isExecutionUnit && row.execution_location_ref
                      ? row.execution_location_path ||
                        cachedLocForRow?.full_path ||
                        [row.block, row.floor, row.zone]
                          .filter(Boolean)
                          .join(" / ")
                      : [row.block, row.floor, row.zone]
                          .filter(Boolean)
                          .join(" / ");
                  const locationJoined = [locationPath, row.location_detail].filter(Boolean).join(" — ");
                  const isEditingThisRow = editingRowId === row.id;
                  const syncStatus =
                    (row as { sync_status?: string; _offline?: boolean })
                      .sync_status ??
                    ((row as { _offline?: boolean })._offline
                      ? "pending"
                      : "synced");
                  const hasMeasurementReadiness = Boolean(
                    row.measurement_readiness_status &&
                      row.measurement_readiness_status !== "ready" &&
                      row.measurement_readiness_status !== "unlinked",
                  );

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
                            className="unit-activity-wbs-cell flex min-w-[180px] max-w-[240px] flex-col items-start gap-1"
                            title={wbsLabel}
                          >
                            <span
                              className="block w-full truncate font-medium text-foreground"
                              dir="auto"
                            >
                              {wbsName}
                            </span>
                            <span
                              dir="ltr"
                              className="inline-block max-w-full truncate rounded border border-border/80 bg-neutral-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground dark:bg-muted"
                            >
                              {wbsCode}
                            </span>
                          </div>
                        ) : (
                          <span
                            className="unit-activity-text-cell block min-w-[160px] max-w-[240px] truncate"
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
                          className="unit-activity-text-cell block min-w-[160px] max-w-[240px] truncate"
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
                          className="unit-activity-location-cell block min-w-[160px] max-w-[240px] whitespace-normal break-words leading-relaxed"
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
                          <span className="inline-flex items-center whitespace-nowrap rounded border border-border/80 bg-neutral-100/70 px-2 py-0.5 text-xs font-medium text-foreground/85 dark:bg-muted">
                            {row.unit}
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
                      <td className="border-b border-border/70 px-3.5 py-3">
                        <div
                          className={
                            hasMeasurementReadiness && syncStatus === "synced"
                              ? "unit-activity-status-cell flex items-start gap-2"
                              : "unit-activity-status-cell flex flex-col items-start gap-1.5"
                          }
                        >
                          <div
                            className={
                              hasMeasurementReadiness && syncStatus === "synced"
                                ? "shrink-0 pt-0.5"
                                : "shrink-0"
                            }
                          >
                            <RowSyncStatusBadge status={syncStatus} />
                          </div>
                          {hasMeasurementReadiness ? (
                            <div
                              data-testid="unit-activity-measurement-readiness"
                              data-readiness-status={row.measurement_readiness_status}
                              className="unit-activity-readiness-cell flex min-w-[240px] max-w-[280px] flex-col items-start gap-1 whitespace-normal"
                            >
                              <span
                                className={`unit-activity-readiness-pill inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-5 ${
                                  row.measurement_readiness_status === "pending_measurement_approval"
                                    ? "border-warning-300/80 bg-warning-100 text-warning-900 dark:border-warning-700/60 dark:bg-warning-900/40 dark:text-warning-200"
                                    : "border-danger-300/80 bg-danger-100 text-danger-800 dark:border-danger-700/60 dark:bg-danger-900/40 dark:text-danger-200"
                                }`}
                              >
                                {row.measurement_readiness_label ||
                                  "در انتظار تأیید روش اندازه‌گیری"}
                              </span>
                              {row.next_action ? (
                                <p
                                  data-testid="unit-activity-next-action"
                                  className="text-[11px] leading-relaxed text-muted-foreground"
                                >
                                  {row.next_action}
                                </p>
                              ) : null}
                              {row.measurement_readiness_status === "pending_measurement_approval" &&
                              row.activity_ref && canConfigureMeasurement ? (
                                <Link
                                  to={measurementGuideHref(row.activity_ref)}
                                  state={measurementReturnState}
                                  data-testid="unit-activity-open-measurement"
                                  className="inline-flex items-center whitespace-nowrap text-xs font-medium text-primary underline underline-offset-4 hover:text-primary/80"
                                >
                                  {t("tour.unitReportActivities.openMeasurementGuide")}
                                </Link>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                        {(row as { field_error?: { field: string; code: string } })
                          .field_error ? (
                          <p
                            role="alert"
                            data-testid="row-field-error"
                            className="mt-1 whitespace-normal text-xs text-danger-700 dark:text-danger-300"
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
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              id={`button-editUnitActivity-${row.id}`}
                              type="button"
                              size="sm"
                              variant={isEditingThisRow ? "secondary" : "ghost"}
                              className="size-10 p-0 sm:size-8"
                              onClick={() => startEditRow(row)}
                              aria-label={t("common.edit")}
                            >
                              <Pencil className="size-4 sm:size-3.5" aria-hidden />
                            </Button>
                            <Button
                              id={`button-deleteUnitActivity-${row.id}`}
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="size-10 p-0 hover:bg-danger-50 hover:text-danger-700 dark:hover:bg-danger-950/40 sm:size-8"
                              disabled={deleteMutation.isPending}
                              onClick={() => void handleDeleteRow(row.id)}
                              aria-label={t("common.delete")}
                            >
                              <Trash2
                                className="size-4 text-destructive sm:size-3.5"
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
      {canEdit ? (
        <form
          className="grid gap-3 rounded-xl border border-border/70 bg-muted/15 p-3.5 sm:grid-cols-3 sm:p-4"
          onSubmit={(event) => { event.preventDefault(); uploadMutation.mutate(); }}
          data-testid="unit-activity-attachment-form"
        >
          <Field htmlFor="unit-photo-target" label={t("businessDepartment.unitReport.sections.attachments.activity")}>
            <select
              className="min-h-11 w-full rounded-lg border border-input bg-background px-3 text-base sm:h-9 sm:min-h-9 sm:text-sm"
              id="unit-photo-target"
              disabled={uploadMutation.isPending}
              value={attachmentRowId}
              onChange={(event) => {
                setAttachmentMessage(null);
                setAttachmentRowId(event.target.value);
              }}
            >
              <option value="">{t("businessDepartment.unitReport.sections.attachments.report")}</option>
              {rows.filter((row) => UUID_REGEX.test(row.id)).map((row) => (
                <option key={row.id} value={row.id}>{row.row_number} — {row.activity_description || row.activity_name}</option>
              ))}
            </select>
          </Field>
          <Field htmlFor="unit-photo-file" label={t("businessDepartment.unitReport.sections.attachments.label")}>
            <div className="space-y-2">
              <Input
                id="unit-photo-file"
                ref={attachmentInput}
                disabled={uploadMutation.isPending}
                type="file"
                accept="image/jpeg,image/png"
                className="min-h-11 file:me-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-xs file:font-medium sm:min-h-9"
                onChange={(event) => {
                  setAttachmentMessage(null);
                  setAttachmentFile(event.target.files?.[0] ?? null);
                }}
                required
              />
              {attachmentPreviewUrl && attachmentFile ? (
                <div className="flex items-center gap-2.5 rounded-lg border border-border/70 bg-card p-2">
                  <img
                    src={attachmentPreviewUrl}
                    alt={attachmentFile.name}
                    className="size-12 shrink-0 rounded-md object-cover"
                  />
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="truncate font-medium text-foreground">{attachmentFile.name}</p>
                    <p className="text-muted-foreground tabular-nums">
                      {(attachmentFile.size / 1024).toFixed(0)} KB
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
          </Field>
          <div className="flex flex-col justify-end gap-1.5">
            <Button
              type="submit"
              className="min-h-11 w-full sm:min-h-9 sm:w-auto"
              disabled={uploadMutation.isPending || !isOnline || !attachmentFile}
            >
              {uploadMutation.isPending
                ? t("common.loading")
                : t("businessDepartment.unitReport.sections.attachments.upload", "بارگذاری تصویر")}
            </Button>
            <span className="text-xs text-muted-foreground">{t(isOnline ? "businessDepartment.unitReport.sections.attachments.hint" : "businessDepartment.unitReport.sections.attachments.offline")}</span>
          </div>
          {attachmentMessage ? <p className="text-xs sm:col-span-3" role="status">{attachmentMessage}</p> : null}
        </form>
      ) : null}
    </div>
  );
}
