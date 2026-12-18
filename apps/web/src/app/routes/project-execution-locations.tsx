import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Edit3,
  FolderPlus,
  Layers,
  MapPin,
  Plus,
  Power,
  Search,
  Trash2,
} from "lucide-react";
import {
  ProjectProvider,
  usePermission,
  useProject,
} from "@/app/contexts/project-context";
import {
  useCreateExecutionLocation,
  useDeleteExecutionLocation,
  useExecutionLocationsQuery,
  useUpdateExecutionLocation,
} from "@/app/hooks/queries";
import { ApiRequestError } from "@/app/lib/api-client";
import {
  EXECUTION_LOCATION_TYPES,
  SUGGESTED_CHILD_LOCATION_TYPE,
  type ExecutionLocation,
  type ExecutionLocationPayload,
  type ExecutionLocationType,
} from "@/app/lib/api/execution-locations";
import { PATHS } from "@/app/routeVars";
import { Button, Field, Input, Select, TextArea, ToggleSwitch } from "@/components/form";
import { AccessDenied, NotFoundState } from "@/components/layout/empty-state";
import { Breadcrumb, LoadingSkeleton, PageHeader } from "@/components/layout/page-header";
import { Modal } from "@/components/overlay/modal";
import { useToast } from "@/components/ui/toast";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildExecutionLocationsTour } from "@/components/tour/completed-tours";

interface LocationFormState {
  parent: string;
  code: string;
  name: string;
  location_type: ExecutionLocationType;
  grid_axis: string;
  elevation: string;
  sort_order: string;
  description: string;
  is_active: boolean;
}

const ROOT_PARENT_VALUE = "__root__";
const ALL_TYPES_VALUE = "__all__";

const EMPTY_FORM: LocationFormState = {
  parent: "",
  code: "",
  name: "",
  location_type: "parcel",
  grid_axis: "",
  elevation: "",
  sort_order: "0",
  description: "",
  is_active: true,
};

function extractApiErrorMessage(
  err: unknown,
  t: (k: string, defaultValue?: string) => string,
): string {
  const translateCode = (codeKey: string): string | null => {
    if (!codeKey) return null;
    const key = `executionLocations.errors.${codeKey}`;
    const translated = t(key, "");
    return translated && translated !== key ? translated : null;
  };

  if (err instanceof ApiRequestError) {
    if (typeof err.code === "string" && err.code) {
      const translated = translateCode(err.code);
      if (translated) return translated;
    }
    const body = err.details as Record<string, unknown> | undefined;
    if (body && typeof body === "object") {
      if (typeof body.code === "string") {
        const translated = translateCode(body.code);
        if (translated) return translated;
      }
      for (const field of ["code", "parent", "location_type", "name", "detail", "non_field_errors"]) {
        const val = body[field];
        if (Array.isArray(val) && val.length > 0) {
          const first = val[0];
          if (typeof first === "string") {
            const byCode = translateCode(first);
            if (byCode) return byCode;
            return first;
          }
          if (first && typeof first === "object" && "code" in first) {
            const codeKey = String((first as { code?: string }).code ?? "");
            const translated = translateCode(codeKey);
            if (translated) return translated;
          }
        } else if (typeof val === "string" && val.trim()) {
          const byCode = translateCode(val.trim());
          if (byCode) return byCode;
          return val;
        }
      }
    }
    if (err.message) return err.message;
  }
  return t("executionLocations.errors.generic", "خطا در ذخیره موقعیت اجرای فعالیت.");
}

function collectDescendantIds(
  rootId: string,
  allLocations: ExecutionLocation[],
): Set<string> {
  const result = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const loc of allLocations) {
      if (loc.parent && result.has(loc.parent) && !result.has(loc.id)) {
        result.add(loc.id);
        changed = true;
      }
    }
  }
  return result;
}

