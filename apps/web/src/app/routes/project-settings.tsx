import { ProjectArchiveRestoreManager } from "@/components/projects/ProjectArchiveRestoreManager";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useParams, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  FileText,
  Layers,
  Lock,
  RotateCcw,
  Save,
  Scale,
  Settings,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react";
import { ProjectProvider, usePermission } from "@/app/contexts/project-context";
import {
  asList,
  fetchOrganizationUnits,
  fetchMeasurementUnits,
} from "@/app/lib/api/central-data";
import {
  fetchProject,
  updateProject,
  deleteProject,
  type CreateProjectPayload,
  type ProjectCurrency,
} from "@/app/lib/api/projects";
import {
  createFiscalLock,
  listCapabilities,
  listFiscalLocks,
  updateCapability,
} from "@/app/lib/api/project-core";
import { formatDisplayDate } from "@/app/lib/jalali-utils";
import { PATHS } from "@/app/routeVars";
import { EmptyState } from "@/components/layout/empty-state";
import { Breadcrumb, LoadingSkeleton } from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { ProjectChangeRequestPanel } from "@/components/projects/ProjectChangeRequestPanel";
import {
  ContractorSelect,
  Input,
  Label,
  Select,
  ToggleSwitch,
} from "@/components/form";
import {
  Badge,
  projectStatusBadge,
  projectStatusI18nKey,
} from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Button } from "@/components/ui/sprint-button";
import { useToast } from "@/components/ui/toast";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildProjectSettingsTour } from "@/components/tour/completed-tours";

const NONE_VALUE = "__none__";

const CAPABILITY_LABELS: Record<string, { fa: string; en: string }> = {
  risk: { fa: "ریسک، تأخیرات و کیفیت و ایمنی", en: "Risk, Delay & Quality/HSE" },
  economic: { fa: "تحلیل اقتصادی", en: "Economic Analysis" },
  procurement: { fa: "تدارکات و خرید", en: "Procurement" },
  cash_flow: { fa: "جریان نقدینگی", en: "Cash Flow" },
  documents: { fa: "اسناد، مکاتبات و گردش کار", en: "Documents & Workflow" },
  alerts: { fa: "هشدارها و قوانین اخطار", en: "Alerts & Rules" },
  subcontractors: { fa: "پیمانکاران فرعی", en: "Subcontractors" },
  hr: { fa: "منابع انسانی و کارگاه", en: "HR & Site Workforce" },
};

function ProtectedFieldBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-muted/60 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
      <Lock className="size-2.5" aria-hidden="true" />
      {label}
    </span>
  );
}

