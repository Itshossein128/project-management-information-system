import { useEffect, useMemo, useRef, useState } from "react";
import { downloadCsv } from "@/app/lib/download-csv";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderKanban,
  LayoutDashboard,
  Plus,
  ReceiptText,
  Search,
  Wallet,
  X,
} from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/app/contexts/auth-context";
import { fetchPortfolioSummary } from "@/app/lib/api/central-data";
import { ROLES } from "@/config/roles";
import { fetchProjects, type ProjectListItem } from "@/app/lib/api/projects";
import { formatDisplayDate } from "@/app/lib/jalali-utils";
import { cn } from "@/app/lib/utils";
import { PATHS } from "@/app/routeVars";
import {
  DELIVERY_INCOMPLETE_NAV_CLASS,
  getRouteDeliveryStatus,
} from "@/config/delivery-plan-pages";
import {
  Badge,
  projectStatusBadge,
  projectStatusI18nKey,
} from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { CodeBadge } from "@/components/ui/code-badge";
import { Input } from "@/components/form/Input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select } from "@/components/form/Select";
import { DataTable } from "@/components/ui/data-table";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildProjectListTour } from "@/components/tour/completed-tours";

const overview = (project: ProjectListItem) =>
  `/${PATHS.PROJECT}/${project.project_id}/${PATHS.PROJECT_OVERVIEW}`;

