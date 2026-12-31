import { useId, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Check,
  ChevronsUpDown,
  MessageSquare,
  Pencil,
  Search,
  Trash2,
  UserX,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/app/contexts/auth-context";
import {
  createCommunicationPlan,
  deleteCommunicationPlan,
  updateCommunicationPlan,
  type CommunicationPlanRow,
  type StakeholderRow,
} from "@/app/lib/api/central-data";
import { isRTL } from "@/app/lib/i18n";
import { cn } from "@/app/lib/utils";
import { Field, Input } from "@/components/form";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadingSkeleton } from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fieldStyles } from "@/components/ui/field-styles";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useToast } from "@/components/ui/toast";
import { formatRoleLabel, normalizeRoleClientKey } from "./stakeholder-roles";

export interface CommunicationPlansSectionProps {
  projectId: string;
  plans: CommunicationPlanRow[];
  plansLoading?: boolean;
  plansError?: boolean;
  plansErrorObj?: unknown;
  onRetryPlans?: () => void;
  activeStakeholders: StakeholderRow[];
  stakeholdersLoading?: boolean;
  stakeholdersError?: boolean;
  onRetryStakeholders?: () => void;
  canEdit: boolean;
}

interface ActiveStakeholderSelectProps {
  activeStakeholders: StakeholderRow[];
  value: string;
  onChange: (stakeholderId: string) => void;
  historicalStakeholderName?: string | null;
  disabled?: boolean;
  loading?: boolean;
  loadError?: boolean;
  onRetryLoad?: () => void;
  testId: string;
  fieldClassName?: string;
}

