import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileText,
  History,
  Info,
  Link2,
  Pencil,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  createDossierItem,
  deleteDossierItem,
  fetchSubcontractorDossier,
  formatFaAmount,
  initializeSubcontractorDossier,
  updateDossierItem,
  type DossierItem,
  type DossierItemStatusKey,
  type DossierSectionKey,
  type DossierStageKey,
  type DossierStageSummary,
} from "@/app/lib/api/subcontractors";
import {
  formatDisplayDate,
  formatLocaleDateTime,
  isPersianLanguage,
  jalaliToIso,
} from "@/app/lib/jalali-utils";
import { Checkbox, Field, Input, Select, TextArea } from "@/components/form";
import { JalaliDatePicker } from "@/components/form/JalaliDatePicker";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadingSkeleton } from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { CodeBadge } from "@/components/ui/code-badge";
import { Drawer } from "@/components/ui/drawer";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/sprint-button";
import { useToast } from "@/components/ui/toast";

const SECTION_ORDER: DossierSectionKey[] = [
  "identity",
  "technical_capacity",
  "hse_quality",
  "commercial",
  "scope",
];

const STATUS_KEYS: DossierItemStatusKey[] = [
  "missing",
  "pending_review",
  "valid",
  "deficient",
  "expired",
];

interface ItemFormState {
  section: DossierSectionKey;
  stage: DossierStageKey;
  item_code: string;
  title: string;
  owner_unit: string;
  is_required: boolean;
  status: DossierItemStatusKey;
  document_ref: string;
  evidence_url: string;
  expiry_date: string;
  deficiency_reason: string;
  notes: string;
}

const emptyItemForm = (): ItemFormState => ({
  section: "identity",
  stage: "qualification",
  item_code: "",
  title: "",
  owner_unit: "",
  is_required: true,
  status: "missing",
  document_ref: "",
  evidence_url: "",
  expiry_date: "",
  deficiency_reason: "",
  notes: "",
});

function stageBadgeVariant(status: DossierStageSummary["status"]) {
  if (status === "complete") return "success" as const;
  if (status === "incomplete") return "warning" as const;
  return "neutral" as const;
}

function itemStatusBadgeVariant(status: DossierItemStatusKey) {
  if (status === "valid") return "success" as const;
  if (status === "deficient" || status === "expired") return "danger" as const;
  if (status === "pending_review") return "warning" as const;
  return "neutral" as const;
}

// Item dates are Jalali, while summaries and archived versions use ISO dates.
function expiryIso(value: string | null | undefined): string {
  return value?.includes("/") ? jalaliToIso(value) : value ?? "";
}

function formatDateByLang(value: string | null | undefined, lang: string): string {
  const iso = expiryIso(value);
  if (!iso) return "—";
  return isPersianLanguage(lang) ? formatDisplayDate(iso) : iso.slice(0, 10);
}

interface Props {
  projectId: string;
  subId: string;
  canEdit: boolean;
  canCosts: boolean;
}

