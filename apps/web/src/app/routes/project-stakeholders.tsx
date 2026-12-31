import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Info,
  Plus,
  RotateCcw,
  Search,
  Users,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "react-router";
import { useAuth } from "@/app/contexts/auth-context";
import {
  ProjectProvider,
  usePermission,
  useProject,
} from "@/app/contexts/project-context";
import {
  createStakeholder,
  deleteStakeholder,
  exportStakeholdersXlsx,
  fetchCommunicationPlans,
  fetchStakeholderAnalytics,
  fetchStakeholderMatrix,
  fetchStakeholders,
  restoreStakeholder,
  updateStakeholder,
  type DeletedStakeholderHistoryNotice,
  type StakeholderIssueCode,
  type StakeholderListParams,
  type StakeholderOrdering,
  type StakeholderRow,
} from "@/app/lib/api/central-data";
import { fetchMembers } from "@/app/lib/api/members";
import { ApiRequestError } from "@/app/lib/api-client";
import { cn } from "@/app/lib/utils";
import { PATHS } from "@/app/routeVars";
import { Field, Input, Select } from "@/components/form";
import { AccessDenied, EmptyState, NotFoundState } from "@/components/layout/empty-state";
import {
  Breadcrumb,
  LoadingSkeleton,
  PageHeader,
} from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { CommunicationPlansSection } from "@/components/stakeholders/CommunicationPlansSection";
import {
  StakeholderAnalyticsPanel,
  type StakeholderAnalyticsTab,
} from "@/components/stakeholders/StakeholderAnalyticsPanel";
import { StakeholderForm } from "@/components/stakeholders/StakeholderForm";
import { StakeholderRegisterList } from "@/components/stakeholders/StakeholderRegisterList";
import {
  EMPTY_ROLE_FILTER,
  formatRoleLabel,
  getRoleOptions,
  mapStakeholderApiError,
  normalizeRoleClientKey,
  type StakeholderFieldKey,
} from "@/components/stakeholders/stakeholder-roles";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { buildProjectStakeholdersTour } from "@/components/tour/completed-tours";
import { useProductTour } from "@/components/tour/useProductTour";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fieldStyles } from "@/components/ui/field-styles";
import { useToast } from "@/components/ui/toast";

const ALL_VALUE = "__all__";
const UNASSIGNED_VALUE = "unassigned";