function ExecutionLocationsContent() {
  const { t, i18n } = useTranslation();
  const isRtl = (i18n.language || "fa").startsWith("fa");
  const { projectId, project, isLoading: projectLoading } = useProject();
  const tourSteps = useMemo(() => buildExecutionLocationsTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "project-execution-locations",
    steps: tourSteps,
    autoStart: false,
  });
  const { has } = usePermission(projectId);
  const canView = has("view_project");
  const toast = useToast();

  const { data, isLoading, isError, refetch } = useExecutionLocationsQuery(
    projectId,
    undefined,
    { enabled: Boolean(projectId) && canView },
  );

  const createMutation = useCreateExecutionLocation(projectId ?? "");
  const updateMutation = useUpdateExecutionLocation(projectId ?? "");
  const deleteMutation = useDeleteExecutionLocation(projectId ?? "");

  const allLocations = data?.results ?? [];
  const canManage = Boolean(data?.can_manage ?? has("edit_project"));

  // Filter & tree state
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingLocation, setEditingLocation] = useState<ExecutionLocation | null>(null);
  const [form, setForm] = useState<LocationFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<ExecutionLocation | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const byId = useMemo(() => {
    const map = new Map<string, ExecutionLocation>();
    for (const loc of allLocations) map.set(loc.id, loc);
    return map;
  }, [allLocations]);

  const hasFilters = Boolean(search.trim() || typeFilter || statusFilter !== "all");

  // Auto-expand matching branches whenever filters change so matches and their
  // ancestors appear immediately; explicit collapse/expand actions still apply afterward.
  useEffect(() => {
    setCollapsedIds(new Set());
  }, [search, typeFilter, statusFilter]);

  // First compute the filtered tree (preserving ancestor context when filtering)
  const { filteredTree, visibleChildrenCount } = useMemo(() => {
    let subset: ExecutionLocation[];
    if (!hasFilters) {
      subset = allLocations;
    } else {
      const q = search.trim().toLowerCase();
      const matchedIds = new Set<string>();
      for (const loc of allLocations) {
        if (typeFilter && loc.location_type !== typeFilter) continue;
        if (statusFilter === "active" && !loc.is_effectively_active) continue;
        if (statusFilter === "inactive" && loc.is_effectively_active) continue;
        if (q) {
          const hay = `${loc.name} ${loc.code} ${loc.grid_axis} ${loc.elevation} ${loc.full_path} ${loc.full_code_path}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        matchedIds.add(loc.id);
      }

      // Include ancestors so tree hierarchy remains intelligible
      const keepIds = new Set<string>(matchedIds);
      for (const id of matchedIds) {
        let curr = byId.get(id)?.parent ?? null;
        while (curr) {
          keepIds.add(curr);
          curr = byId.get(curr)?.parent ?? null;
        }
      }
      subset = allLocations.filter((loc) => keepIds.has(loc.id));
    }

    const childCounts = new Map<string, number>();
    for (const loc of subset) {
      if (loc.parent) {
        childCounts.set(loc.parent, (childCounts.get(loc.parent) ?? 0) + 1);
      }
    }
    return { filteredTree: subset, visibleChildrenCount: childCounts };
  }, [allLocations, byId, hasFilters, search, statusFilter, typeFilter]);

  // Apply explicit expand/collapse state consistently whether filtered or unfiltered
  const visibleLocations = useMemo(() => {
    return filteredTree.filter((loc) => {
      let currParent = loc.parent;
      while (currParent) {
        if (collapsedIds.has(currParent)) return false;
        currParent = byId.get(currParent)?.parent ?? null;
      }
      return true;
    });
  }, [filteredTree, byId, collapsedIds]);

  const collapsibleParentIds = useMemo(() => {
    const ids: string[] = [];
    for (const loc of filteredTree) {
      if ((visibleChildrenCount.get(loc.id) ?? 0) > 0) {
        ids.push(loc.id);
      }
    }
    return ids;
  }, [filteredTree, visibleChildrenCount]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => setCollapsedIds(new Set());
  const collapseAll = () => {
    setCollapsedIds(new Set(collapsibleParentIds));
  };

  const openCreateRoot = () => {
    setEditingLocation(null);
    setForm({
      ...EMPTY_FORM,
      location_type: "parcel",
      sort_order: String(allLocations.filter((l) => !l.parent).length + 1),
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openCreateChild = (parentLoc: ExecutionLocation) => {
    setEditingLocation(null);
    const suggestedType = SUGGESTED_CHILD_LOCATION_TYPE[parentLoc.location_type] ?? "zone";
    setForm({
      ...EMPTY_FORM,
      parent: parentLoc.id,
      location_type: suggestedType,
      sort_order: String(parentLoc.children_count + 1),
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (loc: ExecutionLocation) => {
    setEditingLocation(loc);
    setForm({
      parent: loc.parent ?? "",
      code: loc.code,
      name: loc.name,
      location_type: loc.location_type,
      grid_axis: loc.grid_axis || "",
      elevation: loc.elevation || "",
      sort_order: String(loc.sort_order ?? 0),
      description: loc.description || "",
      is_active: loc.is_active,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const disallowedParentIds = useMemo(() => {
    if (!editingLocation) return new Set<string>();
    return collectDescendantIds(editingLocation.id, allLocations);
  }, [editingLocation, allLocations]);

  const parentOptions = useMemo(() => {
    const opts = [
      {
        value: ROOT_PARENT_VALUE,
        label: t("executionLocations.fields.parentRoot", "— ریشه (بدون والد) —"),
      },
    ];
    for (const loc of allLocations) {
      if (disallowedParentIds.has(loc.id)) continue;
      if (loc.depth >= 5) continue; // Cannot add children under depth 5 (level 6)
      const isCurrentHistoricalParent = Boolean(
        editingLocation && editingLocation.parent === loc.id,
      );
      if (!loc.is_effectively_active && !isCurrentHistoricalParent) continue;
      const inactiveTag = !loc.is_effectively_active
        ? ` — ${t("executionLocations.badges.inactive", "غیرفعال")}`
        : "";
      opts.push({
        value: loc.id,
        label: `${loc.full_path} (${loc.code})${inactiveTag}`,
      });
    }
    return opts;
  }, [allLocations, disallowedParentIds, editingLocation, t]);

  const locationTypeOptions = useMemo(
    () =>
      EXECUTION_LOCATION_TYPES.map((lt) => ({
        value: lt,
        label: t(`executionLocations.types.${lt}`, lt),
      })),
    [t],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const payload: ExecutionLocationPayload = {
      parent: form.parent || null,
      code: form.code.trim(),
      name: form.name.trim(),
      location_type: form.location_type,
      grid_axis: form.grid_axis.trim(),
      elevation: form.elevation.trim(),
      description: form.description.trim(),
      sort_order: Number(form.sort_order) || 0,
      is_active: form.is_active,
    };

    try {
      if (editingLocation) {
        await updateMutation.mutateAsync({
          locationId: editingLocation.id,
          payload,
        });
        toast.success(t("executionLocations.messages.updated", "موقعیت به‌روزرسانی شد."));
      } else {
        await createMutation.mutateAsync(payload);
        toast.success(t("executionLocations.messages.created", "موقعیت ایجاد شد."));
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(extractApiErrorMessage(err, (k, d) => t(k, d ?? "")));
    }
  };

  const handleToggleActive = async (loc: ExecutionLocation) => {
    try {
      await updateMutation.mutateAsync({
        locationId: loc.id,
        payload: { is_active: !loc.is_active },
      });
      toast.success(
        loc.is_active
          ? t("executionLocations.messages.deactivated", "موقعیت غیرفعال شد.")
          : t("executionLocations.messages.activated", "موقعیت فعال شد."),
      );
    } catch (err) {
      toast.error(extractApiErrorMessage(err, (k, d) => t(k, d ?? "")));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      toast.success(t("executionLocations.messages.deleted", "موقعیت حذف شد."));
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(extractApiErrorMessage(err, (k, d) => t(k, d ?? "")));
    }
  };

  if (projectLoading) return <LoadingSkeleton />;
  if (!project) return <NotFoundState />;
  if (!canView) return <AccessDenied />;

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-5">
      <Breadcrumb
        items={[
          { label: t("nav.projects", "پروژه‌ها"), href: `/${PATHS.PROJECT}` },
          {
            label: project.project_name,
            href: `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_OVERVIEW}`,
          },
          { label: t("nav.projectField", "کارگاه") },
          { label: t("executionLocations.title", "موقعیت اجرای فعالیت") },
        ]}
      />

      <div data-tour="execution-locations-header">
        <PageHeader
          title={t("executionLocations.title", "موقعیت اجرای فعالیت")}
          subtitle={t(
            "executionLocations.subtitle",
            "تعریف و مدیریت ساختار شکست مکانی پروژه (LBS) شامل قطعه، فاز، بلوک، طبقه، زون، فضا و محور/تراز.",
          )}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <ProductTourButton onClick={startTour} />
              {canManage ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={openCreateRoot}
                  data-testid="add-root-location-btn"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  {t("executionLocations.addRoot", "افزودن موقعیت جدید")}
                </Button>
              ) : null}
            </div>
          }
        />
      </div>

      {!canManage ? (
        <div
          role="status"
          className="rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-sm text-muted-foreground"
        >
          {t(
            "executionLocations.readOnlyNotice",
            "شما دسترسی مشاهده ساختار مکانی پروژه را دارید.",
          )}
        </div>
      ) : null}

      {/* Toolbar: Search, Type Filter, Status Filter, Expand/Collapse */}
      <div data-tour="execution-locations-toolbar" className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3.5 shadow-xs">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="input-executionLocationSearch"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(
              "executionLocations.searchPlaceholder",
              "جستجو بر اساس عنوان، کد، محور/آکس یا مسیر...",
            )}
            className="ps-9"
          />
        </div>

        <div className="w-44">
          <Select
            id="select-executionLocationTypeFilter"
            name="executionLocationTypeFilter"
            value={typeFilter || ALL_TYPES_VALUE}
            onChange={(e) =>
              setTypeFilter(
                e.target.value === ALL_TYPES_VALUE ? "" : e.target.value,
              )
            }
            options={[
              {
                value: ALL_TYPES_VALUE,
                label: t("executionLocations.allTypes", "همه نوع‌ها"),
              },
              ...locationTypeOptions,
            ]}
          />
        </div>

        <div className="w-36">
          <Select
            id="select-executionLocationStatusFilter"
            name="executionLocationStatusFilter"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | "active" | "inactive")
            }
            options={[
              { value: "all", label: t("executionLocations.statusAll", "همه وضعیت‌ها") },
              { value: "active", label: t("executionLocations.statusActive", "فعال") },
              { value: "inactive", label: t("executionLocations.statusInactive", "غیرفعال") },
            ]}
          />
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={expandAll}
            disabled={collapsedIds.size === 0}
          >
            {t("executionLocations.expandAll", "باز کردن همه")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={collapseAll}
            disabled={collapsibleParentIds.length === 0}
          >
            {t("executionLocations.collapseAll", "بستن همه")}
          </Button>
        </div>
      </div>

      {/* Location Tree List */}
      <div data-tour="execution-locations-tree">
      {isLoading ? (
        <LoadingSkeleton />
      ) : isError ? (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-center">
          <p className="text-sm text-destructive">
            {t("executionLocations.errors.generic", "خطا در بارگذاری موقعیت‌ها.")}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => refetch()}
          >
            {t("common.retry", "تلاش مجدد")}
          </Button>
        </div>
      ) : allLocations.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
          <div className="mb-3 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <MapPin className="size-6" aria-hidden="true" />
          </div>
          <h3 className="text-base font-semibold text-foreground">
            {t(
              "executionLocations.emptyTitle",
              "هنوز موقعیت اجرای فعالیتی برای این پروژه تعریف نشده است",
            )}
          </h3>
          <p className="mt-1 max-w-lg text-sm text-muted-foreground">
            {t(
              "executionLocations.emptyDescription",
              "ساختار مکانی کارگاه (قطعه، بلوک، طبقه، زون و فضا) را تعریف کنید تا سرپرستان در گزارش‌های اجرایی موقعیت دقیق فعالیت‌ها را انتخاب کنند.",
            )}
          </p>
          {canManage ? (
            <Button
              type="button"
              size="sm"
              className="mt-4"
              onClick={openCreateRoot}
            >
              <Plus className="size-4" aria-hidden="true" />
              {t("executionLocations.addRoot", "افزودن موقعیت جدید")}
            </Button>
          ) : null}
        </div>
      ) : visibleLocations.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          {t("executionLocations.emptyFiltered", "هیچ موقعیتی با فیلترهای انتخاب‌شده یافت نشد.")}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          <div className="divide-y divide-border">
            {visibleLocations.map((loc) => {
              const isCollapsed = collapsedIds.has(loc.id);
              const hasVisibleChildren = (visibleChildrenCount.get(loc.id) ?? 0) > 0;
              const CollapseIcon = isCollapsed
                ? isRtl
                  ? ChevronLeft
                  : ChevronRight
                : ChevronDown;

              return (
                <div
                  key={loc.id}
                  data-testid={`execution-location-row-${loc.code}`}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/35 ${
                    !loc.is_effectively_active ? "bg-muted/20 opacity-80" : ""
                  }`}
                >
                  <div
                    className="flex min-w-0 flex-1 items-start gap-2.5"
                    style={{ paddingInlineStart: `${loc.depth * 24}px` }}
                  >
                    <button
                      type="button"
                      onClick={() => hasVisibleChildren && toggleCollapse(loc.id)}
                      disabled={!hasVisibleChildren}
                      aria-expanded={hasVisibleChildren ? !isCollapsed : undefined}
                      aria-label={
                        isCollapsed
                          ? t("executionLocations.actions.expandNode", {
                              name: loc.name,
                              defaultValue: `باز کردن زیرمجموعه‌های ${loc.name}`,
                            })
                          : t("executionLocations.actions.collapseNode", {
                              name: loc.name,
                              defaultValue: `بستن زیرمجموعه‌های ${loc.name}`,
                            })
                      }
                      className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border border-transparent text-muted-foreground ${
                        hasVisibleChildren
                          ? "hover:border-border hover:bg-muted hover:text-foreground"
                          : "cursor-default opacity-30"
                      }`}
                    >
                      <CollapseIcon className="size-4" aria-hidden="true" />
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-foreground">
                          {loc.code}
                        </span>
                        <span className="font-medium text-foreground">{loc.name}</span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                          <Layers className="size-3" aria-hidden="true" />
                          {t(`executionLocations.types.${loc.location_type}`, loc.location_type)}
                        </span>
                        {loc.is_effectively_active ? (
                          <span className="inline-flex rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                            {t("executionLocations.badges.active", "فعال")}
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
                            {loc.is_active
                              ? t("executionLocations.badges.parentInactive", "والد غیرفعال")
                              : t("executionLocations.badges.inactive", "غیرفعال")}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        {loc.depth > 0 ? (
                          <span className="truncate">{loc.full_path}</span>
                        ) : null}
                        {loc.grid_axis ? (
                          <span className="inline-flex items-center gap-1">
                            <Compass className="size-3" aria-hidden="true" />
                            {t("executionLocations.fields.gridAxis", "آکس")}: {loc.grid_axis}
                          </span>
                        ) : null}
                        {loc.elevation ? (
                          <span>
                            {t("executionLocations.fields.elevation", "تراز")}:{" "}
                            <span dir="ltr" className="inline-block font-mono">
                              {loc.elevation}
                            </span>
                          </span>
                        ) : null}
                        {loc.usage_count > 0 ? (
                          <span>
                            {t("executionLocations.badges.inUse", {
                              count: loc.usage_count,
                              defaultValue: `${loc.usage_count} فعالیت`,
                            })}
                          </span>
                        ) : null}
                      </div>

                      {loc.description ? (
                        <p className="text-xs text-muted-foreground/90">{loc.description}</p>
                      ) : null}
                    </div>
                  </div>

                  {canManage ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {loc.depth < 5 && loc.is_effectively_active ? (
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => openCreateChild(loc)}
                          title={t("executionLocations.addChild", "افزودن زیرموقعیت")}
                        >
                          <FolderPlus className="size-3.5" aria-hidden="true" />
                          <span className="hidden sm:inline">
                            {t("executionLocations.addChild", "افزودن زیرموقعیت")}
                          </span>
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => openEdit(loc)}
                        title={t("executionLocations.actions.edit", "ویرایش")}
                      >
                        <Edit3 className="size-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => handleToggleActive(loc)}
                        title={
                          loc.is_active
                            ? t("executionLocations.actions.deactivate", "غیرفعال‌سازی")
                            : t("executionLocations.actions.activate", "فعال‌سازی")
                        }
                      >
                        <Power
                          className={`size-3.5 ${
                            loc.is_active ? "text-amber-600" : "text-emerald-600"
                          }`}
                          aria-hidden="true"
                        />
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => {
                          setDeleteTarget(loc);
                          setDeleteError(null);
                        }}
                        title={t("executionLocations.actions.delete", "حذف")}
                      >
                        <Trash2 className="size-3.5 text-destructive" aria-hidden="true" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}
      </div>

      {/* Create / Edit Modal */}
      <Modal
        idBase="executionLocationForm"
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={
          editingLocation
            ? t("executionLocations.editTitle", "ویرایش موقعیت اجرای فعالیت")
            : t("executionLocations.createTitle", "ایجاد موقعیت اجرای فعالیت")
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError ? (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {formError}
            </div>
          ) : null}

          <Field
            name="parent"
            label={t("executionLocations.fields.parent", "موقعیت والد")}
            htmlFor="select-locationParent"
          >
            {() => (
              <Select
                id="select-locationParent"
                name="parent"
                value={form.parent || ROOT_PARENT_VALUE}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    parent:
                      e.target.value === ROOT_PARENT_VALUE ? "" : e.target.value,
                  }))
                }
                options={parentOptions}
              />
            )}
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field
              name="code"
              label={`${t("executionLocations.fields.code", "کد موقعیت")} *`}
              htmlFor="input-locationCode"
            >
              {() => (
                <Input
                  id="input-locationCode"
                  required
                  maxLength={50}
                  dir="ltr"
                  value={form.code}
                  onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                  placeholder={t(
                    "executionLocations.fields.codePlaceholder",
                    "مثلاً: P10، B32، F02",
                  )}
                />
              )}
            </Field>

            <Field
              name="location_type"
              label={`${t("executionLocations.fields.locationType", "نوع موقعیت")} *`}
              htmlFor="select-locationType"
            >
              {() => (
                <Select
                  id="select-locationType"
                  name="location_type"
                  value={form.location_type}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      location_type: e.target.value as ExecutionLocationType,
                    }))
                  }
                  options={locationTypeOptions}
                />
              )}
            </Field>
          </div>

          <Field
            name="name"
            label={`${t("executionLocations.fields.name", "عنوان موقعیت")} *`}
            htmlFor="input-locationName"
          >
            {() => (
              <Input
                id="input-locationName"
                required
                maxLength={160}
                dir="auto"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder={t(
                  "executionLocations.fields.namePlaceholder",
                  "مثلاً: بلوک ۳۲، طبقه دوم، زون شمالی",
                )}
              />
            )}
          </Field>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field
              name="grid_axis"
              label={t("executionLocations.fields.gridAxis", "محور / آکس سازه‌ای")}
              htmlFor="input-locationGridAxis"
            >
              {() => (
                <Input
                  id="input-locationGridAxis"
                  maxLength={80}
                  dir="auto"
                  value={form.grid_axis}
                  onChange={(e) => setForm((f) => ({ ...f, grid_axis: e.target.value }))}
                  placeholder={t(
                    "executionLocations.fields.gridAxisPlaceholder",
                    "مثلاً: A-C / 1-4",
                  )}
                />
              )}
            </Field>

            <Field
              name="elevation"
              label={t("executionLocations.fields.elevation", "تراز ارتفاعی")}
              htmlFor="input-locationElevation"
            >
              {() => (
                <Input
                  id="input-locationElevation"
                  maxLength={40}
                  dir="ltr"
                  value={form.elevation}
                  onChange={(e) => setForm((f) => ({ ...f, elevation: e.target.value }))}
                  placeholder={t(
                    "executionLocations.fields.elevationPlaceholder",
                    "مثلاً: +6.40 m",
                  )}
                />
              )}
            </Field>

            <Field
              name="sort_order"
              label={t("executionLocations.fields.sortOrder", "ترتیب نمایش")}
              htmlFor="input-locationSortOrder"
            >
              {() => (
                <Input
                  id="input-locationSortOrder"
                  type="number"
                  min={0}
                  dir="ltr"
                  value={form.sort_order}
                  onChange={(e) => setForm((f) => ({ ...f, sort_order: e.target.value }))}
                />
              )}
            </Field>
          </div>

          <Field
            name="description"
            label={t("executionLocations.fields.description", "توضیحات")}
            htmlFor="input-locationDescription"
          >
            {() => (
              <TextArea
                id="input-locationDescription"
                name="description"
                rows={2}
                dir="auto"
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder={t(
                  "executionLocations.fields.descriptionPlaceholder",
                  "توضیحات تکمیلی درباره این موقعیت اجرایی...",
                )}
              />
            )}
          </Field>

          <ToggleSwitch
            id="toggle-locationActive"
            name="is_active"
            checked={form.is_active}
            onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
            label={t("executionLocations.fields.isActive", "فعال برای ثبت فعالیت جدید")}
          />

          <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setModalOpen(false)}
              disabled={isSubmitting}
            >
              {t("executionLocations.actions.cancel", "انصراف")}
            </Button>
            <Button type="submit" size="sm" disabled={isSubmitting}>
              {isSubmitting
                ? t("common.loading", "در حال ذخیره...")
                : t("executionLocations.actions.save", "ذخیره موقعیت")}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        idBase="executionLocationDelete"
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        title={t("executionLocations.actions.confirmDeleteTitle", "حذف موقعیت اجرای فعالیت")}
      >
        <div className="space-y-4">
          <p className="text-sm text-foreground">
            {t("executionLocations.actions.confirmDeleteBody", {
              name: deleteTarget?.name ?? "",
              defaultValue: `آیا از حذف موقعیت «${deleteTarget?.name ?? ""}» اطمینان دارید؟`,
            })}
          </p>
          {deleteError ? (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {deleteError}
            </div>
          ) : null}
          <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteMutation.isPending}
            >
              {t("executionLocations.actions.cancel", "انصراف")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleConfirmDelete}
              disabled={deleteMutation.isPending}
            >
              {t("executionLocations.actions.delete", "حذف")}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default function ProjectExecutionLocationsPage() {
  const { projectId } = useParams();
  return (
    <ProjectProvider projectId={projectId ?? ""}>
      <ExecutionLocationsContent />
    </ProjectProvider>
  );
}
