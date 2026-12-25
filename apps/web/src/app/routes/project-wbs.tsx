import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  Filter,
  Flag,
  FolderTree,
  Layers,
  Lock,
  Plus,
  Search,
  Upload,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { ProjectProvider, usePermission, useProject } from "@/app/contexts/project-context";
import { ApiRequestError, apiJson } from "@/app/lib/api-client";
import {
  createWBSNode,
  deleteWBSNode,
  fetchWBSTree,
  type WBSNode,
} from "@/app/lib/api/wbs";
import { PATHS } from "@/app/routeVars";
import { Input } from "@/components/form";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadingSkeleton } from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { SaveAsTemplateModal } from "@/components/templates/save-as-template-modal";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { buildProjectWbsTour } from "@/components/tour/completed-tours";
import { useProductTour } from "@/components/tour/useProductTour";
import { Button } from "@/components/ui/sprint-button";
import { useToast } from "@/components/ui/toast";
import { MspImportWizard } from "@/components/wbs/msp-import-wizard";
import { WbsEmptyState } from "@/components/wbs/wbs-empty-state";
import { WBSNodeRow } from "@/components/wbs/wbs-node";
import {
  isIncompleteWorkPackage,
  WbsPackageMetaWarning,
} from "@/components/wbs/wbs-package-meta-warning";

const UNDO_DURATION_MS = 10_000;

function collectLeafPackages(nodes: WBSNode[]): WBSNode[] {
  return nodes.flatMap((n) =>
    n.children.length === 0 ? [n] : collectLeafPackages(n.children),
  );
}

function countAllNodes(nodes: WBSNode[]): number {
  return nodes.reduce((acc, n) => acc + 1 + countAllNodes(n.children), 0);
}

function nextRootCode(nodes: WBSNode[]): string {
  const nums = nodes
    .map((n) => Number.parseInt(n.wbs_code, 10))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return String(nodes.length + 1);
  return String(Math.max(...nums) + 1);
}

function filterTree(
  nodes: WBSNode[],
  query: string,
  incompleteOnly: boolean,
): WBSNode[] {
  const q = query.trim().toLowerCase();
  if (!q && !incompleteOnly) return nodes;

  return nodes.reduce<WBSNode[]>((acc, node) => {
    const filteredChildren = filterTree(node.children, query, incompleteOnly);
    const matchesQuery =
      !q ||
      node.wbs_code.toLowerCase().includes(q) ||
      node.wbs_name.toLowerCase().includes(q) ||
      (node.description ?? "").toLowerCase().includes(q);
    const isLeaf = node.children.length === 0;
    const matchesIncomplete = !incompleteOnly || (isLeaf && isIncompleteWorkPackage(node));

    if ((matchesQuery && matchesIncomplete) || filteredChildren.length > 0) {
      acc.push({ ...node, children: filteredChildren });
    }
    return acc;
  }, []);
}