export function SubcontractorDossierPanel({
  projectId,
  subId,
  canEdit,
  canCosts,
}: Props) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<DossierItem | null>(null);
  const [form, setForm] = useState<ItemFormState>(emptyItemForm);
  const [expandedVersions, setExpandedVersions] = useState<Record<string, boolean>>({});

  const queryKey = ["subcontractor-dossier", projectId, subId, canCosts];

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey,
    queryFn: () => fetchSubcontractorDossier(projectId, subId),
    enabled: Boolean(projectId && subId),
  });

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["subcontractor-dossier", projectId, subId] });
    void qc.invalidateQueries({ queryKey: ["subcontractor", projectId, subId] });
  };

  const initMut = useMutation({
    mutationFn: () => initializeSubcontractorDossier(projectId, subId),
    onSuccess: () => {
      toast.success(t("pages.subcontractors.dossier.initialized"));
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const redactCommercial = form.section === "commercial" && !canCosts;
  const saveItemMut = useMutation({
    mutationFn: () => {
      const payload: Record<string, unknown> = {
        section: form.section,
        stage: form.stage,
        item_code: form.item_code.trim(),
        title: form.title.trim(),
        owner_unit: form.owner_unit.trim(),
        is_required: form.is_required,
        ...(!editingItem || form.status !== editingItem.effective_status ? { status: form.status } : {}),
        ...(!redactCommercial && {
          document_ref: form.document_ref.trim(),
          evidence_url: form.evidence_url.trim(),
          notes: form.notes.trim(),
        }),
        expiry_date: form.expiry_date || null,
        deficiency_reason: form.deficiency_reason.trim(),
      };
      if (editingItem) {
        return updateDossierItem(projectId, subId, editingItem.id, payload);
      }
      return createDossierItem(projectId, subId, payload);
    },
    onSuccess: () => {
      toast.success(t("pages.subcontractors.dossier.itemSaved"));
      setDrawerOpen(false);
      setEditingItem(null);
      setForm(emptyItemForm());
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteItemMut = useMutation({
    mutationFn: (itemId: string) => deleteDossierItem(projectId, subId, itemId),
    onSuccess: () => {
      toast.success(t("pages.subcontractors.dossier.itemDeleted"));
      invalidate();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const itemsBySection = useMemo(() => {
    const grouped: Record<DossierSectionKey, DossierItem[]> = {
      identity: [],
      technical_capacity: [],
      hse_quality: [],
      commercial: [],
      scope: [],
    };
    for (const item of data?.items ?? []) {
      grouped[item.section]?.push(item);
    }
    return grouped;
  }, [data?.items]);

  const allDeficiencies = useMemo(() => {
    if (!data) return [];
    return [
      ...data.summary.qualification.deficiencies,
      ...data.summary.award.deficiencies,
    ];
  }, [data]);

  const openCreate = () => {
    setEditingItem(null);
    setForm(emptyItemForm());
    saveItemMut.reset();
    setDrawerOpen(true);
  };

  const openEdit = (item: DossierItem) => {
    setEditingItem(item);
    setForm({
      section: item.section,
      stage: item.stage,
      item_code: item.item_code || "",
      title: item.title,
      owner_unit: item.owner_unit || "",
      is_required: item.is_required,
      status: item.effective_status === "expired" ? "expired" : item.status,
      document_ref: item.document_ref ?? "",
      evidence_url: item.evidence_url ?? "",
      expiry_date: expiryIso(item.expiry_date),
      deficiency_reason: item.deficiency_reason || "",
      notes: item.notes || "",
    });
    saveItemMut.reset();
    setDrawerOpen(true);
  };

  if (isLoading) return <LoadingSkeleton rows={6} />;
  if (isError || !data) return <QueryErrorState onRetry={() => void refetch()} />;

  const { summary, items, contract_scope: contractScope } = data;
  const deficiencyReasonRequired =
    form.status === "deficient" && !form.deficiency_reason.trim();

  const renderStageCard = (stageSummary: DossierStageSummary, titleKey: string) => {
    const statusLabel =
      stageSummary.status === "complete"
        ? t("pages.subcontractors.dossier.complete")
        : stageSummary.status === "incomplete"
          ? t("pages.subcontractors.dossier.incomplete")
          : t("pages.subcontractors.dossier.needsConfiguration");

    return (
      <div
        className="velora-surface space-y-3 p-4"
        data-testid={`dossier-stage-${stageSummary.stage}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="size-4 text-primary" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-foreground">{t(titleKey)}</h3>
          </div>
          <Badge variant={stageBadgeVariant(stageSummary.status)} dot label={statusLabel} />
        </div>

        <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {t("pages.subcontractors.dossier.requiredProgress", {
              valid: stageSummary.required_valid,
              total: stageSummary.required_total,
            })}
          </span>
          <span className="font-mono font-semibold text-foreground tabular-nums">
            <bdi dir="ltr">{stageSummary.completion_pct}%</bdi>
          </span>
        </div>

        <Progress
          value={stageSummary.completion_pct}
          tone={
            stageSummary.status === "complete"
              ? "success"
              : stageSummary.status === "incomplete"
                ? "warning"
                : "brand"
          }
        />

        {stageSummary.optional_total > 0 ? (
          <p className="text-xs text-muted-foreground">
            {t("pages.subcontractors.dossier.optionalNote", {
              count: stageSummary.optional_total,
            })}
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <div className="space-y-6" data-testid="subcontractor-dossier-panel">
      {/* Stage completeness overview */}
      <div className="grid gap-4 md:grid-cols-2">
        {renderStageCard(summary.qualification, "pages.subcontractors.dossier.qualificationStage")}
        {renderStageCard(summary.award, "pages.subcontractors.dossier.awardStage")}
      </div>

      {/* Open deficiencies summary */}
      {allDeficiencies.length > 0 ? (
        <Alert variant="warning" data-testid="dossier-deficiencies-alert">
          <ShieldAlert className="size-4" aria-hidden="true" />
          <AlertTitle>
            {t("pages.subcontractors.dossier.deficienciesTitle", {
              count: allDeficiencies.length,
            })}
          </AlertTitle>
          <AlertDescription>
            <ul className="mt-2 space-y-1.5 text-xs">
              {allDeficiencies.map((def) => (
                <li
                  key={def.id}
                  className="flex flex-wrap items-center gap-2 rounded-md bg-background/60 px-2.5 py-1.5"
                >
                  <Badge
                    variant={itemStatusBadgeVariant(def.status)}
                    label={t(`pages.subcontractors.dossier.statuses.${def.status}`)}
                  />
                  <span className="font-medium text-foreground">{def.title}</span>
                  {def.owner_unit ? (
                    <span className="text-muted-foreground">({def.owner_unit})</span>
                  ) : null}
                  {def.deficiency_reason ? (
                    <span className="text-danger-700">— {def.deficiency_reason}</span>
                  ) : null}
                  {def.expiry_date ? (
                    <span className="font-mono text-muted-foreground tabular-nums">
                      <bdi dir="ltr">{formatDateByLang(def.expiry_date, i18n.language)}</bdi>
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Checklist Header & Actions */}
      <div className="velora-surface space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/80 pb-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              {t("pages.subcontractors.dossier.title")}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t("pages.subcontractors.dossier.subtitle")}
            </p>
          </div>
          {canEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              {items.length === 0 ? (
                <Button
                  variant="primary"
                  data-testid="dossier-init-default"
                  loading={initMut.isPending}
                  onClick={() => initMut.mutate()}
                >
                  <Sparkles className="me-1.5 size-4" aria-hidden="true" />
                  {t("pages.subcontractors.dossier.initializeDefault")}
                </Button>
              ) : null}
              <Button
                variant={items.length === 0 ? "secondary" : "primary"}
                data-testid="dossier-add-item"
                onClick={openCreate}
              >
                <Plus className="me-1.5 size-4" aria-hidden="true" />
                {t("pages.subcontractors.dossier.addItem")}
              </Button>
            </div>
          ) : null}
        </div>

        {items.length === 0 ? (
          <EmptyState
            variant="blueprint"
            icon={<FileText />}
            title={t("pages.subcontractors.dossier.needsConfiguration")}
            description={t("pages.subcontractors.dossier.subtitle")}
          />
        ) : (
          <div className="space-y-5">
            {SECTION_ORDER.map((sectionKey) => {
              const sectionItems = itemsBySection[sectionKey];
              if (sectionItems.length === 0) return null;
              return (
                <section key={sectionKey} className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground">
                      {t(`pages.subcontractors.dossier.sections.${sectionKey}`)}
                    </h3>
                    <Badge variant="neutral" className="tabular-nums" label={String(sectionItems.length)} />
                  </div>

                  {sectionKey === "commercial" && !canCosts ? (
                    <Alert variant="info">
                      <Info className="size-4" aria-hidden="true" />
                      <AlertDescription>
                        {t("pages.subcontractors.dossier.commercialRedacted")}
                      </AlertDescription>
                    </Alert>
                  ) : null}

                  <div className="divide-y divide-border/80 rounded-lg border border-border/90 bg-card">
                    {sectionItems.map((item) => {
                      const isExpanded = Boolean(expandedVersions[item.id]);
                      return (
                        <div
                          key={item.id}
                          data-testid={`dossier-item-${item.item_code || item.id}`}
                          className="space-y-2 p-3.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                {item.item_code ? <CodeBadge code={item.item_code} /> : null}
                                <span className="font-medium text-foreground">{item.title}</span>
                                <Badge
                                  variant={itemStatusBadgeVariant(item.effective_status)}
                                  dot
                                  label={t(`pages.subcontractors.dossier.statuses.${item.effective_status}`)}
                                />
                                <Badge
                                  variant={item.is_required ? "brand" : "neutral"}
                                  label={
                                    item.is_required
                                      ? t("pages.subcontractors.dossier.required")
                                      : t("pages.subcontractors.dossier.optional")
                                  }
                                />
                                <Badge
                                  variant="neutral"
                                  label={
                                    item.stage === "qualification"
                                      ? t("pages.subcontractors.dossier.qualificationStage")
                                      : t("pages.subcontractors.dossier.awardStage")
                                  }
                                />
                                <Badge
                                  variant="info"
                                  className="tabular-nums"
                                  label={t("pages.subcontractors.dossier.versionBadge", {
                                    version: item.version,
                                  })}
                                />
                              </div>

                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                                {item.owner_unit ? (
                                  <span>
                                    {t("pages.subcontractors.dossier.ownerUnit")}: {item.owner_unit}
                                  </span>
                                ) : null}
                                {item.document_ref ? (
                                  <span>
                                    {t("pages.subcontractors.dossier.documentRef")}:{" "}
                                    <bdi dir="ltr" className="font-mono text-foreground">
                                      {item.document_ref}
                                    </bdi>
                                  </span>
                                ) : null}
                                {item.expiry_date ? (
                                  <span>
                                    {t("pages.subcontractors.dossier.expiryDate")}:{" "}
                                    <bdi dir="ltr" className="font-mono tabular-nums text-foreground">
                                      {formatDateByLang(item.expiry_date, i18n.language)}
                                    </bdi>
                                  </span>
                                ) : null}
                                {item.reviewed_by_name ? (
                                  <span>
                                    {item.reviewed_by_name}
                                    {item.reviewed_at
                                      ? ` (${formatLocaleDateTime(item.reviewed_at, i18n.language)})`
                                      : ""}
                                  </span>
                                ) : null}
                              </div>

                              {item.deficiency_reason ? (
                                <p className="text-xs text-danger-700">
                                  {t("pages.subcontractors.dossier.deficiencyReason")}:{" "}
                                  {item.deficiency_reason}
                                </p>
                              ) : null}
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {item.versions.length > 0 ? (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  data-testid={`dossier-versions-toggle-${item.item_code || item.id}`}
                                  onClick={() =>
                                    setExpandedVersions((prev) => ({
                                      ...prev,
                                      [item.id]: !prev[item.id],
                                    }))
                                  }
                                >
                                  <History className="me-1 size-3.5" aria-hidden="true" />
                                  {t("pages.subcontractors.dossier.versionHistory", {
                                    count: item.versions.length,
                                  })}
                                  {isExpanded ? (
                                    <ChevronUp className="ms-1 size-3.5" aria-hidden="true" />
                                  ) : (
                                    <ChevronDown className="ms-1 size-3.5" aria-hidden="true" />
                                  )}
                                </Button>
                              ) : null}
                              {canEdit ? (
                                <>
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    data-testid={`dossier-edit-${item.item_code || item.id}`}
                                    onClick={() => openEdit(item)}
                                  >
                                    <Pencil className="me-1 size-3.5" aria-hidden="true" />
                                    {t("pages.subcontractors.edit")}
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    aria-label={t("common.delete", "حذف")}
                                    disabled={deleteItemMut.isPending}
                                    onClick={() => deleteItemMut.mutate(item.id)}
                                  >
                                    <Trash2 className="size-3.5 text-danger-600" aria-hidden="true" />
                                  </Button>
                                </>
                              ) : null}
                            </div>
                          </div>

                          {isExpanded && item.versions.length > 0 ? (
                            <div
                              data-testid={`dossier-versions-${item.item_code || item.id}`}
                              className="mt-2 rounded-md border border-border/70 bg-muted/30 p-3 text-xs"
                            >
                              <ul className="space-y-2">
                                {item.versions.map((ver) => (
                                  <li
                                    key={ver.id}
                                    className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-1.5 last:border-b-0 last:pb-0"
                                  >
                                    <div className="flex flex-wrap items-center gap-2">
                                      <Badge
                                        variant="neutral"
                                        className="tabular-nums"
                                        label={t("pages.subcontractors.dossier.versionBadge", {
                                          version: ver.version,
                                        })}
                                      />
                                      <Badge
                                        variant={itemStatusBadgeVariant(ver.status)}
                                        label={t(`pages.subcontractors.dossier.statuses.${ver.status}`)}
                                      />
                                      {ver.document_ref ? (
                                        <span className="font-mono text-foreground">
                                          <bdi dir="ltr">{ver.document_ref}</bdi>
                                        </span>
                                      ) : null}
                                      {ver.expiry_date ? (
                                        <span className="font-mono text-muted-foreground tabular-nums">
                                          <bdi dir="ltr">
                                            {formatDateByLang(ver.expiry_date, i18n.language)}
                                          </bdi>
                                        </span>
                                      ) : null}
                                      {ver.deficiency_reason ? (
                                        <span className="text-danger-700">
                                          ({ver.deficiency_reason})
                                        </span>
                                      ) : null}
                                    </div>
                                    <span className="text-muted-foreground tabular-nums">
                                      {ver.reviewed_by_name ? `${ver.reviewed_by_name} • ` : ""}
                                      <bdi dir="ltr">
                                        {formatLocaleDateTime(ver.archived_at, i18n.language)}
                                      </bdi>
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {/* Linked Contract Scope Items & Shared Contract Check */}
      <div className="velora-surface space-y-4 p-4 sm:p-5" data-testid="dossier-contract-scope">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 pb-3">
          <div className="flex items-center gap-2">
            <Link2 className="size-4 text-primary" aria-hidden="true" />
            <h2 className="text-base font-semibold text-foreground">
              {t("pages.subcontractors.dossier.scopeTitle")}
            </h2>
          </div>
          {contractScope.contract_state === "linked" ? (
            <Badge variant="success" dot label={t("pages.subcontractors.dossier.linkedActivity")} />
          ) : null}
        </div>

        {contractScope.shared_subcontractor_count > 0 ? (
          <Alert variant="warning" data-testid="shared-contract-warning">
            <AlertTriangle className="size-4" aria-hidden="true" />
            <AlertDescription>
              {t("pages.subcontractors.dossier.sharedContractWarning", {
                count: contractScope.shared_subcontractor_count,
              })}{" "}
              {contractScope.shared_subcontractors.map((s) => s.company_name).join("، ")}
            </AlertDescription>
          </Alert>
        ) : null}

        {contractScope.unlinked_scope_items_count > 0 ? (
          <Alert variant="info" data-testid="unlinked-activities-warning">
            <Info className="size-4" aria-hidden="true" />
            <AlertDescription>
              {t("pages.subcontractors.dossier.unlinkedActivitiesWarning", {
                count: contractScope.unlinked_scope_items_count,
              })}
            </AlertDescription>
          </Alert>
        ) : null}

        {contractScope.scope_items.length === 0 ? (
          <EmptyState
            icon={<Link2 />}
            title={
              contractScope.contract_state === "linked"
                ? t("pages.subcontractors.dossier.scopeEmpty")
                : t("pages.subcontractors.noLinkedContract")
            }
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border/90">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-3 py-2 text-start">BOQ</th>
                  <th className="px-3 py-2 text-start">
                    {t("pages.subcontractors.activityHeaders.description")}
                  </th>
                  <th className="px-3 py-2 text-start">
                    {t("pages.subcontractors.activityHeaders.quantity")}
                  </th>
                  {canCosts ? (
                    <th className="px-3 py-2 text-start">
                      {t("pages.subcontractors.totalBilled")}
                    </th>
                  ) : null}
                  <th className="px-3 py-2 text-start">
                    {t("pages.subcontractors.dossier.sections.scope")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {contractScope.scope_items.map((si) => (
                  <tr key={si.id} className="border-t border-border/80">
                    <td className="px-3 py-2">
                      {si.boq_code ? <CodeBadge code={si.boq_code} /> : "—"}
                    </td>
                    <td className="px-3 py-2 font-medium text-foreground">{si.description}</td>
                    <td className="px-3 py-2 tabular-nums">
                      {si.quantity != null ? (
                        <bdi dir="ltr">
                          {si.quantity} {si.unit_name ?? ""}
                        </bdi>
                      ) : (
                        "—"
                      )}
                    </td>
                    {canCosts ? (
                      <td className="px-3 py-2 tabular-nums">
                        {formatFaAmount(si.total_amount, i18n.language)}
                      </td>
                    ) : null}
                    <td className="px-3 py-2">
                      {si.needs_activity_link ? (
                        <Badge variant="warning" label={t("pages.subcontractors.dossier.needsActivityLink")} />
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <CheckCircle2 className="size-3.5 text-success-600" aria-hidden="true" />
                          {si.activity_code ? <CodeBadge code={si.activity_code} /> : null}
                          <span className="text-foreground">{si.activity_name}</span>
                          {si.wbs_code ? <CodeBadge code={si.wbs_code} /> : null}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Contract Assignment History */}
      <div className="velora-surface space-y-4 p-4 sm:p-5" data-testid="dossier-assignment-history">
        <div className="flex items-center gap-2 border-b border-border/80 pb-3">
          <History className="size-4 text-primary" aria-hidden="true" />
          <h2 className="text-base font-semibold text-foreground">
            {t("pages.subcontractors.dossier.assignmentsTitle")}
          </h2>
        </div>

        {contractScope.assignments.length === 0 ? (
          <EmptyState
            icon={<History />}
            title={t("pages.subcontractors.dossier.assignmentsEmpty")}
          />
        ) : (
          <div className="space-y-2.5">
            {contractScope.assignments.map((asg) => (
              <div
                key={asg.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/80 bg-card p-3 text-sm"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={asg.is_current ? "success" : "neutral"}
                      dot
                      label={
                        asg.is_current
                          ? t("pages.subcontractors.dossier.currentAssignment")
                          : t("pages.subcontractors.dossier.closedAssignment")
                      }
                    />
                    {asg.contract_available ? (
                      <>
                        {asg.contract_number ? <CodeBadge code={asg.contract_number} /> : null}
                        <span className="font-medium text-foreground">{asg.counterparty}</span>
                      </>
                    ) : (
                      <span className="text-warning-700">
                        {t("pages.subcontractors.dossier.contractUnavailableHistorical")}
                      </span>
                    )}
                  </div>
                  {asg.change_reason ? (
                    <p className="text-xs text-muted-foreground">{asg.change_reason}</p>
                  ) : null}
                </div>
                <div className="text-end text-xs text-muted-foreground tabular-nums">
                  <div>
                    <bdi dir="ltr">{formatLocaleDateTime(asg.effective_from, i18n.language)}</bdi>
                    {asg.effective_to ? (
                      <>
                        {" → "}
                        <bdi dir="ltr">{formatLocaleDateTime(asg.effective_to, i18n.language)}</bdi>
                      </>
                    ) : null}
                  </div>
                  {asg.assigned_by_name ? <div>{asg.assigned_by_name}</div> : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add / Edit Dossier Item Drawer */}
      <Drawer
        isOpen={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setEditingItem(null);
        }}
        title={
          editingItem
            ? t("pages.subcontractors.dossier.editItem")
            : t("pages.subcontractors.dossier.addItem")
        }
        footer={
          <Button
            variant="primary"
            data-testid="dossier-item-save"
            loading={saveItemMut.isPending}
            disabled={
              saveItemMut.isPending ||
              !form.title.trim() ||
              deficiencyReasonRequired
            }
            onClick={() => saveItemMut.mutate()}
          >
            {t("pages.subcontractors.save")}
          </Button>
        }
      >
        <div className="space-y-4">
          {editingItem ? (
            <Alert variant="info">
              <Info className="size-4" aria-hidden="true" />
              <AlertDescription>
                {t("pages.subcontractors.dossier.replaceVersionHint")}
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              name="dossier_section"
              disabled={editingItem?.section === "commercial"}
              label={t("pages.subcontractors.dossier.section")}
              value={form.section}
              onChange={(e) =>
                setForm({ ...form, section: e.target.value as DossierSectionKey })
              }
              options={SECTION_ORDER.map((k) => ({
                value: k,
                label: t(`pages.subcontractors.dossier.sections.${k}`),
              }))}
            />
            <Select
              name="dossier_stage"
              label={t("pages.subcontractors.dossier.stage")}
              value={form.stage}
              onChange={(e) =>
                setForm({ ...form, stage: e.target.value as DossierStageKey })
              }
              options={[
                {
                  value: "qualification",
                  label: t("pages.subcontractors.dossier.qualificationStage"),
                },
                {
                  value: "award",
                  label: t("pages.subcontractors.dossier.awardStage"),
                },
              ]}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              name="item_code"
              label={t("pages.subcontractors.dossier.itemCode")}
              htmlFor="dossier-item-code"
            >
              {() => (
                <Input
                  id="dossier-item-code"
                  name="item_code"
                  dir="ltr"
                  maxLength={40}
                  value={form.item_code}
                  onChange={(e) => setForm({ ...form, item_code: e.target.value })}
                />
              )}
            </Field>
            <Field
              name="owner_unit"
              label={t("pages.subcontractors.dossier.ownerUnit")}
              htmlFor="dossier-owner-unit"
            >
              {() => (
                <Input
                  id="dossier-owner-unit"
                  name="owner_unit"
                  maxLength={80}
                  value={form.owner_unit}
                  onChange={(e) => setForm({ ...form, owner_unit: e.target.value })}
                />
              )}
            </Field>
          </div>

          <Field
            name="dossier_title"
            label={t("pages.subcontractors.dossier.itemTitle")}
            htmlFor="dossier-item-title"
          >
            {() => (
              <Input
                id="dossier-item-title"
                name="dossier_title"
                maxLength={160}
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            )}
          </Field>

          <Checkbox
            name="is_required"
            label={t("pages.subcontractors.dossier.required")}
            checked={form.is_required}
            onChange={(e) => setForm({ ...form, is_required: e.target.checked })}
          />

          <Select
            name="dossier_status"
            label={t("pages.subcontractors.status")}
            value={form.status}
            onChange={(e) =>
              setForm({ ...form, status: e.target.value as DossierItemStatusKey })
            }
            options={STATUS_KEYS.map((k) => ({
              value: k,
              label: t(`pages.subcontractors.dossier.statuses.${k}`),
            }))}
          />

          <Field
            name="document_ref"
            label={t("pages.subcontractors.dossier.documentRef")}
            htmlFor="dossier-doc-ref"
          >
            {() => (
              <Input
                id="dossier-doc-ref"
                disabled={redactCommercial}
                name="document_ref"
                dir="ltr"
                maxLength={200}
                value={form.document_ref}
                onChange={(e) => setForm({ ...form, document_ref: e.target.value })}
              />
            )}
          </Field>

          <Field
            name="evidence_url"
            label={t("pages.subcontractors.dossier.evidenceUrl")}
            htmlFor="dossier-evidence-url"
          >
            {() => (
              <Input
                id="dossier-evidence-url"
                disabled={redactCommercial}
                name="evidence_url"
                dir="ltr"
                maxLength={500}
                value={form.evidence_url}
                onChange={(e) => setForm({ ...form, evidence_url: e.target.value })}
              />
            )}
          </Field>

          <JalaliDatePicker
            name="expiry_date"
            label={t("pages.subcontractors.dossier.expiryDate")}
            value={form.expiry_date}
            onChange={(iso) => setForm({ ...form, expiry_date: iso })}
          />

          <TextArea
            name="deficiency_reason"
            label={t("pages.subcontractors.dossier.deficiencyReason")}
            rows={2}
            value={form.deficiency_reason}
            error={
              deficiencyReasonRequired
                ? t("pages.subcontractors.dossier.deficiencyReason")
                : undefined
            }
            onChange={(e) => setForm({ ...form, deficiency_reason: e.target.value })}
          />

          <TextArea
            name="dossier_notes"
            disabled={redactCommercial}
            label={t("pages.subcontractors.dossier.notes")}
            rows={2}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        </div>
      </Drawer>
    </div>
  );
}