function StakeholdersContent() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { projectId, project, isLoading: projectLoading } = useProject();
  const [searchParams] = useSearchParams();
  const { has, effective, isReady: permReady } = usePermission(projectId);

  const canView = has("view_project");
  const canEdit = effective.edit_project === true;
  const canViewSensitive = effective.view_sensitive_contacts === true;
  const canViewDeleted = effective.view_deleted_stakeholders === true;
  const canExport =
    effective.view_project === true && effective.export_stakeholders === true;

  const toast = useToast();
  const qc = useQueryClient();
  const label = (key: string) => t(`stakeholderIdentity.${key}`);
  const locale = i18n.language?.startsWith("en") ? "en-US" : "fa-IR";
  const fmt = (n: number) => new Intl.NumberFormat(locale).format(n);
  const [analyticsTab, setAnalyticsTab] = useState<StakeholderAnalyticsTab>("role-status");
  const tourSteps = useMemo(
    () =>
      buildProjectStakeholdersTour(t, {
        onSelectAnalyticsTab: setAnalyticsTab,
      }),
    [t],
  );
  const { startTour } = useProductTour({
    tourId: "project-stakeholders",
    steps: tourSteps,
    autoStart: false,
  });

  const initialPageSize = (() => {
    const raw = Number(searchParams.get("page_size") || "50");
    return Number.isInteger(raw) && raw >= 1 && raw <= 100 ? raw : 50;
  })();

  // Filter, sort & pagination state
  const [queryText, setQueryText] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [entityTypeFilter, setEntityTypeFilter] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("");
  const [issueFilter, setIssueFilter] = useState<StakeholderIssueCode | "">("");
  const [ordering, setOrdering] = useState<StakeholderOrdering>("name");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);

  // Form, modal & confirmation dialog state
  const [editing, setEditing] = useState<StakeholderRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StakeholderRow | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<{ id: string; name: string } | null>(null);
  const [notice, setNotice] = useState<DeletedStakeholderHistoryNotice | null>(null);
  const [generation, setGeneration] = useState(0);
  const [formError, setFormError] = useState("");
  const [formFieldErrors, setFormFieldErrors] = useState<Partial<Record<StakeholderFieldKey, string>>>(
    {},
  );
  const [formErrorSeq, setFormErrorSeq] = useState(0);
  const [warningOpen, setWarningOpen] = useState(false);
  const [pendingWriteVars, setPendingWriteVars] = useState<{
    id?: string;
    body: Record<string, unknown>;
  } | null>(null);
  const [exporting, setExporting] = useState(false);
  const exportAbortRef = useRef<AbortController | null>(null);
  const legacyRoleLabelsRef = useRef<Map<string, string>>(new Map());
  const warningInvokerRef = useRef<HTMLElement | null>(null);
  const editInvokerRef = useRef<HTMLElement | null>(null);
  const deleteInvokerRef = useRef<HTMLElement | null>(null);
  const restoreInvokerRef = useRef<HTMLElement | null>(null);
  const prevCanSensitiveRef = useRef(canViewSensitive);

  // Abort any in-flight export download when unmounting or leaving the project.
  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
    };
  }, [projectId, user?.id]);

  // T055: Immediately scrub sensitive state and evict sensitive caches on mid-session permission loss.
  useEffect(() => {
    const lostSensitive = prevCanSensitiveRef.current && !canViewSensitive;
    prevCanSensitiveRef.current = canViewSensitive;
    if (!canViewSensitive) {
      setEditing((prev) =>
        prev &&
        (prev.phone != null ||
          prev.email != null ||
          prev.identity_number != null ||
          !prev.contacts_redacted)
          ? {
              ...prev,
              phone: null,
              email: null,
              identity_number: null,
              contacts_redacted: true,
            }
          : prev,
      );
      if (lostSensitive) {
        setWarningOpen(false);
        setPendingWriteVars(null);
        void qc.cancelQueries({ queryKey: ["stakeholders", projectId] });
        qc.removeQueries({
          predicate: (q) => {
            const k = q.queryKey;
            return (
              (k[0] === "stakeholders" ||
                k[0] === "stakeholder-analytics" ||
                k[0] === "stakeholder-matrix") &&
              k[1] === projectId &&
              k[3] === true
            );
          },
        });
      }
    }
  }, [canViewSensitive, projectId, qc]);

  useEffect(() => {
    if (!canViewDeleted) {
      setNotice(null);
      setRestoreTarget(null);
    }
  }, [canViewDeleted]);

  // If sensitive permission is revoked while a sensitive issue filter is selected, clear it immediately.
  useEffect(() => {
    if (!canViewSensitive && (issueFilter === "no_contact" || issueFilter === "invalid_contact")) {
      setIssueFilter("");
      setPage(1);
    }
  }, [canViewSensitive, issueFilter]);

  const filterParams: StakeholderListParams = useMemo(
    () => ({
      q: queryText.trim() || undefined,
      role: roleFilter || undefined,
      status: statusFilter || undefined,
      entity_type: entityTypeFilter || undefined,
      relationship_owner: ownerFilter || undefined,
      issue: issueFilter || undefined,
      ordering,
    }),
    [queryText, roleFilter, statusFilter, entityTypeFilter, ownerFilter, issueFilter, ordering],
  );

  const listParams: StakeholderListParams = useMemo(
    () => ({ ...filterParams, page, page_size: pageSize }),
    [filterParams, page, pageSize],
  );

  const hasActiveFilters = Boolean(
    queryText.trim() ||
      roleFilter ||
      statusFilter ||
      entityTypeFilter ||
      ownerFilter ||
      issueFilter,
  );

  const clearAllFilters = () => {
    setQueryText("");
    setRoleFilter("");
    setStatusFilter("");
    setEntityTypeFilter("");
    setOwnerFilter("");
    setIssueFilter("");
    setOrdering("name");
    setPage(1);
  };

  const scopeKey = [projectId, user?.id, canViewSensitive, canViewDeleted, canExport] as const;

  const {
    data: listData,
    isLoading: listLoading,
    isFetching: listFetching,
    isError: listError,
    error: listErrorObj,
    refetch: refetchList,
  } = useQuery({
    queryKey: ["stakeholders", ...scopeKey, listParams],
    queryFn: ({ signal }) => fetchStakeholders(projectId, listParams, signal),
    enabled: permReady && canView && Boolean(projectId),
  });

  const {
    data: matrixData,
    isLoading: matrixLoading,
    isError: matrixError,
    error: matrixErrorObj,
    refetch: refetchMatrix,
  } = useQuery({
    queryKey: ["stakeholder-matrix", ...scopeKey, filterParams],
    queryFn: ({ signal }) => fetchStakeholderMatrix(projectId, filterParams, signal),
    enabled: permReady && canView && Boolean(projectId),
  });

  const {
    data: analyticsData,
    isLoading: analyticsLoading,
    isError: analyticsError,
    error: analyticsErrorObj,
    refetch: refetchAnalytics,
  } = useQuery({
    queryKey: ["stakeholder-analytics", ...scopeKey, filterParams],
    queryFn: ({ signal }) => fetchStakeholderAnalytics(projectId, filterParams, signal),
    enabled: permReady && canView && Boolean(projectId),
  });

  const {
    data: activeStakeholdersData,
    isLoading: activeStakeholdersLoading,
    isError: activeStakeholdersError,
    refetch: refetchActiveStakeholders,
  } = useQuery({
    queryKey: ["stakeholders", ...scopeKey, "active-all"],
    queryFn: ({ signal }) => fetchStakeholders(projectId, { status: "active" }, signal),
    enabled: permReady && canView && canEdit && Boolean(projectId),
  });

  const {
    data: plansData,
    isLoading: plansLoading,
    isError: plansError,
    error: plansErrorObj,
    refetch: refetchPlans,
  } = useQuery({
    queryKey: ["communication-plans", projectId, user?.id, canView],
    queryFn: ({ signal }) => fetchCommunicationPlans(projectId, signal),
    enabled: permReady && canView && Boolean(projectId),
  });

  const {
    data: membersData,
    isLoading: membersLoading,
    isError: membersError,
    refetch: refetchMembers,
  } = useQuery({
    queryKey: ["members", projectId, user?.id],
    queryFn: () => fetchMembers(projectId),
    enabled: permReady && canView && Boolean(projectId),
  });

  // T059: Reconcile requested page with returned total when rows disappear from the current page.
  const returnedCount = listData?.count ?? 0;
  const returnedTotalPages = Math.max(1, Math.ceil(returnedCount / pageSize));
  const needsPageReconcile = Boolean(
    listData && !listError && returnedCount > 0 && page > returnedTotalPages,
  );
  useEffect(() => {
    if (needsPageReconcile) {
      setPage(returnedTotalPages);
    }
  }, [needsPageReconcile, returnedTotalPages]);

  const members = membersData ?? [];
  const activeMembers = useMemo(
    () => members.filter((m) => m.status === "active" && Boolean(m.user_id)),
    [members],
  );

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: ["stakeholders", projectId] });
    void qc.invalidateQueries({ queryKey: ["project-contractors", projectId] });
    void qc.invalidateQueries({ queryKey: ["stakeholder-matrix", projectId] });
    void qc.invalidateQueries({ queryKey: ["stakeholder-analytics", projectId] });
    void qc.invalidateQueries({ queryKey: ["communication-plans", projectId] });
  };

  const lifecycle = useMutation({
    mutationFn: async ({ id, restore }: { id: string; restore: boolean }) => {
      if (restore) await restoreStakeholder(projectId, id);
      else await deleteStakeholder(projectId, id);
    },
    onSuccess: (_, { restore }) => {
      if (restore) {
        setRestoreTarget(null);
        setNotice(null);
      } else {
        setDeleteTarget(null);
      }
      invalidateAll();
    },
    onError: (e: Error) => {
      setDeleteTarget(null);
      setRestoreTarget(null);
      toast.error(
        e instanceof ApiRequestError && e.code
          ? t(`stakeholderIdentity.${e.code}`, e.message)
          : e.message,
      );
    },
  });

  const write = useMutation({
    mutationFn: ({ id, body }: { id?: string; body: Record<string, unknown> }) =>
      id ? updateStakeholder(projectId, id, body) : createStakeholder(projectId, body),
    onMutate: (vars) => {
      if (document.activeElement instanceof HTMLElement) {
        warningInvokerRef.current = document.activeElement;
      }
      setFormError("");
      setFormFieldErrors({});
      setPendingWriteVars(vars);
    },
    onSuccess: (result, { id }) => {
      setWarningOpen(false);
      setPendingWriteVars(null);
      setFormError("");
      setFormFieldErrors({});
      toast.success(
        id
          ? t("centralData.stakeholderUpdated", "ذینفع به‌روزرسانی شد")
          : t("centralData.stakeholderCreated", "ذینفع ثبت شد"),
      );
      if (hasActiveFilters) {
        const matchesStatus = !statusFilter || result.status === statusFilter;
        const matchesRole =
          !roleFilter ||
          (roleFilter === EMPTY_ROLE_FILTER
            ? !result.role
            : normalizeRoleClientKey(result.role) === normalizeRoleClientKey(roleFilter));
        if (!matchesStatus || !matchesRole) {
          toast.info(
            t(
              "stakeholderRegister.filteredRowHidden",
              "ذی‌نفع ذخیره شد اما با فیلترهای فعلی در این نما دیده نمی‌شود.",
            ),
          );
        }
      }
      if (!id) {
        setGeneration((prev) => prev + 1);
        setNotice(result.deleted_history_notice ?? null);
      }
      setEditing(null);
      invalidateAll();
    },
    onError: (e: Error, { id }) => {
      const code = e instanceof ApiRequestError ? e.code : undefined;
      if (code === "stakeholder_possible_duplicate") {
        setWarningOpen(true);
        return;
      }
      setWarningOpen(false);
      setPendingWriteVars(null);
      if (code === "invalid_relationship_owner") {
        void qc.invalidateQueries({ queryKey: ["members", projectId] });
      }
      if (e instanceof ApiRequestError && e.status === 403) {
        void qc.cancelQueries({ queryKey: ["stakeholders", projectId] });
        qc.removeQueries({ queryKey: ["stakeholders", projectId] });
        qc.removeQueries({ queryKey: ["stakeholder-analytics", projectId] });
        qc.removeQueries({ queryKey: ["stakeholder-matrix", projectId] });
        void qc.invalidateQueries({ queryKey: ["member-permissions", projectId] });
      }
      const mapped = mapStakeholderApiError(e, t);
      if (id && !editing) {
        toast.error(mapped.summary);
      } else {
        setFormError(mapped.summary);
        setFormFieldErrors(mapped.fieldErrors);
        setFormErrorSeq((seq) => seq + 1);
      }
    },
  });

  const handleExport = async () => {
    if (!canExport || listFetching || listError || !listData || exporting) return;
    exportAbortRef.current?.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExporting(true);
    try {
      const res = await exportStakeholdersXlsx(
        projectId,
        filterParams,
        i18n.language,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      const count = res.exportedCount ?? listData.count;
      toast.success(
        t("stakeholderRegister.exportSuccess", {
          count,
          defaultValue: `فایل اکسل با ${count} ردیف دریافت شد.`,
        }),
      );
      const downgradedToPublic = canViewSensitive && res.confidentiality === "public";
      if (downgradedToPublic) {
        // T055: Refresh permissions and purge sensitive client caches on live confidentiality downgrade,
        // even when exportedCount === listData.count.
        setWarningOpen(false);
        setPendingWriteVars(null);
        setEditing((prev) =>
          prev
            ? {
                ...prev,
                phone: null,
                email: null,
                identity_number: null,
                contacts_redacted: true,
              }
            : null,
        );
        void qc.cancelQueries({ queryKey: ["stakeholders", projectId] });
        qc.removeQueries({ queryKey: ["stakeholders", projectId] });
        qc.removeQueries({ queryKey: ["stakeholder-analytics", projectId] });
        qc.removeQueries({ queryKey: ["stakeholder-matrix", projectId] });
        void qc.invalidateQueries({ queryKey: ["member-permissions", projectId] });
      } else if (res.exportedCount != null && res.exportedCount !== listData.count) {
        invalidateAll();
      }
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      const code = err instanceof ApiRequestError ? err.code : undefined;
      const msg = code
        ? t(`stakeholderIdentity.${code}`, err instanceof Error ? err.message : "")
        : err instanceof Error
          ? err.message
          : t("stakeholderRegister.exportError", "دریافت فایل اکسل ناموفق بود.");
      toast.error(msg);
      if (err instanceof ApiRequestError && err.status === 403) {
        void qc.cancelQueries({ queryKey: ["stakeholders", projectId] });
        qc.removeQueries({ queryKey: ["stakeholders", projectId] });
        qc.removeQueries({ queryKey: ["stakeholder-analytics", projectId] });
        qc.removeQueries({ queryKey: ["stakeholder-matrix", projectId] });
        void qc.invalidateQueries({ queryKey: ["member-permissions", projectId] });
      }
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
        setExporting(false);
      }
    }
  };

  if (projectLoading || !permReady) return <LoadingSkeleton rows={8} />;
  if (!project) return <NotFoundState title={t("common.projectNotFound")} />;
  if (!canView) return <AccessDenied />;

  const rows = listData?.results ?? [];
  const totalCount = listData?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const fromRow = totalCount === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const toRow = Math.min(totalCount, safePage * pageSize);

  // Build role filter options: All + 10 confirmed roles + any legacy unknown roles seen in analytics + No role
  const canonicalOptions = getRoleOptions(t);
  const legacyRolesFromAnalytics = (analyticsData?.role_status_distribution ?? [])
    .filter(
      (b) =>
        Boolean(b.normalized_role) &&
        !canonicalOptions.some((o) => o.value === b.normalized_role),
    )
    .map((b) => {
      legacyRoleLabelsRef.current.set(b.normalized_role, b.role);
      return { value: b.normalized_role, label: b.role };
    });

  const retainedSelectedLegacyRole =
    roleFilter &&
    roleFilter !== EMPTY_ROLE_FILTER &&
    !canonicalOptions.some((o) => o.value === roleFilter) &&
    !legacyRolesFromAnalytics.some((o) => o.value === roleFilter)
      ? [
          {
            value: roleFilter,
            label: legacyRoleLabelsRef.current.get(roleFilter) ?? roleFilter,
          },
        ]
      : [];

  const roleFilterOptions = [
    { value: ALL_VALUE, label: t("stakeholderRegister.allOption", "همه") },
    ...canonicalOptions,
    ...legacyRolesFromAnalytics,
    ...retainedSelectedLegacyRole,
    { value: EMPTY_ROLE_FILTER, label: t("stakeholderRegister.noRole", "بدون نقش") },
  ];

  const statusFilterOptions = [
    { value: ALL_VALUE, label: t("stakeholderRegister.allOption", "همه") },
    { value: "active", label: t("centralData.statusActive", "فعال") },
    { value: "inactive", label: t("centralData.statusInactive", "غیرفعال") },
  ];

  const entityTypeFilterOptions = [
    { value: ALL_VALUE, label: t("stakeholderRegister.allOption", "همه") },
    { value: "person", label: label("person") },
    { value: "organization", label: label("organization") },
  ];

  const ownerFilterOptions = [
    { value: ALL_VALUE, label: t("stakeholderRegister.allOption", "همه") },
    { value: UNASSIGNED_VALUE, label: t("stakeholderRegister.unassigned", "تعیین نشده") },
    ...activeMembers.map((m) => ({
      value: String(m.user_id),
      label: (m.full_name || "").trim() || t("stakeholderRegister.unassigned", "تعیین نشده"),
    })),
  ];

  const issueFilterOptions = [
    { value: ALL_VALUE, label: t("stakeholderRegister.allOption", "همه") },
    { value: "missing_role", label: t("stakeholderRegister.issues.missing_role", "بدون نقش") },
    { value: "missing_owner", label: t("stakeholderRegister.issues.missing_owner", "مسئول نیازمند تعیین") },
    { value: "missing_scores", label: t("stakeholderRegister.issues.missing_scores", "ارزیابی ناقص") },
    { value: "missing_need", label: t("stakeholderRegister.issues.missing_need", "نیاز ارتباطی نامشخص") },
    ...(canViewSensitive
      ? [
          { value: "no_contact", label: t("stakeholderRegister.issues.no_contact", "فاقد راه تماس") },
          {
            value: "invalid_contact",
            label: t("stakeholderRegister.issues.invalid_contact", "تماس نیازمند اصلاح"),
          },
        ]
      : []),
  ];

  const orderingOptions = [
    { value: "name", label: t("stakeholderRegister.orderNameAsc", "نام (صعودی)") },
    { value: "-name", label: t("stakeholderRegister.orderNameDesc", "نام (نزولی)") },
    { value: "role", label: t("stakeholderRegister.orderRoleAsc", "نقش (صعودی)") },
    { value: "status", label: t("stakeholderRegister.orderStatusAsc", "وضعیت (صعودی)") },
  ];

  return (
    <div className="space-y-6" data-testid="stakeholders-page">
      {/* Duplicate possible warning dialog */}
      <Dialog
        open={warningOpen}
        onOpenChange={(open) => {
          if (!write.isPending) setWarningOpen(open);
        }}
      >
        <DialogContent
          role="alertdialog"
          accentTone="warning"
          data-testid="stakeholder-duplicate-warning"
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            if (warningInvokerRef.current?.isConnected) {
              e.preventDefault();
              warningInvokerRef.current.focus();
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{label("stakeholder_possible_duplicate")}</DialogTitle>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              data-testid="stakeholder-duplicate-cancel"
              disabled={write.isPending}
              onClick={() => setWarningOpen(false)}
            >
              {label("cancel")}
            </Button>
            <Button
              type="button"
              data-testid="stakeholder-duplicate-confirm"
              variant="default"
              loading={write.isPending}
              disabled={write.isPending}
              onClick={() => {
                if (pendingWriteVars) {
                  write.mutate({
                    ...pendingWriteVars,
                    body: { ...pendingWriteVars.body, confirm_duplicate: true },
                  });
                }
              }}
            >
              {label("continue")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Accessible Delete Confirmation AlertDialog */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !lifecycle.isPending) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent
          tone="danger"
          data-testid="stakeholder-delete-dialog"
          onCloseAutoFocus={(e) => {
            if (deleteInvokerRef.current?.isConnected) {
              e.preventDefault();
              deleteInvokerRef.current.focus();
            }
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("stakeholderRegister.deleteDialogTitle", "حذف ذی‌نفع")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("stakeholderRegister.deleteDialogDescription", {
                name: deleteTarget?.name ?? "",
                defaultValue: `آیا از حذف «${deleteTarget?.name ?? ""}» مطمئن هستید؟`,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              autoFocus
              disabled={lifecycle.isPending}
              data-testid="stakeholder-delete-cancel"
            >
              {label("cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={lifecycle.isPending}
              data-testid="stakeholder-delete-confirm"
              onClick={(e) => {
                e.preventDefault();
                if (deleteTarget) {
                  lifecycle.mutate({ id: deleteTarget.id, restore: false });
                }
              }}
            >
              {label("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Accessible Restore Confirmation AlertDialog */}
      <AlertDialog
        open={Boolean(restoreTarget)}
        onOpenChange={(open) => {
          if (!open && !lifecycle.isPending) setRestoreTarget(null);
        }}
      >
        <AlertDialogContent
          tone="info"
          data-testid="stakeholder-restore-dialog"
          onCloseAutoFocus={(e) => {
            if (restoreInvokerRef.current?.isConnected) {
              e.preventDefault();
              restoreInvokerRef.current.focus();
            }
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("stakeholderRegister.restoreDialogTitle", "بازیابی ذی‌نفع حذف‌شده")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("stakeholderRegister.restoreDialogDescription", {
                name: restoreTarget?.name ?? "",
                defaultValue: `آیا از بازیابی «${restoreTarget?.name ?? ""}» مطمئن هستید؟`,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              autoFocus
              disabled={lifecycle.isPending}
              data-testid="stakeholder-restore-cancel"
            >
              {label("cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="default"
              disabled={lifecycle.isPending}
              data-testid="stakeholder-restore-confirm"
              onClick={(e) => {
                e.preventDefault();
                if (restoreTarget) {
                  lifecycle.mutate({ id: restoreTarget.id, restore: true });
                }
              }}
            >
              {label("restore")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Breadcrumb & Page Header */}
      <div>
        <Breadcrumb
          items={[
            { label: t("project.title"), href: `/${PATHS.PROJECT}` },
            {
              label: project.project_code || project.project_name,
              href: `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_OVERVIEW}`,
            },
            { label: t("centralData.stakeholders", "ذینفعان") },
          ]}
        />
        <div data-tour="stakeholders-header">
          <PageHeader
            accent="brand"
            icon={<Users />}
            title={t("centralData.stakeholders", "ذینفعان")}
            code={project.project_code || undefined}
            subtitle={project.project_name}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <ProductTourButton onClick={startTour} />
                {canExport ? (
                  <Button
                    type="button"
                    variant="outline"
                    data-testid="export-stakeholders-xlsx"
                    data-tour="stakeholders-export"
                    loading={exporting}
                    disabled={listFetching || listError || exporting || !listData}
                    onClick={() => void handleExport()}
                  >
                    {!exporting ? (
                      <FileSpreadsheet
                        className="size-4 text-success-600 dark:text-success-400"
                        aria-hidden="true"
                      />
                    ) : null}
                    <span>
                      {exporting
                        ? t("stakeholderRegister.exporting", "در حال تولید فایل…")
                        : t("stakeholderRegister.exportXlsx", "خروجی اکسل (XLSX)")}
                    </span>
                  </Button>
                ) : null}
                {canEdit ? (
                  <Button
                    type="button"
                    variant="default"
                    onClick={() => {
                      setEditing(null);
                      document
                        .getElementById("stakeholder-create-section")
                        ?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    <span>{t("centralData.addStakeholder", "افزودن ذینفع")}</span>
                  </Button>
                ) : null}
              </div>
            }
          />
        </div>
      </div>

      {/* Deleted History Notice (strictly gated by W + H) */}
      {notice && canEdit && canViewDeleted ? (
        <Alert
          variant="info"
          role="status"
          data-testid="stakeholder-deleted-history-notice"
        >
          <Info className="size-4" aria-hidden="true" />
          <div className="col-start-2 flex items-start justify-between gap-2">
            <AlertTitle className="col-start-auto">{label("history")}</AlertTitle>
            <Button type="button" variant="ghost" size="xs" onClick={() => setNotice(null)}>
              {label("close")}
            </Button>
          </div>
          <AlertDescription className="w-full pt-1">
            <ul className="w-full space-y-2">
              {notice.records.map((record) => (
                <li
                  key={record.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-card px-3 py-2 text-sm text-foreground"
                >
                  <span>
                    {record.name} · {formatRoleLabel(record.role, t)}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={lifecycle.isPending}
                    data-testid={`stakeholder-restore-btn-${record.id}`}
                    onClick={(e) => {
                      restoreInvokerRef.current = e.currentTarget;
                      setRestoreTarget({ id: record.id, name: record.name });
                    }}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    <span>{label("restore")}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Integrated R02-R05 Analytics & Filtered Matrix */}
      <StakeholderAnalyticsPanel
        analytics={analyticsData}
        matrix={matrixData}
        canViewSensitive={canViewSensitive}
        analyticsLoading={analyticsLoading}
        analyticsError={analyticsError}
        analyticsErrorObj={analyticsErrorObj}
        onRetryAnalytics={() => void refetchAnalytics()}
        matrixLoading={matrixLoading}
        matrixError={matrixError}
        matrixErrorObj={matrixErrorObj}
        onRetryMatrix={() => void refetchMatrix()}
        activeTab={analyticsTab}
        onTabChange={setAnalyticsTab}
        onSelectRoleStatus={(roleVal, statusVal) => {
          setRoleFilter(roleVal);
          setStatusFilter(statusVal);
          setPage(1);
        }}
        onSelectIssue={(issueVal) => {
          setIssueFilter(issueVal);
          setStatusFilter("active");
          setPage(1);
        }}
      />

      {/* Search & Multi-Facet Filter Landmark */}
      <search
        aria-label={t("stakeholderRegister.searchLabel", "جست‌وجو در نام یا سازمان")}
        className="velora-surface space-y-3 p-4 sm:p-5"
        data-testid="stakeholder-filters"
        data-tour="stakeholders-filters"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field
            name="stakeholder_search"
            label={t("stakeholderRegister.searchLabel", "جست‌وجو در نام یا سازمان")}
            htmlFor="stakeholder-search-input"
            className="sm:col-span-2"
          >
            {() => (
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 start-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="stakeholder-search-input"
                  name="q"
                  type="search"
                  enterKeyHint="search"
                  data-testid="stakeholder-search"
                  placeholder={t("stakeholderRegister.searchPlaceholder", "نام ذی‌نفع یا سازمان…")}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={queryText}
                  onChange={(e) => {
                    setQueryText(e.target.value);
                    setPage(1);
                  }}
                  className="ps-8"
                />
              </div>
            )}
          </Field>

          <Select
            id="stakeholder-filter-role"
            name="role_filter"
            data-testid="stakeholder-filter-role"
            label={t("stakeholderRegister.filterRole", "نقش")}
            value={roleFilter || ALL_VALUE}
            onChange={(e) => {
              setRoleFilter(e.target.value === ALL_VALUE ? "" : e.target.value);
              setPage(1);
            }}
            options={roleFilterOptions}
          />

          <Select
            id="stakeholder-filter-status"
            name="status_filter"
            data-testid="stakeholder-filter-status"
            label={t("stakeholderRegister.filterStatus", "وضعیت")}
            value={statusFilter || ALL_VALUE}
            onChange={(e) => {
              setStatusFilter(e.target.value === ALL_VALUE ? "" : e.target.value);
              setPage(1);
            }}
            options={statusFilterOptions}
          />

          <Select
            id="stakeholder-filter-entity-type"
            name="entity_type_filter"
            data-testid="stakeholder-filter-entity-type"
            label={t("stakeholderRegister.filterEntityType", "نوع هویت")}
            value={entityTypeFilter || ALL_VALUE}
            onChange={(e) => {
              setEntityTypeFilter(e.target.value === ALL_VALUE ? "" : e.target.value);
              setPage(1);
            }}
            options={entityTypeFilterOptions}
          />

          <Select
            id="stakeholder-filter-owner"
            name="owner_filter"
            data-testid="stakeholder-filter-owner"
            label={t("stakeholderRegister.filterOwner", "مسئول رابطه")}
            value={ownerFilter || ALL_VALUE}
            onChange={(e) => {
              setOwnerFilter(e.target.value === ALL_VALUE ? "" : e.target.value);
              setPage(1);
            }}
            options={ownerFilterOptions}
          />

          <Select
            id="stakeholder-filter-issue"
            name="issue_filter"
            data-testid="stakeholder-filter-issue"
            label={t("stakeholderRegister.filterIssue", "شاخص کیفیت")}
            value={issueFilter || ALL_VALUE}
            onChange={(e) => {
              setIssueFilter(
                e.target.value === ALL_VALUE ? "" : (e.target.value as StakeholderIssueCode),
              );
              setPage(1);
            }}
            options={issueFilterOptions}
          />

          <Select
            id="stakeholder-ordering"
            name="ordering"
            data-testid="stakeholder-ordering"
            label={t("stakeholderRegister.ordering", "مرتب‌سازی")}
            value={ordering}
            onChange={(e) => {
              setOrdering(e.target.value as StakeholderOrdering);
              setPage(1);
            }}
            options={orderingOptions}
          />
        </div>

        {hasActiveFilters ? (
          <div className="flex justify-end pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="stakeholders-clear-filters"
              onClick={clearAllFilters}
            >
              {t("stakeholderRegister.clearFilters", "پاک‌کردن فیلترها")}
            </Button>
          </div>
        ) : null}
      </search>

      {/* Register List / Empty / Loading / Error */}
      <section
        aria-label={t("centralData.stakeholders", "ذینفعان")}
        className="space-y-3"
        data-tour="stakeholders-table"
      >
        {listLoading || needsPageReconcile ? (
          <LoadingSkeleton rows={6} />
        ) : listError ? (
          <QueryErrorState
            message={t("stakeholderRegister.loadErrorTitle", "بارگذاری فهرست ذی‌نفعان ناموفق بود")}
            error={listErrorObj}
            onRetry={() => void refetchList()}
          />
        ) : rows.length === 0 ? (
          <EmptyState
            variant="blueprint"
            icon={<Users />}
            title={
              hasActiveFilters
                ? t("stakeholderRegister.noResultsTitle", "نتیجه‌ای پیدا نشد")
                : t("stakeholderRegister.emptyTitle", "هنوز ذی‌نفعی ثبت نشده است")
            }
            description={
              hasActiveFilters
                ? t("stakeholderRegister.noResultsDescription", "با فیلترهای فعلی ردیفی یافت نشد.")
                : t(
                    "stakeholderRegister.emptyDescription",
                    "اولین ذی‌نفع این پروژه را ثبت کنید.",
                  )
            }
            action={
              hasActiveFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  data-testid="stakeholders-empty-clear-filters"
                  onClick={clearAllFilters}
                >
                  {t("stakeholderRegister.clearFilters", "پاک‌کردن فیلترها")}
                </Button>
              ) : canEdit ? (
                <Button
                  type="button"
                  variant="default"
                  onClick={() =>
                    document
                      .getElementById("stakeholder-create-section")
                      ?.scrollIntoView({ behavior: "smooth", block: "start" })
                  }
                >
                  {t("centralData.addStakeholder", "افزودن ذینفع")}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <StakeholderRegisterList
              rows={rows}
              canEdit={canEdit}
              canViewSensitive={canViewSensitive}
              busy={write.isPending || lifecycle.isPending}
              onEdit={(s, invoker) => {
                editInvokerRef.current = invoker ?? null;
                setFormError("");
                setFormFieldErrors({});
                setWarningOpen(false);
                setPendingWriteVars(null);
                setEditing(s);
              }}
              onDeleteRequest={(s, invoker) => {
                deleteInvokerRef.current = invoker ?? null;
                setDeleteTarget(s);
              }}
            />

            {/* Pagination Footer */}
            <nav
              aria-label={t("project.list.pagination", "صفحه‌بندی")}
              className="velora-surface flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs text-muted-foreground"
              data-testid="stakeholder-pagination"
            >
              <p className="tabular-nums" aria-live="polite" aria-atomic="true">
                {t("stakeholderRegister.showingRange", {
                  from: fmt(fromRow) as unknown as number,
                  to: fmt(toRow) as unknown as number,
                  total: fmt(totalCount) as unknown as number,
                  defaultValue: `نمایش ${fmt(fromRow)} تا ${fmt(toRow)} از ${fmt(totalCount)} ذی‌نفع`,
                })}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="stakeholder-page-size" className="text-xs">
                  {t("stakeholderRegister.pageSize", "تعداد در صفحه")}
                </label>
                <select
                  id="stakeholder-page-size"
                  data-testid="stakeholder-page-size"
                  value={String(pageSize)}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className={cn(fieldStyles, "h-8 py-0 px-2 text-xs text-foreground tabular-nums")}
                >
                  {!([10, 25, 50, 100] as number[]).includes(pageSize) ? (
                    <option value={String(pageSize)}>{fmt(pageSize)}</option>
                  ) : null}
                  <option value="10">{fmt(10)}</option>
                  <option value="25">{fmt(25)}</option>
                  <option value="50">{fmt(50)}</option>
                  <option value="100">{fmt(100)}</option>
                </select>
                <span className="whitespace-nowrap rounded-lg border border-border/75 bg-muted/40 px-2.5 py-1.5 text-xs font-medium text-muted-foreground tabular-nums">
                  {t("stakeholderRegister.pageOf", {
                    page: fmt(safePage) as unknown as number,
                    totalPages: fmt(totalPages) as unknown as number,
                    defaultValue: `صفحه ${fmt(safePage)} از ${fmt(totalPages)}`,
                  })}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="stakeholder-page-prev"
                  disabled={safePage <= 1 || listFetching}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
                  <span>{t("stakeholderRegister.prevPage", "صفحه قبل")}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="stakeholder-page-next"
                  disabled={safePage >= totalPages || listFetching}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  <span>{t("stakeholderRegister.nextPage", "صفحه بعد")}</span>
                  <ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
                </Button>
              </div>
            </nav>
          </>
        )}
      </section>

      {/* Communication Plans Section */}
      <CommunicationPlansSection
        projectId={projectId}
        plans={plansData?.results ?? []}
        plansLoading={plansLoading}
        plansError={plansError}
        plansErrorObj={plansErrorObj}
        onRetryPlans={() => void refetchPlans()}
        activeStakeholders={activeStakeholdersData?.results ?? []}
        stakeholdersLoading={activeStakeholdersLoading}
        stakeholdersError={activeStakeholdersError}
        onRetryStakeholders={() => void refetchActiveStakeholders()}
        canEdit={canEdit}
      />

      {/* Create Form (inline) & Edit Form (modal Dialog) */}
      {canEdit ? (
        <>
          {!editing ? (
            <div
              id="stakeholder-create-section"
              className="velora-surface scroll-mt-32 p-5 sm:p-6"
            >
              <StakeholderForm
                key={`${projectId}-${generation}`}
                members={members}
                membersLoading={membersLoading}
                membersError={membersError}
                onRetryMembers={() => void refetchMembers()}
                canViewSensitive={canViewSensitive}
                pending={write.isPending}
                serverError={formError}
                serverFieldErrors={formFieldErrors}
                serverErrorSeq={formErrorSeq}
                onClearFieldError={(field) =>
                  setFormFieldErrors((prev) => {
                    if (!prev[field]) return prev;
                    const next = { ...prev };
                    delete next[field];
                    return next;
                  })
                }
                onDirty={() => {
                  setFormError("");
                  setPendingWriteVars(null);
                  setWarningOpen(false);
                }}
                submit={(body) => write.mutate({ body })}
              />
            </div>
          ) : null}

          {editing ? (
            <Dialog
              open
              onOpenChange={(open) => {
                if (!open && !write.isPending) {
                  setEditing(null);
                  setFormError("");
                  setFormFieldErrors({});
                  setPendingWriteVars(null);
                  setWarningOpen(false);
                }
              }}
            >
              <DialogContent
                className="max-h-[90vh] max-w-2xl overflow-y-auto"
                aria-describedby={undefined}
                onCloseAutoFocus={(e) => {
                  if (editInvokerRef.current?.isConnected) {
                    e.preventDefault();
                    editInvokerRef.current.focus();
                  }
                }}
              >
                <DialogHeader>
                  <DialogTitle>{label("edit")}</DialogTitle>
                </DialogHeader>
                <StakeholderForm
                  key={editing.id}
                  row={editing}
                  members={members}
                  membersLoading={membersLoading}
                  membersError={membersError}
                  onRetryMembers={() => void refetchMembers()}
                  canViewSensitive={canViewSensitive}
                  pending={write.isPending}
                  serverError={formError}
                  serverFieldErrors={formFieldErrors}
                  serverErrorSeq={formErrorSeq}
                  onClearFieldError={(field) =>
                    setFormFieldErrors((prev) => {
                      if (!prev[field]) return prev;
                      const next = { ...prev };
                      delete next[field];
                      return next;
                    })
                  }
                  onDirty={() => {
                    setFormError("");
                    setPendingWriteVars(null);
                    setWarningOpen(false);
                  }}
                  onCancel={() => {
                    setEditing(null);
                    setFormError("");
                    setFormFieldErrors({});
                  }}
                  submit={(body) => write.mutate({ id: editing.id, body })}
                />
              </DialogContent>
            </Dialog>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export default function ProjectStakeholdersPage() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  // T055: Cancel & evict prior project/account caches ONLY for non-current projects or accounts
  // (StrictMode-safe: never cancels queries belonging to the newly mounted projectId/userId).
  useEffect(() => {
    const currentUserId = user?.id != null ? String(user.id) : undefined;
    const isStaleScope = (q: { queryKey: readonly unknown[] }) => {
      const k = q.queryKey;
      const isStakeholderKey =
        k[0] === "stakeholders" ||
        k[0] === "stakeholder-matrix" ||
        k[0] === "stakeholder-analytics" ||
        k[0] === "communication-plans";
      if (!isStakeholderKey) return false;
      const keyProjectId = k[1];
      const keyUserId = k[2] != null ? String(k[2]) : undefined;
      return keyProjectId !== projectId || (keyUserId != null && keyUserId !== currentUserId);
    };
    void qc.cancelQueries({ predicate: isStaleScope });
    qc.removeQueries({ predicate: isStaleScope });
  }, [projectId, user?.id, qc]);

  return (
    <div className="w-full min-w-0 px-4 py-5 sm:px-6 sm:py-6">
      <ProjectProvider projectId={projectId!}>
        <StakeholdersContent key={`${projectId ?? ""}-${user?.id ?? ""}`} />
      </ProjectProvider>
    </div>
  );
}