function ProjectWBSContent() {
  const { t, i18n } = useTranslation();
  const isFa = (i18n.language || "fa").startsWith("fa");
  const toast = useToast();

  const {
    projectId,
    project,
    isLoading: projectLoading,
    isError: projectError,
    error: projectErr,
    refetch: refetchProject,
  } = useProject();
  const { has } = usePermission(projectId);
  const canEditWBS = has("edit_wbs") && project?.status !== "archived";
  const qc = useQueryClient();

  const [mspOpen, setMspOpen] = useState(false);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [incompleteOnly, setIncompleteOnly] = useState(false);
  const [expandSignal, setExpandSignal] = useState<{
    mode: "expand" | "collapse";
    seq: number;
  } | null>(null);
  const [addingRoot, setAddingRoot] = useState(false);
  const [rootCode, setRootCode] = useState("");
  const [rootName, setRootName] = useState("");

  const tourSteps = useMemo(() => buildProjectWbsTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "project-wbs",
    steps: tourSteps,
    autoStart: false,
  });

  const {
    data: tree = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["wbs", projectId],
    queryFn: () => fetchWBSTree(projectId),
    enabled: Boolean(project),
  });

  const totalNodes = useMemo(() => countAllNodes(tree), [tree]);
  const leafPackages = useMemo(() => collectLeafPackages(tree), [tree]);
  const incompleteCount = useMemo(
    () => leafPackages.filter(isIncompleteWorkPackage).length,
    [leafPackages],
  );
  const filteredTree = useMemo(
    () => filterTree(tree, searchQuery, incompleteOnly),
    [tree, searchQuery, incompleteOnly],
  );
  const isFiltering = Boolean(searchQuery.trim() || incompleteOnly);

  const { data: scheduleStatus } = useQuery({
    queryKey: ["schedule-status", projectId],
    queryFn: () =>
      apiJson<{
        critical_path?: { valid?: boolean };
        milestones?: unknown[];
        delays?: { delay_days?: number | null }[];
      }>(`/${PATHS.API_PROJECTS}/${projectId}/schedule-status/`),
    enabled: Boolean(projectId && project),
  });

  const addRootMutation = useMutation({
    mutationFn: () =>
      createWBSNode(projectId, {
        wbs_code: (rootCode.trim() || nextRootCode(tree)),
        wbs_name: rootName.trim(),
      }),
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: ["wbs", projectId] });
      setAddingRoot(false);
      setRootCode("");
      setRootName("");
      toast.success(t("wbs.created"), {
        duration: UNDO_DURATION_MS,
        action: {
          label: t("common.undo"),
          onClick: () => {
            void deleteWBSNode(projectId, created.wbs_id)
              .then(() => {
                void qc.invalidateQueries({ queryKey: ["wbs", projectId] });
                toast.success(t("common.undoSuccess"));
              })
              .catch((err: Error) => toast.error(err.message));
          },
        },
      });
    },
    onError: (err: Error) =>
      toast.error(
        err instanceof ApiRequestError && err.code === "duplicate_wbs_code"
          ? t("wbs.duplicateCode")
          : err.message,
      ),
  });

  if (projectLoading) return <LoadingSkeleton rows={10} />;
  if (projectError) return <QueryErrorState error={projectErr} onRetry={refetchProject} />;

  const criticalValid = Boolean(scheduleStatus?.critical_path?.valid);
  const milestonesCount = scheduleStatus?.milestones?.length ?? 0;
  const delaysCount = scheduleStatus?.delays?.length ?? 0;
  const isTreeEmpty = !isLoading && !isError && tree.length === 0;

  return (
    <div className="mx-auto w-full max-w-[1360px] space-y-4 sm:space-y-5">
      {/* 1. Editorial Accent Header Card */}
      <header
        data-tour="project-wbs-header"
        className="relative overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm"
      >
        <div className="h-1 w-full bg-gradient-to-l from-brand-700 via-brand-600 to-safety-500" />
        <div className="p-4 sm:px-6 sm:py-5">
          <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-start gap-3.5 sm:items-center">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-brand-500/25 bg-brand-500/12 text-brand-700 sm:size-12 sm:rounded-2xl dark:text-brand-300">
                <FolderTree className="size-5 sm:size-6" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <nav
                  aria-label="Breadcrumb"
                  className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
                >
                  <Link
                    to={`/${PATHS.PROJECT}`}
                    className="inline-flex items-center gap-1 font-medium transition-colors hover:text-foreground"
                  >
                    <ArrowRight
                      className="size-3.5 ltr:rotate-180 rtl:rotate-0"
                      aria-hidden="true"
                    />
                    <span>{t("nav.sidebarProjects")}</span>
                  </Link>
                  <span aria-hidden="true">/</span>
                  <Link
                    to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_OVERVIEW}`}
                    className="max-w-[12rem] truncate transition-colors hover:text-foreground sm:max-w-xs"
                  >
                    {project?.project_name ?? t("nav.projectOverview")}
                  </Link>
                  <span aria-hidden="true">/</span>
                  <span className="font-medium text-foreground">WBS</span>
                </nav>

                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-bold text-foreground sm:text-xl">
                    {t("pages.wbs.title")}
                  </h1>
                  {!canEditWBS ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                      <Lock className="size-3" aria-hidden="true" />
                      {t("common.readOnly")}
                    </span>
                  ) : totalNodes > 0 ? (
                    <span className="inline-flex items-center rounded-full border border-border/80 bg-muted/50 px-2.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                      {isFa
                        ? `${totalNodes} گره · ${leafPackages.length} بسته کاری`
                        : `${totalNodes} nodes · ${leafPackages.length} work packages`}
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 hidden text-xs text-muted-foreground sm:block">
                  {isFa
                    ? "مدیریت سلسله‌مراتبی محدوده پروژه، بسته‌های کاری، وزن‌ها، مسئولان و معیارهای پذیرش"
                    : "Manage hierarchical project scope, work packages, physical weights, owners, and acceptance criteria"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
              <ProductTourButton onClick={startTour} />
              {canEditWBS ? (
                <>
                  {tree.length > 0 ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="min-h-10 rounded-xl text-xs sm:min-h-9"
                      onClick={() => setSaveTemplateOpen(true)}
                    >
                      <BookmarkPlus className="size-4" aria-hidden="true" />
                      {t("wbs.saveAsTemplate")}
                    </Button>
                  ) : null}
                  <Button
                    variant="primary"
                    size="sm"
                    className="min-h-10 rounded-xl text-xs sm:min-h-9"
                    onClick={() => setMspOpen(true)}
                    data-testid="msp-import-btn"
                  >
                    <Upload className="size-4" aria-hidden="true" />
                    {t("wbs.importFromMsp")}
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      {/* 2. Semantic Schedule & WBS KPI Summary Strip */}
      {scheduleStatus ? (
        <section
          data-testid="wbs-schedule-summary"
          data-tour="project-wbs-summary"
          aria-label={t("schedule.wbsSummaryTitle")}
          className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-12"
        >
          {/* Critical path status (6/12 on desktop so full Persian sentence stays 1 crisp line) */}
          <div className="col-span-3 flex items-center gap-3.5 rounded-2xl border border-border/80 bg-card p-3.5 shadow-xs sm:px-4 sm:py-3.5 lg:col-span-6">
            <div
              className={`flex size-10 shrink-0 items-center justify-center rounded-xl border ${
                isTreeEmpty
                  ? "border-border bg-muted/60 text-muted-foreground"
                  : criticalValid
                    ? "border-success-500/20 bg-success-500/10 text-success-700 dark:text-success-400"
                    : "border-warning-500/20 bg-warning-500/10 text-warning-700 dark:text-warning-400"
              }`}
            >
              {criticalValid ? (
                <CheckCircle2 className="size-4.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="size-4.5" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium text-muted-foreground sm:text-xs">
                {t("schedule.wbsSummaryTitle")}
              </p>
              <p
                className={`mt-0.5 text-sm font-bold leading-snug ${
                  isTreeEmpty
                    ? "text-muted-foreground"
                    : criticalValid
                      ? "text-success-700 dark:text-success-400"
                      : "text-warning-700 dark:text-warning-400"
                }`}
              >
                {criticalValid
                  ? t("schedule.criticalPathValid")
                  : t("schedule.criticalPathNotValid")}
              </p>
              {isTreeEmpty ? (
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {isFa
                    ? "پس از تعریف WBS و فعالیت‌ها محاسبه می‌شود"
                    : "Calculated after defining WBS & activities"}
                </p>
              ) : null}
            </div>
          </div>

          {/* Work packages */}
          <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-card p-3 shadow-xs sm:px-4 sm:py-3.5 lg:col-span-2">
            <div className="hidden size-10 shrink-0 items-center justify-center rounded-xl border border-brand-500/20 bg-brand-500/10 text-brand-700 sm:flex dark:text-brand-300">
              <Layers className="size-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-[11px] text-muted-foreground sm:text-xs">
                {isFa ? "بسته‌های کاری" : "Work Packages"}
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground sm:text-xl">
                {leafPackages.length}
              </p>
            </div>
          </div>

          {/* Milestones */}
          <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-card p-3 shadow-xs sm:px-4 sm:py-3.5 lg:col-span-2">
            <div className="hidden size-10 shrink-0 items-center justify-center rounded-xl border border-info-500/20 bg-info-500/10 text-info-700 sm:flex dark:text-info-400">
              <Flag className="size-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-[11px] text-muted-foreground sm:text-xs">
                {t("schedule.colMilestone")}
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-foreground sm:text-xl">
                {milestonesCount}
              </p>
            </div>
          </div>

          {/* Baseline delays */}
          <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-card p-3 shadow-xs sm:px-4 sm:py-3.5 lg:col-span-2">
            <div
              className={`hidden size-10 shrink-0 items-center justify-center rounded-xl border sm:flex ${
                delaysCount > 0
                  ? "border-danger-500/20 bg-danger-500/10 text-danger-700 dark:text-danger-400"
                  : "border-border bg-muted/60 text-muted-foreground"
              }`}
            >
              <Clock className="size-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-[11px] text-muted-foreground sm:text-xs">
                {isFa ? "تأخیر مبنا" : t("schedule.colDelay")}
              </p>
              <p
                className={`mt-0.5 text-lg font-bold tabular-nums sm:text-xl ${
                  delaysCount > 0
                    ? "text-danger-700 dark:text-danger-400"
                    : "text-foreground"
                }`}
              >
                {delaysCount}
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {/* 3. Main WBS Workspace */}
      <div data-tour="project-wbs-tree">
        {isLoading ? (
          <LoadingSkeleton rows={10} />
        ) : isError ? (
          <QueryErrorState error={error} onRetry={() => void refetch()} />
        ) : tree.length === 0 ? (
          canEditWBS ? (
            <WbsEmptyState
              projectId={projectId}
              warningText={t("wbs.emptyWarning")}
              onOpenImport={() => setMspOpen(true)}
              onCreated={() =>
                void qc.invalidateQueries({ queryKey: ["wbs", projectId] })
              }
            />
          ) : (
            <EmptyState
              title={t("pages.wbs.empty")}
              description={t("wbs.readOnlyEmptyDescription")}
            />
          )
        ) : (
          <div className="space-y-3">
            <WbsPackageMetaWarning
              nodes={leafPackages}
              filterActive={incompleteOnly}
              onToggleFilter={() => setIncompleteOnly((prev) => !prev)}
            />

            <div className="overflow-x-clip rounded-2xl border border-border/80 bg-card shadow-sm">
              {/* Tree Toolbar */}
              <div className="flex flex-col gap-2.5 border-b border-border/70 bg-muted/25 p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4">
                <div className="relative min-w-0 flex-1 sm:max-w-xs">
                  <Search
                    className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    dir={searchQuery ? "auto" : undefined}
                    placeholder={
                      isFa
                        ? "جستجو با کد یا نام گره WBS..."
                        : "Search by WBS code or name..."
                    }
                    aria-label={
                      isFa ? "جستجو در ساختار شکست کار" : "Search WBS tree"
                    }
                    className="min-h-10 w-full rounded-xl border border-input bg-background py-1.5 pe-8 ps-9 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/30 sm:min-h-9 sm:text-sm"
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label={t("common.clear", isFa ? "پاک کردن" : "Clear")}
                      className="absolute end-1.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandSignal((prev) => ({
                        mode: "expand",
                        seq: (prev?.seq ?? 0) + 1,
                      }))
                    }
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border/80 bg-background px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <ChevronsUpDown className="size-3.5" aria-hidden="true" />
                    <span>{isFa ? "باز کردن همه" : "Expand all"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandSignal((prev) => ({
                        mode: "collapse",
                        seq: (prev?.seq ?? 0) + 1,
                      }))
                    }
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border/80 bg-background px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <ChevronsDownUp className="size-3.5" aria-hidden="true" />
                    <span>{isFa ? "بستن همه" : "Collapse all"}</span>
                  </button>

                  {incompleteCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => setIncompleteOnly((prev) => !prev)}
                      aria-pressed={incompleteOnly}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        incompleteOnly
                          ? "border-warning-600 bg-warning-600 text-white"
                          : "border-warning-500/35 bg-warning-500/10 text-warning-800 hover:bg-warning-500/15 dark:text-warning-300"
                      }`}
                    >
                      <Filter className="size-3.5" aria-hidden="true" />
                      <span>{isFa ? "بسته‌های ناقص" : "Incomplete"}</span>
                      <span
                        className={`inline-flex min-w-5 items-center justify-center rounded-full px-1 text-[11px] tabular-nums ${
                          incompleteOnly
                            ? "bg-white/20 text-white"
                            : "bg-warning-500/20 text-warning-900 dark:text-warning-200"
                        }`}
                      >
                        {incompleteCount}
                      </span>
                    </button>
                  ) : null}

                  {canEditWBS ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      className="min-h-9 rounded-xl text-xs"
                      onClick={() => {
                        setRootCode(nextRootCode(tree));
                        setAddingRoot((prev) => !prev);
                      }}
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                      {t("wbs.addRoot")}
                    </Button>
                  ) : null}
                </div>
              </div>

              {/* Inline Add Root Node Strip */}
              {canEditWBS && addingRoot ? (
                <div
                  className="border-b border-border bg-primary/5 px-3 py-3 sm:px-4"
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setAddingRoot(false);
                      setRootName("");
                    }
                  }}
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="flex flex-1 items-center gap-2">
                      <Input
                        value={rootCode}
                        onChange={(e) => setRootCode(e.target.value)}
                        dir={rootCode ? "ltr" : undefined}
                        placeholder={nextRootCode(tree)}
                        aria-label={t("wbs.code")}
                        className="min-h-10 w-24 shrink-0 font-mono text-sm sm:min-h-9"
                      />
                      <Input
                        value={rootName}
                        onChange={(e) => setRootName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && rootName.trim()) {
                            e.preventDefault();
                            addRootMutation.mutate();
                          }
                        }}
                        dir={rootName ? "auto" : undefined}
                        placeholder={
                          isFa
                            ? "نام گره ریشه جدید (مثلاً: تأسیسات برقی)..."
                            : "New root node name..."
                        }
                        aria-label={t("wbs.name")}
                        autoFocus
                        className="min-h-10 flex-1 text-base sm:min-h-9 sm:max-w-md sm:text-sm"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="min-h-10 sm:min-h-9"
                        onClick={() => {
                          setAddingRoot(false);
                          setRootName("");
                        }}
                      >
                        {t("wbs.cancel")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        className="min-h-10 sm:min-h-9"
                        disabled={!rootName.trim()}
                        loading={addRootMutation.isPending}
                        onClick={() => addRootMutation.mutate()}
                      >
                        {t("wbs.save")}
                      </Button>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Desktop Tree Column Header */}
              <div className="hidden items-center justify-between border-b border-border/60 bg-muted/15 px-4 py-2 text-xs font-medium text-muted-foreground sm:flex">
                <span>{isFa ? "کد و عنوان گره WBS" : "WBS Code & Title"}</span>
                <span>{isFa ? "وزن فیزیکی و عملیات" : "Weight & Actions"}</span>
              </div>

              {/* Tree Nodes */}
              <div role="tree" data-testid="wbs-tree">
                {filteredTree.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2.5 px-4 py-10 text-center">
                    <p className="text-sm font-medium text-foreground">
                      {isFa
                        ? "هیچ گره WBS با فیلتر فعلی یافت نشد."
                        : "No WBS nodes match the current filter."}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setSearchQuery("");
                        setIncompleteOnly(false);
                      }}
                    >
                      {isFa ? "پاک کردن فیلترها" : "Reset filters"}
                    </Button>
                  </div>
                ) : (
                  filteredTree.map((node) => (
                    <WBSNodeRow
                      key={node.wbs_id}
                      node={node}
                      projectId={projectId}
                      canEdit={canEditWBS}
                      expandSignal={expandSignal}
                      forceExpanded={isFiltering}
                    />
                  ))
                )}
              </div>

              {/* Subtle Interactive Hint Footer (Desktop) */}
              {canEditWBS ? (
                <div className="hidden items-center justify-between border-t border-border/60 bg-muted/20 px-4 py-2 text-[11px] text-muted-foreground sm:flex">
                  <span>
                    {isFa
                      ? "نکته: برای ویرایش سریع روی نام گره دوبار کلیک کنید، یا گره‌ها را برای تغییر والد بکشید و رها کنید."
                      : "Tip: Double-click any node name to quick-edit, or drag and drop rows to reparent."}
                  </span>
                  <span className="tabular-nums">
                    {isFa
                      ? `مجموع: ${totalNodes} گره`
                      : `Total: ${totalNodes} nodes`}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {canEditWBS ? (
        <>
          <MspImportWizard
            open={mspOpen}
            onOpenChange={setMspOpen}
            projectId={projectId}
            onComplete={() =>
              void qc.invalidateQueries({ queryKey: ["wbs", projectId] })
            }
          />
          <SaveAsTemplateModal
            open={saveTemplateOpen}
            onOpenChange={setSaveTemplateOpen}
            projectId={projectId}
          />
        </>
      ) : null}
    </div>
  );
}

function useProjectParams() {
  const { projectId = "" } = useParams();
  return { projectId };
}

export default function ProjectWBSPage() {
  const { projectId } = useProjectParams();

  return (
    <main className="page-main page-shell mx-auto px-3 py-4 sm:px-6 sm:py-6">
      <ProjectProvider projectId={projectId}>
        <ProjectWBSContent />
      </ProjectProvider>
    </main>
  );
}