function ProjectSettingsContent() {
  const { projectId } = useParams();
  const id = projectId ?? "";
  const { t, i18n } = useTranslation();
  const isFa = (i18n.resolvedLanguage ?? i18n.language ?? "fa").startsWith("fa");
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const { has } = usePermission(id);
  const tourSteps = useMemo(() => buildProjectSettingsTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "project-settings",
    steps: tourSteps,
    autoStart: false,
  });

  const { data: project, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["project", id],
    queryFn: () => fetchProject(id),
    enabled: Boolean(id),
  });
  const canEdit = has("edit_project") && project?.status !== "archived";
  const canEditProgressWeights =
    Boolean(project?.can_edit_progress_weights) && project?.status !== "archived";
  const canManageMembers = has("manage_members");

  const {
    data: capabilities = [],
    isLoading: capsLoading,
  } = useQuery({
    queryKey: ["project-capabilities", id],
    queryFn: () => listCapabilities(id),
    enabled: Boolean(id),
  });

  const {
    data: fiscalLocks = [],
    isLoading: locksLoading,
  } = useQuery({
    queryKey: ["project-fiscal-locks", id],
    queryFn: () => listFiscalLocks(id),
    enabled: Boolean(id),
  });

  const { data: orgUnitsRaw } = useQuery({
    queryKey: ["organization-units"],
    queryFn: fetchOrganizationUnits,
  });
  const orgUnits = asList(orgUnitsRaw ?? []);
  const { data: measurementUnitsRaw } = useQuery({
    queryKey: ["measurement-units"],
    queryFn: fetchMeasurementUnits,
  });
  const measurementUnits = asList(measurementUnitsRaw ?? []);

  const [form, setForm] = useState<Partial<CreateProjectPayload>>({});
  const [weightTimeInput, setWeightTimeInput] = useState<string | null>(null);
  const [weightError, setWeightError] = useState<string | null>(null);
  const [lockForm, setLockForm] = useState({
    period_start: "",
    period_end: "",
    reason: "",
  });

  const weightsMutation = useMutation({
    mutationFn: (payload: {
      progress_time_weight_override: string | null;
      progress_cost_weight_override: string | null;
    }) => updateProject(id, payload),
    onSuccess: (_data, variables) => {
      setWeightTimeInput(null);
      setWeightError(null);
      toast.success(
        variables.progress_time_weight_override === null
          ? t("projectSettings.progressWeightsRestoreSuccess")
          : t("projectSettings.progressWeightsSaveSuccess"),
      );
      void qc.invalidateQueries({ queryKey: ["project", id] });
      void qc.invalidateQueries({ queryKey: ["progress-snapshot", id] });
    },
    onError: (err: Error) => {
      const msg = err.message || t("projectSettings.progressWeightsSaveError");
      setWeightError(msg);
      toast.error(msg);
    },
  });

  const saveMutation = useMutation({
    mutationFn: (payload: Partial<CreateProjectPayload>) =>
      updateProject(id, payload),
    onSuccess: () => {
      toast.success(t("projectSettings.saveSuccess", "تغییرات ذخیره شد"));
      void qc.invalidateQueries({ queryKey: ["project", id] });
      void qc.invalidateQueries({ queryKey: ["projects"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteProject(id),
    onSuccess: () => {
      toast.success(t("projectSettings.deleteSuccess", "پروژه با موفقیت حذف شد"));
      void qc.invalidateQueries({ queryKey: ["projects"] });
      navigate(`/${PATHS.PROJECT}`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const capabilityMutation = useMutation({
    mutationFn: ({
      capabilityKey,
      enabled,
    }: {
      capabilityKey: string;
      enabled: boolean;
    }) =>
      updateCapability(id, capabilityKey, {
        enabled,
        mode: enabled ? "optional" : "disabled",
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["project-capabilities", id] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const lockMutation = useMutation({
    mutationFn: () => createFiscalLock(id, lockForm),
    onSuccess: () => {
      toast.success(
        t("projectSettings.fiscalLockCreated", "دوره مالی قفل شد"),
      );
      setLockForm({ period_start: "", period_end: "", reason: "" });
      void qc.invalidateQueries({ queryKey: ["project-fiscal-locks", id] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (isLoading) {
    return <LoadingSkeleton rows={6} />;
  }
  if (isError) {
    return <QueryErrorState error={error} onRetry={() => void refetch()} />;
  }
  if (!project) {
    return <EmptyState title={t("common.projectNotFound")} />;
  }

  const protectedLocked = ["active", "suspended", "completed", "archived"].includes(
    project.status,
  );
  const isDraftLike = project.status === "draft" || project.status === "pending_approval";
  const locale = i18n.resolvedLanguage ?? "fa";
  const percentFmt = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 2,
  });
  const hasWeightOverride =
    project.progress_time_weight_override != null &&
    project.progress_cost_weight_override != null;
  const effectiveTimeWeight = hasWeightOverride
    ? Number(project.progress_time_weight_override)
    : 40;
  const effectiveCostWeight = hasWeightOverride
    ? Number(project.progress_cost_weight_override)
    : 60;
  const displayedTimeInput = weightTimeInput ?? String(effectiveTimeWeight);
  const parsedTimeInput =
    displayedTimeInput.trim() === "" ? NaN : Number(displayedTimeInput);
  const isWeightInputValid =
    Number.isFinite(parsedTimeInput) && parsedTimeInput >= 0 && parsedTimeInput <= 100;
  const derivedCostDisplay = isWeightInputValid
    ? (100 - Number(parsedTimeInput.toFixed(2))).toFixed(2)
    : "—";
  const previewTimePct = isWeightInputValid ? parsedTimeInput : effectiveTimeWeight;
  const previewCostPct = isWeightInputValid ? 100 - parsedTimeInput : effectiveCostWeight;

  const contractRefParts: string[] = [];
  if (project.contract_number?.trim()) {
    contractRefParts.push(
      t("progress.reconciliation.contractNumber", { value: project.contract_number.trim() }),
    );
  }
  if (project.contract_type?.trim()) {
    contractRefParts.push(
      t("progress.reconciliation.contractType", { value: project.contract_type.trim() }),
    );
  }
  const contractRefSummary = contractRefParts.join(" · ");

  const values = {
    project_name: form.project_name ?? project.project_name,
    project_code: form.project_code ?? project.project_code,
    employer: form.employer ?? project.employer,
    contractor: form.contractor ?? project.contractor ?? "",
    contractor_ref: form.contractor_ref ?? project.contractor_ref ?? "",
    consultant: form.consultant ?? project.consultant ?? "",
    location: form.location ?? project.location ?? "",
    contract_type: form.contract_type ?? project.contract_type ?? "",
    contract_number: form.contract_number ?? project.contract_number ?? "",
    purpose: form.purpose ?? project.purpose ?? "",
    scope_description: form.scope_description ?? project.scope_description ?? "",
    main_deliverables: form.main_deliverables ?? project.main_deliverables ?? "",
    start_date: form.start_date ?? project.start_date ?? "",
    planned_finish_date:
      form.planned_finish_date ?? project.planned_finish_date ?? "",
    contract_amount: form.contract_amount ?? project.contract_amount ?? "",
    currency: (form.currency ?? project.currency ?? "IRR") as ProjectCurrency,
    owning_unit: form.owning_unit ?? project.owning_unit ?? "",
    measurement_unit:
      form.measurement_unit !== undefined
        ? form.measurement_unit
        : (project.measurement_unit ?? null),
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    saveMutation.mutate({
      project_name: values.project_name,
      ...(protectedLocked
        ? {}
        : {
            employer: values.employer,
            start_date: values.start_date || undefined,
            planned_finish_date: values.planned_finish_date || undefined,
            contract_amount: values.contract_amount || undefined,
            scope_description: values.scope_description || undefined,
          }),
      purpose: values.purpose || undefined,
      main_deliverables: values.main_deliverables || undefined,
      contract_number: values.contract_number || undefined,
      contractor: values.contractor || undefined,
      contractor_ref: values.contractor_ref || null,
      consultant: values.consultant || undefined,
      location: values.location || undefined,
      contract_type: values.contract_type || undefined,
      currency: values.currency,
      owning_unit: values.owning_unit || null,
      measurement_unit: values.measurement_unit || null,
    });
  };

  const lockedBadgeLabel = isFa ? "محافظت‌شده" : "Protected";

  return (
    <div className="space-y-6">
      <Breadcrumb
        items={[
          { label: t("project.title", "پروژه‌ها"), href: `/${PATHS.PROJECT}` },
          {
            label: project.project_name,
            href: `/${PATHS.PROJECT}/${id}/${PATHS.PROJECT_OVERVIEW}`,
          },
          { label: t("projectSettings.title", "تنظیمات") },
        ]}
      />

      {/* Editorial Page Header (matches project-overview & department pages) */}
      <header className="velora-surface overflow-hidden">
        <div
          className="h-1 w-full bg-gradient-to-l from-brand-600 via-brand-500 to-safety-500"
          aria-hidden="true"
        />
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex min-w-0 items-start gap-3.5">
            <span
              className="grid size-11 shrink-0 place-items-center rounded-2xl border border-brand-200/80 bg-brand-50 text-brand-700 shadow-2xs dark:border-brand-800/60 dark:bg-brand-950/60 dark:text-brand-300"
              aria-hidden="true"
            >
              <Settings className="size-5" />
            </span>
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                  {t("projectSettings.title", "تنظیمات پروژه")}
                </h1>
                <Badge
                  variant={projectStatusBadge[project.status] ?? "neutral"}
                  label={t(projectStatusI18nKey[project.status] ?? project.status)}
                />
                {!canEdit && !canEditProgressWeights ? (
                  <Badge
                    variant="neutral"
                    label={t("projectSettings.readOnly", "نمایش فقط خواندنی")}
                  />
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground/85">{project.project_name}</span>
                {project.project_code ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <bdi className="rounded-md border border-border/70 bg-muted/60 px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                      {project.project_code}
                    </bdi>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <ProductTourButton onClick={startTour} />
            {canManageMembers ? (
              <Link
                to={`/${PATHS.PROJECT}/${id}/${PATHS.PROJECT_SETTINGS}/${PATHS.PROJECT_MEMBERS}`}
                className={buttonVariants({
                  variant: "outline",
                  size: "sm",
                  className: "min-h-10 gap-1.5 rounded-xl px-3.5",
                })}
              >
                <Users className="size-4" aria-hidden="true" />
                {t("nav.projectMembers", "اعضای پروژه")}
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      {project.can_edit_manager_for_restore ||
      project.status_undo_remediation?.can_edit_manager ? (
        <ProjectArchiveRestoreManager project={project} />
      ) : null}

      {/* Main Project Settings Form */}
      <form
        onSubmit={handleSubmit}
        data-tour="project-settings-form"
        className="space-y-6"
      >
        {/* Card 1: Project Identity & Scope */}
        <section className="velora-surface overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-muted/20 px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-brand-200/80 bg-brand-50 text-brand-700 dark:border-brand-800/60 dark:bg-brand-950/50 dark:text-brand-300">
                <Building2 className="size-4" aria-hidden="true" />
              </span>
              <div className="space-y-0.5">
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  {isFa ? "مشخصات عمومی و محدوده پروژه" : "General Profile & Scope"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {isFa
                    ? "اطلاعات هویتی، ساختار مالکیت سازمانی، موقعیت و محدوده اجرایی پروژه"
                    : "Project identity, owning organizational unit, location, and execution scope"}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-5 p-5 sm:p-6">
            {protectedLocked ? (
              <div className="flex items-start gap-2.5 rounded-xl border border-info-300/60 bg-info-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-info-900 dark:border-info-500/35 dark:bg-info-950/30 dark:text-info-200">
                <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{t("project.protectedFieldHint")}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="input-projectName">
                  {t("projectSettings.projectName", "نام پروژه")}
                </Label>
                <Input
                  id="input-projectName"
                  value={values.project_name}
                  disabled={!canEdit}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, project_name: e.target.value }))
                  }
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="input-projectCode">
                  {t("projectSettings.projectCode", "کد پروژه")}
                </Label>
                <Input
                  id="input-projectCode"
                  dir="ltr"
                  className="font-mono text-muted-foreground"
                  value={values.project_code}
                  disabled
                  readOnly
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="input-employer">
                    {t("projectSettings.employer", "کارفرما")}
                  </Label>
                  {protectedLocked ? (
                    <ProtectedFieldBadge label={lockedBadgeLabel} />
                  ) : null}
                </div>
                <Input
                  id="input-employer"
                  value={values.employer}
                  disabled={!canEdit || protectedLocked}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, employer: e.target.value }))
                  }
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="input-location">
                  {t("projectSettings.location", "موقعیت")}
                </Label>
                <Input
                  id="input-location"
                  value={values.location}
                  disabled={!canEdit}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, location: e.target.value }))
                  }
                />
              </div>

              <Select
                name="owning_unit"
                id="input-owning-unit"
                label={t("centralData.owningUnit", "واحد سازمانی مالک")}
                value={values.owning_unit || NONE_VALUE}
                disabled={!canEdit}
                options={[
                  { value: NONE_VALUE, label: "—" },
                  ...orgUnits.map((u) => ({
                    value: u.id,
                    label: `${u.code} — ${u.name}`,
                  })),
                ]}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    owning_unit: e.target.value === NONE_VALUE ? null : e.target.value,
                  }))
                }
              />

              <Select
                name="measurement_unit"
                id="input-measurement-unit"
                data-testid="settings-measurement-unit"
                label={t("centralData.measurementUnit", "واحد اندازه‌گیری")}
                value={values.measurement_unit || NONE_VALUE}
                disabled={!canEdit}
                options={[
                  { value: NONE_VALUE, label: t("projectWizard.notSelected", "انتخاب نشده") },
                  ...measurementUnits.map((u) => ({
                    value: u.id,
                    label: `${u.unit_name} (${u.unit_symbol})`,
                  })),
                ]}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    measurement_unit: e.target.value === NONE_VALUE ? null : e.target.value,
                  }))
                }
              />

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="input-purpose">
                  {t("project.purpose", "هدف پروژه")}
                </Label>
                <Input
                  id="input-purpose"
                  data-testid="settings-purpose"
                  value={values.purpose}
                  disabled={!canEdit}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, purpose: e.target.value }))
                  }
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="input-scope">
                    {t("project.scope", "شرح محدوده")}
                  </Label>
                  {protectedLocked ? (
                    <ProtectedFieldBadge label={lockedBadgeLabel} />
                  ) : null}
                </div>
                <Input
                  id="input-scope"
                  data-testid="settings-scope"
                  value={values.scope_description}
                  disabled={!canEdit || protectedLocked}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, scope_description: e.target.value }))
                  }
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="input-deliverables">
                  {t("project.deliverables", "خروجی‌های اصلی")}
                </Label>
                <Input
                  id="input-deliverables"
                  data-testid="settings-deliverables"
                  value={values.main_deliverables}
                  disabled={!canEdit}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, main_deliverables: e.target.value }))
                  }
                />
              </div>
            </div>
          </div>
        </section>

        {/* Card 2: Contract, Parties & Schedule */}
        <section className="velora-surface overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-muted/20 px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-safety-200/80 bg-safety-50 text-safety-700 dark:border-safety-700/50 dark:bg-safety-950/50 dark:text-safety-300">
                <FileText className="size-4" aria-hidden="true" />
              </span>
              <div className="space-y-0.5">
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  {isFa ? "مشخصات قرارداد و طرفین اجرا" : "Contract & Execution Parties"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {isFa
                    ? "شماره و مبلغ قرارداد، واحد پول، پیمانکار، مشاور و بازه زمانی پروژه"
                    : "Contract identifier, value, currency, contractor, consultant, and baseline dates"}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-5 p-5 sm:p-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="input-contract-number">
                  {t("project.contractNumber", "شماره قرارداد")}
                </Label>
                <Input
                  id="input-contract-number"
                  data-testid="settings-contract-number"
                  value={values.contract_number}
                  disabled={!canEdit}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, contract_number: e.target.value }))
                  }
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="input-contract-amount">
                    {t("project.amount", "مبلغ قرارداد")}
                  </Label>
                  {protectedLocked ? (
                    <ProtectedFieldBadge label={lockedBadgeLabel} />
                  ) : null}
                </div>
                <Input
                  id="input-contract-amount"
                  data-testid="settings-contract-amount"
                  dir="ltr"
                  className="font-mono tabular-nums"
                  value={values.contract_amount}
                  disabled={!canEdit || protectedLocked}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, contract_amount: e.target.value }))
                  }
                />
              </div>

              <Select
                name="currency"
                id="input-currency"
                label={t("projectSettings.currency", "واحد پول")}
                value={values.currency}
                disabled={!canEdit}
                options={[
                  {
                    value: "IRR",
                    label: t("projectSettings.currencyIrr", "ریال (IRR)"),
                  },
                  {
                    value: "IRT",
                    label: t("projectSettings.currencyIrt", "تومان (IRT)"),
                  },
                ]}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    currency: e.target.value as ProjectCurrency,
                  }))
                }
              />

              <div className="space-y-1.5">
                <Label htmlFor="input-consultant">
                  {t("projectSettings.consultant", "مشاور")}
                </Label>
                <Input
                  id="input-consultant"
                  value={values.consultant}
                  disabled={!canEdit}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, consultant: e.target.value }))
                  }
                />
              </div>

              <div className="sm:col-span-2">
                <ContractorSelect
                  projectId={id}
                  name="contractor"
                  id="input-contractor"
                  label={t("projectSettings.contractor", "پیمانکار")}
                  value={values.contractor_ref || ""}
                  disabled={!canEdit}
                  onChange={(next) =>
                    setForm((f) => ({ ...f, contractor_ref: next, contractor: "" }))
                  }
                />
              </div>

              {isDraftLike ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="input-start-date">
                      {t("project.startDate", "تاریخ شروع")}
                    </Label>
                    <Input
                      id="input-start-date"
                      data-testid="settings-start-date"
                      type="date"
                      dir="ltr"
                      value={values.start_date}
                      disabled={!canEdit}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, start_date: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="input-finish-date">
                      {t("project.finish", "تاریخ پایان")}
                    </Label>
                    <Input
                      id="input-finish-date"
                      data-testid="settings-finish-date"
                      type="date"
                      dir="ltr"
                      value={values.planned_finish_date}
                      disabled={!canEdit}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          planned_finish_date: e.target.value,
                        }))
                      }
                    />
                  </div>
                </>
              ) : null}
            </div>
          </div>

          {canEdit ? (
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border/70 bg-muted/20 px-5 py-3.5 sm:px-6">
              <Button
                type="submit"
                loading={saveMutation.isPending}
                className="gap-2"
              >
                <Save className="size-4" aria-hidden="true" />
                {t("projectSettings.save", "ذخیره")}
              </Button>
            </div>
          ) : null}
        </section>
      </form>

      {/* Card 3: Protected Field Change Requests */}
      {protectedLocked ? <ProjectChangeRequestPanel projectId={id} /> : null}

      {/* Card 4: Progress Calculation Weights */}
      <section
        className="velora-surface overflow-hidden"
        aria-labelledby="project-settings-progress-weights-title"
        data-testid="project-settings-progress-weights"
        data-tour="project-settings-weights"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-muted/20 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-info-200/80 bg-info-50 text-info-700 dark:border-info-700/50 dark:bg-info-950/50 dark:text-info-300">
              <Scale className="size-4" aria-hidden="true" />
            </span>
            <div className="space-y-0.5">
              <h2
                id="project-settings-progress-weights-title"
                className="text-base font-semibold tracking-tight text-foreground"
              >
                {t("projectSettings.progressWeightsTitle")}
              </h2>
              <p className="text-xs text-muted-foreground">
                {t("projectSettings.progressWeightsHint")}
              </p>
            </div>
          </div>
          <span
            data-testid="settings-weight-origin"
            className="inline-flex items-center rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground shadow-2xs"
          >
            {hasWeightOverride
              ? t("progress.reconciliation.weightOrigin.contractOverride")
              : t("progress.reconciliation.weightOrigin.default")}
          </span>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          <div className="space-y-3 rounded-xl border border-border/75 bg-muted/20 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-foreground">
                {t("projectSettings.progressWeightsCurrent", {
                  time: percentFmt.format(effectiveTimeWeight / 100),
                  cost: percentFmt.format(effectiveCostWeight / 100),
                })}
              </span>
              <span
                className="text-xs text-muted-foreground"
                data-testid="settings-weight-contract-ref"
              >
                {t("projectSettings.progressWeightsContractRef")}:{" "}
                <strong className="font-medium text-foreground/85">
                  {contractRefSummary || t("projectSettings.progressWeightsNoContractRef")}
                </strong>
              </span>
            </div>

            {/* Visual split bar */}
            <div
              className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
              aria-hidden="true"
            >
              <div
                className="bg-brand-600 transition-all duration-200 dark:bg-brand-500"
                style={{ width: `${Math.max(0, Math.min(100, previewTimePct))}%` }}
              />
              <div
                className="bg-safety-500 transition-all duration-200"
                style={{ width: `${Math.max(0, Math.min(100, previewCostPct))}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-brand-600 dark:bg-brand-500" aria-hidden="true" />
                {isFa ? "ضریب زمان" : "Time weight"}: {percentFmt.format(previewTimePct / 100)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-safety-500" aria-hidden="true" />
                {isFa ? "ضریب هزینه" : "Cost weight"}: {percentFmt.format(previewCostPct / 100)}
              </span>
            </div>
          </div>

          {canEditProgressWeights ? (
            <form
              className="space-y-4"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if (!isWeightInputValid) {
                  setWeightError(t("projectSettings.progressWeightsInvalid"));
                  return;
                }
                const timeRounded = Number(parsedTimeInput.toFixed(2));
                const costRounded = Number((100 - timeRounded).toFixed(2));
                if (
                  timeRounded < 0 ||
                  timeRounded > 100 ||
                  costRounded < 0 ||
                  costRounded > 100 ||
                  Math.abs(timeRounded + costRounded - 100) > 1e-6
                ) {
                  setWeightError(t("projectSettings.progressWeightsInvalid"));
                  return;
                }
                setWeightError(null);
                weightsMutation.mutate({
                  progress_time_weight_override: timeRounded.toFixed(2),
                  progress_cost_weight_override: costRounded.toFixed(2),
                });
              }}
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="input-progress-time-weight">
                    {t("projectSettings.progressWeightsTimeLabel")}
                  </Label>
                  <Input
                    id="input-progress-time-weight"
                    data-testid="settings-time-weight-input"
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    dir="ltr"
                    className="font-mono tabular-nums"
                    value={displayedTimeInput}
                    disabled={weightsMutation.isPending}
                    onChange={(e) => {
                      setWeightError(null);
                      setWeightTimeInput(e.target.value);
                    }}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="input-progress-cost-weight">
                    {t("projectSettings.progressWeightsCostLabel")}
                  </Label>
                  <Input
                    id="input-progress-cost-weight"
                    data-testid="settings-cost-weight-display"
                    dir="ltr"
                    className="font-mono tabular-nums text-muted-foreground"
                    value={derivedCostDisplay}
                    disabled
                    readOnly
                  />
                </div>
              </div>

              {weightError ? (
                <p
                  role="alert"
                  data-testid="settings-weight-error"
                  className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2 text-xs font-medium text-destructive"
                >
                  {weightError}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border/60 pt-4">
                <Button
                  type="button"
                  variant="secondary"
                  data-testid="settings-restore-weights-btn"
                  className="gap-1.5"
                  disabled={weightsMutation.isPending || !hasWeightOverride}
                  onClick={() => {
                    setWeightError(null);
                    weightsMutation.mutate({
                      progress_time_weight_override: null,
                      progress_cost_weight_override: null,
                    });
                  }}
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  {t("projectSettings.progressWeightsRestore")}
                </Button>
                <Button
                  type="submit"
                  data-testid="settings-save-weights-btn"
                  loading={weightsMutation.isPending}
                  className="gap-1.5"
                >
                  <Save className="size-4" aria-hidden="true" />
                  {t("projectSettings.progressWeightsSave")}
                </Button>
              </div>
            </form>
          ) : (
            <p
              className="rounded-xl border border-border/70 bg-muted/20 px-3.5 py-2.5 text-xs text-muted-foreground"
              data-testid="settings-weights-readonly"
            >
              {t("projectSettings.progressWeightsReadOnly")}
            </p>
          )}
        </div>
      </section>

      {/* Card 5: Project Capabilities */}
      <section
        data-tour="project-settings-capabilities"
        className="velora-surface overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-muted/20 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-success-200/80 bg-success-50 text-success-700 dark:border-success-700/50 dark:bg-success-950/50 dark:text-success-300">
              <Layers className="size-4" aria-hidden="true" />
            </span>
            <div className="space-y-0.5">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                {t("projectSettings.capabilities", "قابلیت‌ها")}
              </h2>
              <p className="text-xs text-muted-foreground">
                {t(
                  "projectSettings.capabilitiesHint",
                  "غیرفعال‌سازی یک قابلیت، تاریخچه را حذف نمی‌کند؛ فقط ایجاد/ویرایش جدید را مسدود می‌کند.",
                )}
              </p>
            </div>
          </div>
          {capabilities.length > 0 ? (
            <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground tabular-nums">
              {capabilities.filter((c) => c.enabled).length.toLocaleString(locale)} /{" "}
              {capabilities.length.toLocaleString(locale)}
            </span>
          ) : null}
        </div>

        <div className="p-5 sm:p-6">
          {capsLoading ? (
            <LoadingSkeleton rows={3} />
          ) : capabilities.length === 0 ? (
            <EmptyState
              title={t("projectSettings.capabilitiesEmpty", "قابلیتی تعریف نشده است")}
              className="py-6"
            />
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {capabilities.map((cap) => {
                const localized = CAPABILITY_LABELS[cap.capability_key];
                const title = localized
                  ? isFa
                    ? localized.fa
                    : localized.en
                  : cap.capability_key;
                return (
                  <li
                    key={cap.capability_key}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/15 px-4 py-3 transition-colors hover:border-brand-300/70 dark:hover:border-brand-700/60"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate text-sm font-medium text-foreground">
                        {title}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground" dir="ltr">
                        {cap.capability_key}
                      </p>
                    </div>
                    <ToggleSwitch
                      name={`cap-${cap.capability_key}`}
                      checked={cap.enabled}
                      disabled={!canEdit || capabilityMutation.isPending}
                      onChange={(e) => {
                        capabilityMutation.mutate({
                          capabilityKey: cap.capability_key,
                          enabled: Boolean(e.target.checked),
                        });
                      }}
                      label={
                        cap.enabled
                          ? t("common.enabled", "فعال")
                          : t("common.disabled", "غیرفعال")
                      }
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Card 6: Fiscal Period Locks */}
      <section
        data-tour="project-settings-fiscal-locks"
        className="velora-surface overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-muted/20 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-warning-200/80 bg-warning-50 text-warning-800 dark:border-warning-700/50 dark:bg-warning-950/50 dark:text-warning-300">
              <CalendarClock className="size-4" aria-hidden="true" />
            </span>
            <div className="space-y-0.5">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                {t("projectSettings.fiscalLock", "قفل دوره مالی")}
              </h2>
              <p className="text-xs text-muted-foreground">
                {isFa
                  ? "مسدودسازی ثبت یا ویرایش تراکنش‌های مالی در بازه‌های بسته‌شده"
                  : "Prevent new financial entries or edits within closed fiscal periods"}
              </p>
            </div>
          </div>
          {fiscalLocks.length > 0 ? (
            <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground tabular-nums">
              {fiscalLocks.length.toLocaleString(locale)}
            </span>
          ) : null}
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          {locksLoading ? (
            <LoadingSkeleton rows={2} />
          ) : fiscalLocks.length > 0 ? (
            <ul className="space-y-2">
              {fiscalLocks.map((lock) => (
                <li
                  key={lock.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/75 bg-muted/15 px-4 py-3 text-sm"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Lock className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    <span className="font-medium tabular-nums text-foreground">
                      <bdi>{formatDisplayDate(lock.period_start)}</bdi>
                      <span className="mx-1.5 text-muted-foreground">←</span>
                      <bdi>{formatDisplayDate(lock.period_end)}</bdi>
                    </span>
                    {lock.reason ? (
                      <span className="text-xs text-muted-foreground">
                        — {lock.reason}
                      </span>
                    ) : null}
                  </div>
                  <Badge
                    variant={lock.is_active === false ? "neutral" : "warning"}
                    label={
                      lock.is_active === false
                        ? t("common.inactive", "غیرفعال")
                        : t("common.active", "فعال")
                    }
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed border-border/80 bg-muted/15 px-4 py-3 text-xs text-muted-foreground">
              {isFa
                ? "هنوز هیچ دوره مالی برای این پروژه قفل نشده است."
                : "No fiscal period locks have been created for this project yet."}
            </p>
          )}

          {canEdit ? (
            <form
              className="space-y-4 border-t border-border/60 pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (
                  !lockForm.period_start ||
                  !lockForm.period_end ||
                  !lockForm.reason.trim()
                ) {
                  toast.error(
                    t(
                      "projectSettings.fiscalLockRequired",
                      "تاریخ شروع، پایان و دلیل الزامی است",
                    ),
                  );
                  return;
                }
                lockMutation.mutate();
              }}
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="input-periodStart">
                    {t("projectSettings.periodStart", "شروع دوره")}
                  </Label>
                  <Input
                    id="input-periodStart"
                    type="date"
                    dir="ltr"
                    value={lockForm.period_start}
                    onChange={(e) =>
                      setLockForm((f) => ({ ...f, period_start: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="input-periodEnd">
                    {t("projectSettings.periodEnd", "پایان دوره")}
                  </Label>
                  <Input
                    id="input-periodEnd"
                    type="date"
                    dir="ltr"
                    value={lockForm.period_end}
                    onChange={(e) =>
                      setLockForm((f) => ({ ...f, period_end: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="input-lockReason">
                    {t("projectSettings.lockReason", "دلیل")}
                  </Label>
                  <Input
                    id="input-lockReason"
                    value={lockForm.reason}
                    placeholder={
                      isFa
                        ? "مثال: بستن حساب‌های سه‌ماهه اول سال مالی"
                        : "e.g., Closing Q1 financial accounts"
                    }
                    onChange={(e) =>
                      setLockForm((f) => ({ ...f, reason: e.target.value }))
                    }
                    required
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <Button
                  type="submit"
                  loading={lockMutation.isPending}
                  className="gap-2"
                >
                  <Lock className="size-4" aria-hidden="true" />
                  {t("projectSettings.createFiscalLock", "قفل کردن دوره")}
                </Button>
              </div>
            </form>
          ) : null}
        </div>
      </section>

      {/* Card 7: Danger Zone (Isolated from Save) */}
      {canEdit ? (
        <section className="velora-surface overflow-hidden border-destructive/35">
          <div className="flex items-center gap-3 border-b border-destructive/20 bg-destructive/5 px-5 py-4 sm:px-6">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-destructive/30 bg-destructive/10 text-destructive">
              <ShieldAlert className="size-4" aria-hidden="true" />
            </span>
            <div className="space-y-0.5">
              <h2 className="text-base font-semibold tracking-tight text-destructive">
                {isFa ? "منطقه خطر" : "Danger Zone"}
              </h2>
              <p className="text-xs text-muted-foreground">
                {isFa
                  ? "عملیات غیرقابل بازگشت روی پروژه — با دقت اقدام کنید."
                  : "Irreversible project actions — proceed with caution."}
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex items-start gap-2.5 text-sm">
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <div className="space-y-0.5">
                <p className="font-semibold text-foreground">
                  {t("projectSettings.delete", "حذف پروژه")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {isFa
                    ? "با حذف این پروژه، دسترسی کاربران به پروژه و داده‌های آن قطع می‌شود."
                    : "Deleting this project removes access to the project and its workspace data."}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="danger"
              loading={deleteMutation.isPending}
              className="shrink-0 gap-2"
              onClick={() => {
                if (
                  window.confirm(
                    t(
                      "projectSettings.deleteConfirm",
                      "آیا از حذف این پروژه و تمامی داده‌های مربوط به آن اطمینان دارید؟",
                    ),
                  )
                ) {
                  deleteMutation.mutate();
                }
              }}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              {t("projectSettings.delete", "حذف پروژه")}
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}

export default function ProjectSettingsPage() {
  const { projectId = "" } = useParams();

  return (
    <main className="page-main page-shell max-w-5xl px-4 py-6 sm:px-6">
      <ProjectProvider projectId={projectId}>
        <ProjectSettingsContent />
      </ProjectProvider>
    </main>
  );
}