export default function ProjectListPage() {
  const { t, i18n } = useTranslation();
  const { hasRole, user } = useAuth();
  const canCreateProjects =
    Boolean(user?.is_superuser) ||
    hasRole(ROLES.ADMIN) ||
    hasRole(ROLES.MANAGER) ||
    hasRole(ROLES.BUSINESS_SETUP);
  const tourSteps = useMemo(() => buildProjectListTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "project-list",
    steps: tourSteps,
    autoStart: false,
  });
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get("search")?.trim() ?? "";
  const status = searchParams.get("status") ?? "";
  const rawPage = Number(searchParams.get("page") ?? 1);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const rawSize = Number(searchParams.get("page_size") ?? 20);
  const pageSize = [10, 20, 50].includes(rawSize) ? rawSize : 20;
  const [searchInput, setSearchInput] = useState(search);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => setSearchInput(search), [search]);
  // Only edits should reset pagination. Keep deep links and history intact.
  useEffect(() => {
    if (searchInput.trim() === search) return;
    const timer = window.setTimeout(() => {
      updateParams({ search: searchInput.trim() }, true);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, search, searchParams]);
  const number = (value: number) => value.toLocaleString(i18n.language);

  const updateParams = (changes: Record<string, string>, replace = false) => {
    const next = new URLSearchParams(searchParams);
    next.delete("page");
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setSearchParams(next, { replace, preventScrollReset: true });
  };
  const resetFilters = () => {
    setSearchInput("");
    updateParams({ search: "", status: "" });
  };
  const filtersActive = Boolean(search || status);

  // Sorting state – persisted in URL params
  const sortField = searchParams.get("sort") ?? "";
  const sortOrder = searchParams.get("order") ?? "asc";
  const sortAsc = sortOrder === "asc";

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["projects", { search, status, page, pageSize }],
    queryFn: () => fetchProjects({ search, status, page, page_size: pageSize }),
  });
  const {
    data: portfolio,
    isPending: portfolioPending,
    isError: portfolioError,
    refetch: refetchPortfolio,
  } = useQuery({
    queryKey: ["portfolio-summary"],
    queryFn: fetchPortfolioSummary,
  });
  const projects = data?.results ?? [];
  const count = data?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(count / pageSize));
  const rangeStart = projects.length ? (page - 1) * pageSize + 1 : 0;
  const rangeEnd = projects.length ? rangeStart + projects.length - 1 : 0;

  // Apply client-side sorting (API does not support sorting yet)
  const sortedProjects = useMemo(() => {
    if (!sortField) return projects;
    const copy = [...projects];
    copy.sort((a, b) => {
      const key = sortField as keyof ProjectListItem;
      let aVal: string | number = a[key] ?? "";
      let bVal: string | number = b[key] ?? "";
      if (sortField.includes("date")) {
        aVal = new Date(String(aVal)).getTime();
        bVal = new Date(String(bVal)).getTime();
      }
      if (typeof aVal === "string") aVal = aVal.toLowerCase();
      if (typeof bVal === "string") bVal = bVal.toLowerCase();
      if (aVal < bVal) return sortAsc ? -1 : 1;
      if (aVal > bVal) return sortAsc ? 1 : -1;
      return 0;
    });
    return copy;
  }, [projects, sortField, sortAsc]);

  // Use sorted data for both table and card view
  const displayProjects = sortedProjects;
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => setSelectedIds(new Set()), [search, status, page, pageSize]);
  const selected = displayProjects.filter(row => selectedIds.has(row.project_id));
  function exportSelection() {
    downloadCsv("projects.csv", [
      ["code", "name", "employer", "status", "startDate", "plannedFinish", "contractAmount", "exportCurrency"]
        .map(key => t(`project.${key}`)),
      ...selected.map(row => [
        row.project_code, row.project_name, row.employer ?? "",
        t(projectStatusI18nKey[row.status] ?? row.status),
        formatDisplayDate(row.start_date), formatDisplayDate(row.planned_finish_date),
        String(row.contract_amount ?? ""), row.currency ?? "",
      ]),
    ]);
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(id)) newSet.delete(id);
      else newSet.add(id);
      return newSet;
    });
  };

  const selection = (row: ProjectListItem) => (
    <Checkbox
      className="relative size-5 after:absolute after:-inset-2"
      checked={selectedIds.has(row.project_id)}
      onCheckedChange={() => toggleSelect(row.project_id)}
      aria-label={t("project.selectProject", { name: row.project_name })}
    />
  );
  const columns = [
    { key: "select", label: "", render: selection },
    {
      key: "project_code",
      label: t("project.code"),
      render: (row: ProjectListItem) => (
        <CodeBadge code={row.project_code} variant="brand" size="xs" />
      ),
    },
    {
      key: "project_name",
      label: t("project.name"),
      render: (row: ProjectListItem) => (
        <Link
          to={overview(row)}
          className="rounded-sm font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {row.project_name}
        </Link>
      ),
    },
    { key: "employer", label: t("project.employer") },
    {
      key: "status",
      label: t("project.status"),
      render: (row: ProjectListItem) => (
        <Badge
          className="whitespace-nowrap"
          variant={projectStatusBadge[row.status] ?? "neutral"}
          label={t(projectStatusI18nKey[row.status] ?? row.status)}
        />
      ),
    },
    {
      key: "start_date",
      label: t("project.startDate"),
      render: (row: ProjectListItem) => (
        <bdi className="whitespace-nowrap tabular-nums">
          {formatDisplayDate(row.start_date)}
        </bdi>
      ),
    },
    {
      key: "planned_finish_date",
      label: t("project.plannedFinish"),
      render: (row: ProjectListItem) => (
        <bdi className="whitespace-nowrap tabular-nums">
          {formatDisplayDate(row.planned_finish_date)}
        </bdi>
      ),
    },
    {
      key: "contract_amount",
      label: t("project.contractAmount"),
      render: (row: ProjectListItem) =>
        row.contract_amount == null ? (
          "—"
        ) : (
          <span className="inline-flex flex-wrap items-baseline gap-1 tabular-nums">
            <bdi>{number(Number(row.contract_amount))}</bdi>
            {row.currency ? (
              <span className="text-xs text-muted-foreground">
                {row.currency}
              </span>
            ) : null}
          </span>
        ),
    },
    {
      key: "actions",
      label: "",
      render: (row: ProjectListItem) => (
        <Link
          to={overview(row)}
          aria-label={t("project.list.openProject", { name: row.project_name })}
          className={buttonVariants({
            variant: "ghost",
            size: "sm",
            className:
              "group min-h-9 rounded-lg px-3 text-muted-foreground hover:bg-brand-50 hover:text-primary dark:hover:bg-brand-950/50",
          })}
        >
          {t("project.view")}
          <ArrowUpRight
            className="size-4 transition-transform duration-150 group-hover:-translate-y-0.5 ltr:group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      ),
    },
  ];

  const pagination = (position: string) => (
    <nav
      aria-label={t("project.list.pagination")}
      className="flex flex-wrap items-center justify-between gap-3"
      data-testid={`project-pagination-${position}`}
    >
      <p
        className="text-sm text-muted-foreground"
        aria-live="polite"
        aria-atomic="true"
      >
        {t("project.list.showing", {
          from: number(rangeStart),
          to: number(rangeEnd),
          total: number(count),
        })}
      </p>
      {totalPages > 1 && (
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="min-h-10"
            disabled={isLoading || !data?.previous}
            onClick={() => updateParams({ page: String(page - 1) })}
          >
            <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
            {t("project.list.previous")}
          </Button>
          <span
            dir="ltr"
            className="whitespace-nowrap rounded-lg border border-border/75 bg-card px-2.5 py-1.5 text-xs font-medium text-muted-foreground tabular-nums"
          >
            {t("project.list.page", {
              page: number(page),
              total: number(totalPages),
            })}
          </span>
          <Button
            variant="outline"
            className="min-h-10"
            disabled={isLoading || !data?.next}
            onClick={() => updateParams({ page: String(page + 1) })}
          >
            {t("project.list.next")}
            <ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
          </Button>
        </div>
      )}
    </nav>
  );

  return (
    <div className="w-full min-w-0 px-4 py-5 sm:px-6 sm:py-6">
      <div data-tour="project-list-header">
        <PageHeader
          className="mb-5 items-center gap-3"
          accent="brand"
          icon={<FolderKanban />}
          title={t("project.title")}
          subtitle={t("project.subtitle")}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <ProductTourButton onClick={startTour} />
              {canCreateProjects ? (
                <Link
                  className={buttonVariants({ className: "min-h-11 rounded-lg px-4" })}
                  to={`/${PATHS.PROJECT}/${PATHS.PROJECT_NEW}`}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  {t("project.create")}
                </Link>
              ) : null}
            </div>
          }
        />
      </div>

      <section
        className="mb-5 space-y-3"
        data-testid="portfolio-summary"
        data-tour="project-list-summary"
        aria-label={t("project.list.overview")}
        aria-busy={portfolioPending}
      >
        <dl className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {([
            {
              key: "project_count",
              label: "project.list.portfolioProjects",
              icon: FolderKanban,
              topBar: "bg-brand-600/85 dark:bg-brand-400/75",
              badge: "border-brand-200/70 bg-brand-50/90 text-brand-700 dark:border-brand-800/60 dark:bg-brand-950/60 dark:text-brand-200",
            },
            {
              key: "total_budget",
              label: "centralData.budget",
              icon: Wallet,
              topBar: "bg-success-600/85 dark:bg-success-400/75",
              badge: "border-success-200/70 bg-success-50/90 text-success-700 dark:border-success-800/60 dark:bg-success-950/60 dark:text-success-300",
            },
            {
              key: "total_actual",
              label: "glossary.actualCost",
              icon: ReceiptText,
              topBar: "bg-safety-500/90 dark:bg-safety-400/85",
              badge: "border-safety-200/70 bg-safety-50/90 text-safety-700 dark:border-safety-800/60 dark:bg-safety-950/60 dark:text-safety-300",
            },
          ] as const).map(({ key, label, icon: Icon, topBar, badge }) => (
            <div key={key} className="velora-kpi-card flex min-w-0 items-center justify-between gap-3 md:flex-col md:items-start">
              <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-[2.5px] ${topBar}`} />
              <dt className="flex shrink-0 items-center gap-2.5 text-sm font-medium text-muted-foreground">
                <span className={`grid size-9 shrink-0 place-items-center rounded-lg border ${badge}`}>
                  <Icon className="size-[18px]" aria-hidden="true" />
                </span>
                <span className="truncate">{t(label)}</span>
              </dt>
              <dd className="min-w-0 max-w-full space-y-1 text-lg font-bold tracking-tight text-foreground tabular-nums sm:text-xl xl:text-2xl">
                {portfolioPending ? (
                  <Skeleton className="h-7 w-28 max-w-full motion-reduce:animate-none" />
                ) : portfolioError ? (
                  key === "project_count" ? (
                    <Button variant="outline" size="sm" onClick={() => void refetchPortfolio()}>
                      {t("common.retry")}
                    </Button>
                  ) : "—"
                ) : key === "project_count" ? (
                  number(portfolio?.totals.project_count ?? 0)
                ) : Object.keys(portfolio?.totals_by_currency ?? {}).length ? (
                  Object.entries(portfolio?.totals_by_currency ?? {}).map(([currency, totals]) => (
                    <div className="flex flex-wrap items-baseline gap-2" key={currency}>
                      <bdi className="[overflow-wrap:anywhere]">{number(totals[key])}</bdi>
                      <bdi className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                        {currency}
                      </bdi>
                    </div>
                  ))
                ) : "—"}
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap items-center gap-2.5">
          {(() => {
            const dashboardPath = `/${PATHS.EXECUTIVE_DASHBOARD}`;
            const dashboardDelivery = getRouteDeliveryStatus(dashboardPath);
            const liquidityPath = `/${PATHS.PORTFOLIO_LIQUIDITY}`;
            const liquidityDelivery = getRouteDeliveryStatus(liquidityPath);
            return (
              <>
                <Link
                  className={cn(
                    "velora-chip-link group",
                    dashboardDelivery.incomplete && DELIVERY_INCOMPLETE_NAV_CLASS,
                  )}
                  to={dashboardPath}
                  data-delivery-status={dashboardDelivery.status}
                  data-delivery-phases={dashboardDelivery.phases.join(",") || undefined}
                  data-testid="portfolio-dashboard-link"
                >
                  <LayoutDashboard className="size-4 text-primary" aria-hidden="true" />
                  <span>{t("dashboard.executiveTitle")}</span>
                  <ArrowUpRight
                    className="size-3.5 text-muted-foreground transition-transform duration-150 group-hover:-translate-y-0.5 ltr:group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
                <Link
                  className={cn(
                    "velora-chip-link group",
                    liquidityDelivery.incomplete && DELIVERY_INCOMPLETE_NAV_CLASS,
                  )}
                  to={liquidityPath}
                  data-delivery-status={liquidityDelivery.status}
                  data-delivery-phases={liquidityDelivery.phases.join(",") || undefined}
                  data-testid="portfolio-liquidity-link"
                >
                  <Wallet className="size-4 text-success-600 dark:text-success-400" aria-hidden="true" />
                  <span>{t("pages.portfolioLiquidity.title")}</span>
                  <ArrowUpRight
                    className="size-3.5 text-muted-foreground transition-transform duration-150 group-hover:-translate-y-0.5 ltr:group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </>
            );
          })()}
        </div>
      </section>

      <section aria-label={t("project.list.directory")} data-tour="project-list-directory" className="space-y-4">
        <div className="velora-surface p-4 sm:p-5">
          <form
            role="search"
            aria-label={t("project.list.searchLabel")}
            onSubmit={(event) => {
              event.preventDefault();
              updateParams({ search: searchInput.trim() });
            }}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 lg:flex"
          >
            <div className="col-span-2 min-w-0 flex-1">
              <label
                htmlFor="project-search"
                className="mb-1.5 block text-sm font-medium text-foreground/90"
              >
                {t("project.list.searchLabel")}
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  ref={searchRef}
                  id="project-search"
                  type="search"
                  name="search"
                  enterKeyHint="search"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder={t("project.list.searchPlaceholder")}
                  className="h-11 rounded-lg px-10 sm:h-10 [&::-webkit-search-cancel-button]:hidden"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput("");
                      updateParams({ search: "" });
                      searchRef.current?.focus();
                    }}
                    className="absolute inset-y-0 end-0 grid size-10 place-items-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={t("dashboard.portfolio.clearSearch")}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
            <div className="min-w-0 lg:w-48">
              <Select
                name="project-status"
                label={t("project.status")}
                value={status || "all"}
                onChange={(event) =>
                  updateParams({
                    status:
                      event.target.value === "all" ? "" : event.target.value,
                  })
                }
                className="min-h-11 rounded-lg sm:min-h-10"
                options={[
                  { value: "all", label: t("project.list.allStatuses") },
                  ...Object.entries(projectStatusI18nKey).map(
                    ([value, key]) => ({ value, label: t(key) }),
                  ),
                ]}
              />
            </div>
            <Button type="submit" className="min-h-11 rounded-lg px-4 sm:min-h-10">
              <Search className="size-4" aria-hidden="true" />
              {t("common.search")}
            </Button>
            {filtersActive ? (
              <Button
                type="button"
                variant="ghost"
                className="col-span-2 min-h-10"
                onClick={resetFilters}
              >
                <X className="size-4" aria-hidden="true" />
                {t("project.list.clearFilters")}
              </Button>
            ) : null}
          </form>
        </div>

        {isError ? (
          <QueryErrorState onRetry={() => void refetch()} />
        ) : !isLoading && count === 0 ? (
          <EmptyState
            variant={filtersActive ? "default" : "blueprint"}
            icon={filtersActive ? <Search /> : <FolderKanban />}
            title={t(
              filtersActive ? "project.list.noMatches" : "project.empty",
            )}
            description={t(
              filtersActive
                ? "project.list.noMatchesHint"
                : canCreateProjects
                  ? "project.list.emptyHint"
                  : "project.list.emptyNoCreateHint",
            )}
            action={
              filtersActive ? (
                <Button variant="outline" onClick={resetFilters}>
                  {t("project.list.clearFilters")}
                </Button>
              ) : canCreateProjects ? (
                <Link
                  className={buttonVariants()}
                  to={`/${PATHS.PROJECT}/${PATHS.PROJECT_NEW}`}
                >
                  {t("project.create")}
                </Link>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Select
                  name="project-page-size"
                  label={t("project.list.perPage")}
                  value={String(pageSize)}
                  onChange={(event) =>
                    updateParams({ page_size: event.target.value })
                  }
                  className="min-h-10 w-20"
                  fieldClassName="flex items-center gap-3 whitespace-nowrap"
                  options={[10, 20, 50].map((size) => ({
                    value: String(size),
                    label: number(size),
                  }))}
                />
              </div>
              {data ? pagination("top") : null}
            </div>
            {selected.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted px-3 py-2">
                <span role="status" className="me-auto text-sm font-medium">
                  {t("project.bulkSelected", { count: selected.length })}
                </span>
                <Button onClick={exportSelection}>
                  <Download aria-hidden="true" />{t("project.bulkExport")}
                </Button>
                <Button variant="ghost" size="icon-lg" aria-label={t("project.clearSelection")} onClick={() => setSelectedIds(new Set())}>
                  <X aria-hidden="true" />
                </Button>
              </div>
            )}
            <div aria-busy={isLoading} data-testid="project-results">
              <div className="hidden lg:block">
                <DataTable
                  columns={columns}
                  data={displayProjects}
                  loading={isLoading}
                  rowKey={(row) => row.project_id}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
                {isLoading && [0, 1, 2].map(key => <Skeleton key={key} className="h-56 rounded-xl motion-reduce:animate-none" />)}
                {displayProjects.map((project) => (
                  <article key={project.project_id} className="velora-surface flex min-w-0 flex-col gap-3 p-4 transition-[border-color,box-shadow] has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:ring-2 has-[[data-state=checked]]:ring-primary/15">
                    <header className="flex items-start gap-3">
                      {selection(project)}
                      <h2 className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">
                        <Link to={overview(project)} className="hover:text-primary hover:underline">{project.project_name}</Link>
                      </h2>
                      <Badge variant={projectStatusBadge[project.status] ?? "neutral"} label={t(projectStatusI18nKey[project.status] ?? project.status)} />
                    </header>
                    <dl className="grid flex-1 content-start gap-2 border-t border-border/60 pt-3 text-sm">
                      {[
                        [t("project.code"), project.project_code],
                        [t("project.employer"), project.employer || "—"],
                        [t("project.startDate"), formatDisplayDate(project.start_date)],
                        [t("project.plannedFinish"), formatDisplayDate(project.planned_finish_date)],
                        [t("project.contractAmount"), project.contract_amount == null ? "—" : `${number(Number(project.contract_amount))} ${project.currency ?? ""}`],
                      ].map(([label, value]) => (
                        <div key={label} className="flex items-baseline justify-between gap-3">
                          <dt className="shrink-0 text-muted-foreground">{label}</dt>
                          <dd className="min-w-0 text-end font-medium [overflow-wrap:anywhere]"><bdi>{value}</bdi></dd>
                        </div>
                      ))}
                    </dl>
                    <Link to={overview(project)} aria-label={t("project.list.openProject", { name: project.project_name })}
                      className={buttonVariants({ variant: "outline", size: "lg", className: "rounded-lg" })}>
                      {t("project.view")} <ArrowUpRight className="size-4 rtl:-scale-x-100" aria-hidden="true" />
                    </Link>
                  </article>
                ))}
              </div>
            </div>
            {data && count > pageSize ? pagination("bottom") : null}
          </>
        )}
      </section>
    </div>
  );
}