function ActiveStakeholderSelect({
  activeStakeholders,
  value,
  onChange,
  historicalStakeholderName,
  disabled,
  loading,
  loadError,
  onRetryLoad,
  testId,
  fieldClassName,
}: ActiveStakeholderSelectProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const triggerId = useId();
  const listboxId = useId();

  const options = useMemo(
    () =>
      activeStakeholders.map((s) => ({
        id: s.id,
        label: `${s.name}${s.role ? ` (${formatRoleLabel(s.role, t)})` : ""}`,
        searchText: normalizeRoleClientKey(`${s.name} ${s.organization_name ?? ""}`),
      })),
    [activeStakeholders, t],
  );

  const selectedActive = useMemo(
    () => options.find((o) => o.id === value),
    [options, value],
  );

  const isHistorical = Boolean(value && !selectedActive);

  const filtered = useMemo(() => {
    const q = normalizeRoleClientKey(search);
    if (!q) return options;
    return options.filter((o) => o.searchText.includes(q));
  }, [options, search]);

  const displayLabel = selectedActive
    ? selectedActive.label
    : isHistorical
      ? (historicalStakeholderName || t("stakeholderRegister.planHistoricalStakeholder", "ذی‌نفع تاریخی (غیرفعال یا حذف‌شده)"))
      : "";

  return (
    <Field
      name={`${testId}_field`}
      label={t("stakeholderRegister.planStakeholderSelect", "ذی‌نفع فعال مرتبط (اختیاری)")}
      htmlFor={triggerId}
      className={fieldClassName}
    >
      {() => (
        <div className="space-y-1.5">
          <Popover
            open={open}
            onOpenChange={(next) => {
              setOpen(next);
              if (!next) setSearch("");
            }}
          >
            <div className="flex items-center gap-1.5">
              <PopoverTrigger asChild>
                <button
                  id={triggerId}
                  type="button"
                  role="combobox"
                  aria-expanded={open}
                  aria-controls={listboxId}
                  disabled={disabled}
                  data-testid={testId}
                  className={cn(
                    fieldStyles,
                    "flex h-9 max-sm:h-11 w-full flex-1 items-center justify-between gap-2 text-start text-foreground hover:bg-muted/30",
                  )}
                >
                  <span className={cn("truncate", !displayLabel && "text-muted-foreground")}>
                    {displayLabel ||
                      t("stakeholderRegister.planStakeholderNone", "بدون ذی‌نفع متصل (مخاطب آزاد)")}
                  </span>
                  <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </PopoverTrigger>
              {value && !disabled ? (
                <button
                  type="button"
                  aria-label={t("stakeholderRegister.planStakeholderNone", "بدون ذی‌نفع متصل (مخاطب آزاد)")}
                  data-testid={`${testId}-clear-inline`}
                  onClick={() => onChange("")}
                  className={cn(
                    fieldStyles,
                    "inline-flex size-9 max-sm:size-11 shrink-0 items-center justify-center p-0 text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <PopoverContent
              dir={isRTL() ? "rtl" : "ltr"}
              align={isRTL() ? "end" : "start"}
              className="w-[var(--radix-popover-trigger-width)] min-w-64 p-2"
            >
              <div className="relative mb-2">
                <Search
                  className="pointer-events-none absolute top-1/2 start-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t(
                    "stakeholderRegister.planStakeholderSearchPlaceholder",
                    "جست‌وجوی ذی‌نفع فعال پروژه…",
                  )}
                  data-testid={`${testId}-search`}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="ps-8"
                />
              </div>
              <ul
                id={listboxId}
                role="listbox"
                aria-label={t("stakeholderRegister.planStakeholderSelect", "ذی‌نفع فعال مرتبط (اختیاری)")}
                className="max-h-56 space-y-0.5 overflow-y-auto"
              >
                <li>
                  <button
                    type="button"
                    role="option"
                    aria-selected={!value}
                    data-testid={`${testId}-none`}
                    onClick={() => {
                      onChange("");
                      setOpen(false);
                    }}
                    className={cn(
                      "flex min-h-9 w-full items-center justify-between rounded-md px-2.5 py-1.5 text-start text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                      !value && "bg-muted font-medium",
                    )}
                  >
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <UserX className="size-3.5" aria-hidden="true" />
                      {t("stakeholderRegister.planStakeholderNone", "بدون ذی‌نفع متصل (مخاطب آزاد)")}
                    </span>
                    {!value ? <Check className="size-4 text-primary" aria-hidden="true" /> : null}
                  </button>
                </li>
                {filtered.map((opt) => {
                  const selected = opt.id === value;
                  return (
                    <li key={opt.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={selected}
                        data-testid={`${testId}-option-${opt.id}`}
                        onClick={() => {
                          onChange(opt.id);
                          setOpen(false);
                        }}
                        className={cn(
                          "flex min-h-9 w-full items-center justify-between rounded-md px-2.5 py-1.5 text-start text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                          selected && "bg-primary/10 font-medium text-primary",
                        )}
                      >
                        <span className="truncate">{opt.label}</span>
                        {selected ? <Check className="size-4 shrink-0" aria-hidden="true" /> : null}
                      </button>
                    </li>
                  );
                })}
                {loadError ? (
                  <li className="space-y-2 px-2.5 py-2.5 text-center text-xs text-destructive">
                    <p>
                      {t(
                        "stakeholderRegister.activeStakeholdersLoadError",
                        "بارگذاری فهرست ذی‌نفعان فعال ناموفق بود.",
                      )}
                    </p>
                    {onRetryLoad ? (
                      <Button type="button" variant="outline" size="xs" onClick={onRetryLoad}>
                        {t("common.retry", "تلاش مجدد")}
                      </Button>
                    ) : null}
                  </li>
                ) : loading && options.length === 0 ? (
                  <li className="px-2.5 py-3 text-center text-xs text-muted-foreground">
                    {t("common.loading", "در حال بارگذاری…")}
                  </li>
                ) : filtered.length === 0 ? (
                  <li className="px-2.5 py-3 text-center text-xs text-muted-foreground">
                    {t("stakeholderRegister.planStakeholderNoMatches", "ذی‌نفع فعالی با این نام یافت نشد.")}
                  </li>
                ) : null}
              </ul>
            </PopoverContent>
          </Popover>

          {loadError ? (
            <div
              role="alert"
              data-testid={`${testId}-load-error`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-2.5 py-1.5 text-xs text-destructive"
            >
              <span className="flex items-center gap-1.5">
                <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {t(
                    "stakeholderRegister.activeStakeholdersLoadError",
                    "بارگذاری فهرست ذی‌نفعان فعال ناموفق بود.",
                  )}
                </span>
              </span>
              {onRetryLoad ? (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  data-testid={`${testId}-retry`}
                  onClick={onRetryLoad}
                >
                  {t("common.retry", "تلاش مجدد")}
                </Button>
              ) : null}
            </div>
          ) : null}

          {isHistorical ? (
            <Badge
              variant="warning"
              size="sm"
              label={t(
                "stakeholderRegister.planHistoricalStakeholder",
                "ذی‌نفع تاریخی (غیرفعال یا حذف‌شده)",
              )}
            />
          ) : null}
        </div>
      )}
    </Field>
  );
}

type PlanErrors = Partial<Record<"audience" | "frequency" | "message", string>>;

interface PlanFormFieldsProps {
  idPrefix: string;
  initial?: CommunicationPlanRow;
  activeStakeholders: StakeholderRow[];
  stakeholdersLoading?: boolean;
  stakeholdersError?: boolean;
  onRetryStakeholders?: () => void;
  pending: boolean;
  submitLabel: string;
  submitTestId: string;
  selectTestId: string;
  onCancel?: () => void;
  onSubmit: (payload: {
    audience: string;
    message: string;
    frequency: string;
    channel_type: string;
    stakeholderChanged: boolean;
    stakeholder: string | null;
  }) => void;
}

function PlanFormFields({
  idPrefix,
  initial,
  activeStakeholders,
  stakeholdersLoading,
  stakeholdersError,
  onRetryStakeholders,
  pending,
  submitLabel,
  submitTestId,
  selectTestId,
  onCancel,
  onSubmit,
}: PlanFormFieldsProps) {
  const { t } = useTranslation();
  const audienceRef = useRef<HTMLInputElement>(null);
  const frequencyRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLInputElement>(null);

  const initialStakeholder = initial?.stakeholder ?? "";
  const [audience, setAudience] = useState(initial?.audience ?? "");
  const [frequency, setFrequency] = useState(initial?.frequency ?? "");
  const [message, setMessage] = useState(initial?.message ?? "");
  const [channel, setChannel] = useState(initial?.channel_type ?? "");
  const [stakeholderId, setStakeholderId] = useState(initialStakeholder);
  const [errors, setErrors] = useState<PlanErrors>({});

  const clearError = (key: keyof PlanErrors) => {
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;

    const requiredMsg = t("stakeholderRegister.planRequiredField", "تکمیل این فیلد الزامی است.");
    const nextErrors: PlanErrors = {};
    let firstInvalid: HTMLInputElement | null = null;

    if (!audience.trim()) {
      nextErrors.audience = requiredMsg;
      firstInvalid ??= audienceRef.current;
    }
    if (!frequency.trim()) {
      nextErrors.frequency = requiredMsg;
      firstInvalid ??= frequencyRef.current;
    }
    if (!message.trim()) {
      nextErrors.message = requiredMsg;
      firstInvalid ??= messageRef.current;
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      firstInvalid?.focus();
      return;
    }

    onSubmit({
      audience: audience.trim(),
      message: message.trim(),
      frequency: frequency.trim(),
      channel_type: channel.trim(),
      stakeholderChanged: stakeholderId !== initialStakeholder,
      stakeholder: stakeholderId || null,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="grid grid-cols-1 gap-3 sm:grid-cols-2"
      data-testid={initial ? "plan-edit-form" : "plan-create-form"}
    >
      <Field
        name={`${idPrefix}_audience`}
        label={t("collab.planAudience", "مخاطب")}
        required
        htmlFor={`${idPrefix}-audience`}
        error={errors.audience}
      >
        {({ errorId }) => (
          <Input
            ref={audienceRef}
            id={`${idPrefix}-audience`}
            name="audience"
            required
            aria-invalid={Boolean(errors.audience) || undefined}
            aria-describedby={errors.audience ? errorId : undefined}
            data-testid={initial ? "plan-edit-audience" : "plan-audience"}
            value={audience}
            onChange={(e) => {
              setAudience(e.target.value);
              clearError("audience");
            }}
          />
        )}
      </Field>
      <Field
        name={`${idPrefix}_frequency`}
        label={t("collab.planFrequency", "تناوب")}
        required
        htmlFor={`${idPrefix}-frequency`}
        error={errors.frequency}
      >
        {({ errorId }) => (
          <Input
            ref={frequencyRef}
            id={`${idPrefix}-frequency`}
            name="frequency"
            required
            aria-invalid={Boolean(errors.frequency) || undefined}
            aria-describedby={errors.frequency ? errorId : undefined}
            data-testid={initial ? "plan-edit-frequency" : "plan-frequency"}
            value={frequency}
            onChange={(e) => {
              setFrequency(e.target.value);
              clearError("frequency");
            }}
          />
        )}
      </Field>
      <Field
        name={`${idPrefix}_message`}
        label={t("collab.planMessage", "پیام / محتوا")}
        required
        htmlFor={`${idPrefix}-message`}
        error={errors.message}
      >
        {({ errorId }) => (
          <Input
            ref={messageRef}
            id={`${idPrefix}-message`}
            name="message"
            required
            aria-invalid={Boolean(errors.message) || undefined}
            aria-describedby={errors.message ? errorId : undefined}
            data-testid={initial ? "plan-edit-message" : "plan-message"}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              clearError("message");
            }}
          />
        )}
      </Field>
      <Field
        name={`${idPrefix}_channel`}
        label={t("collab.planChannel", "کانال")}
        htmlFor={`${idPrefix}-channel`}
      >
        {() => (
          <Input
            id={`${idPrefix}-channel`}
            name="channel_type"
            data-testid={initial ? "plan-edit-channel" : "plan-channel"}
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
          />
        )}
      </Field>
      <ActiveStakeholderSelect
        activeStakeholders={activeStakeholders}
        value={stakeholderId}
        onChange={setStakeholderId}
        historicalStakeholderName={initial?.stakeholder_name}
        disabled={pending}
        loading={stakeholdersLoading}
        loadError={stakeholdersError}
        onRetryLoad={onRetryStakeholders}
        testId={selectTestId}
        fieldClassName="sm:col-span-2"
      />
      <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-2">
        {onCancel ? (
          <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
            {t("stakeholderIdentity.cancel", "انصراف")}
          </Button>
        ) : null}
        <Button
          type="submit"
          variant="default"
          loading={pending}
          disabled={pending}
          data-testid={submitTestId}
        >
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function CommunicationPlansSection({
  projectId,
  plans,
  plansLoading = false,
  plansError = false,
  plansErrorObj,
  onRetryPlans,
  activeStakeholders,
  stakeholdersLoading = false,
  stakeholdersError = false,
  onRetryStakeholders,
  canEdit,
}: CommunicationPlansSectionProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language?.startsWith("en") ? "en-US" : "fa-IR";
  const fmt = (n: number) => new Intl.NumberFormat(locale).format(n);
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();

  const [createGeneration, setCreateGeneration] = useState(0);
  const [editingPlan, setEditingPlan] = useState<CommunicationPlanRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CommunicationPlanRow | null>(null);
  const planInvokerRef = useRef<HTMLElement | null>(null);

  const invalidatePlans = () =>
    void qc.invalidateQueries({ queryKey: ["communication-plans", projectId] });

  const createPlan = useMutation({
    mutationFn: (payload: {
      audience: string;
      message: string;
      frequency: string;
      channel_type: string;
      stakeholder: string | null;
    }) =>
      createCommunicationPlan(projectId, {
        audience: payload.audience,
        message: payload.message,
        frequency: payload.frequency,
        channel_type: payload.channel_type,
        owner: user?.id ?? null,
        stakeholder: payload.stakeholder,
      }),
    onSuccess: () => {
      toast.success(t("collab.communicationPlanCreated", "برنامه ارتباطی ذخیره شد"));
      setCreateGeneration((prev) => prev + 1);
      invalidatePlans();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const editPlan = useMutation({
    mutationFn: ({
      planId,
      body,
    }: {
      planId: string;
      body: Partial<CommunicationPlanRow>;
    }) => updateCommunicationPlan(projectId, planId, body),
    onSuccess: () => {
      toast.success(t("stakeholderRegister.planUpdated", "برنامه ارتباطی به‌روزرسانی شد"));
      setEditingPlan(null);
      invalidatePlans();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const removePlan = useMutation({
    mutationFn: (planId: string) => deleteCommunicationPlan(projectId, planId),
    onSuccess: () => {
      toast.success(t("stakeholderRegister.planDeleted", "برنامه ارتباطی حذف شد"));
      setDeleteTarget(null);
      invalidatePlans();
    },
    onError: (err: Error) => {
      setDeleteTarget(null);
      toast.error(err.message);
    },
  });

  const busy = createPlan.isPending || editPlan.isPending || removePlan.isPending;

  return (
    <section
      className="velora-surface space-y-4 p-5 sm:p-6"
      aria-labelledby="comm-plans-heading"
      data-testid="communication-plans-section"
      data-tour="stakeholders-comm-plans"
    >
      {/* Edit Communication Plan Dialog */}
      {editingPlan ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !editPlan.isPending) setEditingPlan(null);
          }}
        >
          <DialogContent
            className="max-h-[90vh] max-w-xl overflow-y-auto"
            aria-describedby={undefined}
            data-testid="plan-edit-dialog"
            onCloseAutoFocus={(e) => {
              if (planInvokerRef.current?.isConnected) {
                e.preventDefault();
                planInvokerRef.current.focus();
              }
            }}
          >
            <DialogHeader>
              <DialogTitle>
                {t("stakeholderRegister.planEditTitle", "ویرایش برنامه ارتباطی")}
              </DialogTitle>
            </DialogHeader>
            <PlanFormFields
              key={editingPlan.id}
              idPrefix="edit-plan"
              initial={editingPlan}
              activeStakeholders={activeStakeholders}
              stakeholdersLoading={stakeholdersLoading}
              stakeholdersError={stakeholdersError}
              onRetryStakeholders={onRetryStakeholders}
              pending={editPlan.isPending}
              submitLabel={t("stakeholderIdentity.save", "ذخیره تغییرات")}
              submitTestId="plan-edit-submit"
              selectTestId="plan-edit-stakeholder-select"
              onCancel={() => setEditingPlan(null)}
              onSubmit={(payload) => {
                const body: Partial<CommunicationPlanRow> = {
                  audience: payload.audience,
                  message: payload.message,
                  frequency: payload.frequency,
                  channel_type: payload.channel_type,
                };
                if (payload.stakeholderChanged) {
                  body.stakeholder = payload.stakeholder;
                }
                editPlan.mutate({ planId: editingPlan.id, body });
              }}
            />
          </DialogContent>
        </Dialog>
      ) : null}

      {/* Delete Communication Plan AlertDialog */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !removePlan.isPending) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent
          tone="danger"
          data-testid="plan-delete-dialog"
          onCloseAutoFocus={(e) => {
            if (planInvokerRef.current?.isConnected) {
              e.preventDefault();
              planInvokerRef.current.focus();
            }
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("stakeholderRegister.planDeleteTitle", "حذف برنامه ارتباطی")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("stakeholderRegister.planDeleteDescription", {
                audience: deleteTarget?.audience ?? "",
                defaultValue: `آیا از حذف برنامه ارتباطی «${deleteTarget?.audience ?? ""}» مطمئن هستید؟`,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              autoFocus
              disabled={removePlan.isPending}
              data-testid="plan-delete-cancel"
            >
              {t("stakeholderIdentity.cancel", "انصراف")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={removePlan.isPending}
              data-testid="plan-delete-confirm"
              onClick={(e) => {
                e.preventDefault();
                if (deleteTarget) removePlan.mutate(deleteTarget.id);
              }}
            >
              {t("stakeholderIdentity.delete", "حذف")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3">
        <h2 id="comm-plans-heading" className="text-section-title flex items-center gap-2">
          <MessageSquare className="size-4 text-brand-600 dark:text-brand-300" aria-hidden="true" />
          {t("collab.communicationPlans", "برنامه ارتباطات")}
        </h2>
        <Badge
          variant="brand"
          size="sm"
          dot={false}
          className="tabular-nums"
          data-testid="comm-plans-count-badge"
          label={plansLoading || plansError ? "—" : fmt(plans.length)}
        />
      </div>

      {plansLoading ? (
        <LoadingSkeleton rows={3} />
      ) : plansError ? (
        <div data-testid="plans-error-state">
          <QueryErrorState
            message={t("stakeholderRegister.plansLoadError", "بارگذاری برنامه‌های ارتباطی ناموفق بود.")}
            error={plansErrorObj}
            onRetry={onRetryPlans}
          />
        </div>
      ) : plans.length > 0 ? (
        <ul className="divide-y divide-border/60 rounded-xl border border-border/80 bg-card text-sm">
          {plans.map((p) => (
            <li key={p.id} className="space-y-1.5 px-4 py-3" data-testid={`comm-plan-row-${p.id}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium text-foreground">{p.audience}</p>
                  {p.stakeholder_name ? (
                    <Badge variant="brand" size="sm" dot={false} label={p.stakeholder_name} />
                  ) : null}
                </div>
                {canEdit ? (
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      data-testid={`plan-edit-${p.id}`}
                      aria-label={`${t("stakeholderIdentity.edit", "ویرایش")} ${p.audience}`}
                      onClick={(e) => {
                        planInvokerRef.current = e.currentTarget;
                        setEditingPlan(p);
                      }}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      <span>{t("stakeholderIdentity.edit", "ویرایش")}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="subtle-destructive"
                      size="sm"
                      disabled={busy}
                      data-testid={`plan-delete-${p.id}`}
                      aria-label={`${t("stakeholderIdentity.delete", "حذف")} ${p.audience}`}
                      onClick={(e) => {
                        planInvokerRef.current = e.currentTarget;
                        setDeleteTarget(p);
                      }}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      <span>{t("stakeholderIdentity.delete", "حذف")}</span>
                    </Button>
                  </div>
                ) : null}
              </div>
              <p className="text-muted-foreground">{p.message}</p>
              <p className="text-xs text-muted-foreground">
                {p.frequency}
                {p.channel_type ? ` · ${p.channel_type}` : ""}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          variant="compact"
          title={t("collab.noCommunicationPlans", "هنوز برنامه ارتباطی ثبت نشده است.")}
        />
      )}

      {canEdit ? (
        <PlanFormFields
          key={`${projectId}-${createGeneration}`}
          idPrefix="plan"
          activeStakeholders={activeStakeholders}
          stakeholdersLoading={stakeholdersLoading}
          stakeholdersError={stakeholdersError}
          onRetryStakeholders={onRetryStakeholders}
          pending={createPlan.isPending}
          submitLabel={t("common.add", "افزودن")}
          submitTestId="plan-create-submit"
          selectTestId="plan-stakeholder-select"
          onSubmit={(payload) =>
            createPlan.mutate({
              audience: payload.audience,
              message: payload.message,
              frequency: payload.frequency,
              channel_type: payload.channel_type,
              stakeholder: payload.stakeholder,
            })
          }
        />
      ) : null}
    </section>
  );
}
