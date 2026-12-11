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
import { fetchPortfolioSummary } from "@/app/lib/api/central-data";
import { fetchProjects, type ProjectListItem } from "@/app/lib/api/projects";
import { formatDisplayDate } from "@/app/lib/jalali-utils";
import { PATHS } from "@/app/routeVars";
import {
  Badge,
  projectStatusBadge,
  projectStatusI18nKey,
} from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/form/Input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select } from "@/components/form/Select";
import { DataTable } from "@/components/ui/data-table";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";

const overview = (project: ProjectListItem) =>
  `/${PATHS.PROJECT}/${project.project_id}/${PATHS.PROJECT_OVERVIEW}`;

export default function ProjectListPage() {
  const { t, i18n } = useTranslation();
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
        <bdi className="whitespace-nowrap font-mono text-xs text-muted-foreground">
          {row.project_code}
        </bdi>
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
            className: "min-h-10",
          })}
        >
          {t("project.view")}
          <ArrowUpRight
            className="size-4 rtl:-scale-x-100"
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
          <span dir="ltr" className="whitespace-nowrap px-1 text-xs tabular-nums">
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
    <main className="page-main page-shell mx-auto px-4 py-8">
      <PageHeader
        className="mb-4 items-center gap-2"
        title={t("project.title")}
        subtitle={t("project.subtitle")}
        actions={
          <Link
            className={buttonVariants({ className: "min-h-10" })}
            to={`/${PATHS.PROJECT}/${PATHS.PROJECT_NEW}`}
          >
            <Plus className="size-4" aria-hidden="true" />
            {t("project.create")}
          </Link>
        }
      />

      <section
        className="mb-4 space-y-2"
        data-testid="portfolio-summary"
        aria-label={t("project.list.overview")}
        aria-busy={portfolioPending}
      >
        <dl className="grid divide-y divide-border rounded-xl border border-border/80 bg-card px-4 shadow-sm md:grid-cols-[1fr_2fr_2fr] md:divide-x md:divide-y-0 md:px-0">
          {([
            { key: "project_count", label: "project.list.portfolioProjects", icon: FolderKanban, color: "bg-muted text-primary" },
            { key: "total_budget", label: "centralData.budget", icon: Wallet, color: "bg-teal-500/10 text-teal-700 dark:text-teal-300" },
            { key: "total_actual", label: "glossary.actualCost", icon: ReceiptText, color: "bg-orange-500/10 text-orange-700 dark:text-orange-300" },
          ] as const).map(({ key, label, icon: Icon, color }) => (
            <div key={key} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2 md:block md:p-4">
              <dt className="flex items-center gap-2 text-sm text-muted-foreground">
                <span className={`grid size-7 shrink-0 place-items-center rounded-lg ${color}`}>
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                {t(label)}
              </dt>
              <dd className="min-w-0 space-y-1 text-base font-semibold tabular-nums md:mt-2 md:text-xl">
                {portfolioPending ? (
                  <Skeleton className="h-6 w-20 max-w-full motion-reduce:animate-none" />
                ) : portfolioError ? (
                  key === "project_count" ? (
                    <Button variant="outline" onClick={() => void refetchPortfolio()}>{t("common.retry")}</Button>
                  ) : "—"
                ) : key === "project_count" ? (
                  number(portfolio?.totals.project_count ?? 0)
                ) : Object.keys(portfolio?.totals_by_currency ?? {}).length ? (
                  Object.entries(portfolio?.totals_by_currency ?? {}).map(([currency, totals]) => (
                    <div className="flex flex-wrap items-baseline gap-2" key={currency}>
                      <bdi className="[overflow-wrap:anywhere]">{number(totals[key])}</bdi>
                      <bdi className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">{currency}</bdi>
                    </div>
                  ))
                ) : "—"}
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <Link
            className="inline-flex min-h-10 items-center gap-2 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            to={`/${PATHS.EXECUTIVE_DASHBOARD}`}
            data-testid="portfolio-dashboard-link"
          >
            <LayoutDashboard className="size-4" aria-hidden="true" />
            {t("dashboard.executiveTitle")}
            <ArrowUpRight
              className="size-3.5 rtl:-scale-x-100"
              aria-hidden="true"
            />
          </Link>
          <Link
            className="inline-flex min-h-10 items-center gap-2 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            to={`/${PATHS.PORTFOLIO_LIQUIDITY}`}
            data-testid="portfolio-liquidity-link"
          >
            <Wallet className="size-4" aria-hidden="true" />
            {t("pages.portfolioLiquidity.title")}
            <ArrowUpRight
              className="size-3.5 rtl:-scale-x-100"
              aria-hidden="true"
            />
          </Link>
        </div>
      </section>

      <section aria-label={t("project.list.directory")} className="space-y-4">
        <div className="rounded-xl border border-border/80 bg-card p-4 shadow-sm">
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
                className="mb-1.5 block text-sm font-medium"
              >
                {t("project.list.searchLabel")}
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute start-3 top-3 size-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  ref={searchRef}
                  id="project-search"
                  type="search"
                  name="search"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder={t("project.list.searchPlaceholder")}
                  className="h-10 px-10 [&::-webkit-search-cancel-button]:hidden"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput("");
                      updateParams({ search: "" });
                      searchRef.current?.focus();
                    }}
                    className="absolute inset-y-0 end-0 grid size-10 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-ring"
                    aria-label={t("dashboard.portfolio.clearSearch")}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
            <div className="min-w-0 lg:w-44">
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
                className="min-h-10"
                options={[
                  { value: "all", label: t("project.list.allStatuses") },
                  ...Object.entries(projectStatusI18nKey).map(
                    ([value, key]) => ({ value, label: t(key) }),
                  ),
                ]}
              />
            </div>
            <Button type="submit" className="min-h-10">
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
            icon={filtersActive ? <Search /> : <FolderKanban />}
            title={t(
              filtersActive ? "project.list.noMatches" : "project.empty",
            )}
            description={t(
              filtersActive
                ? "project.list.noMatchesHint"
                : "project.list.emptyHint",
            )}
            action={
              filtersActive ? (
                <Button variant="outline" onClick={resetFilters}>
                  {t("project.list.clearFilters")}
                </Button>
              ) : (
                <Link
                  className={buttonVariants()}
                  to={`/${PATHS.PROJECT}/${PATHS.PROJECT_NEW}`}
                >
                  {t("project.create")}
                </Link>
              )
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
                  <article key={project.project_id} className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm has-[[data-state=checked]]:border-primary">
                    <header className="flex items-start gap-3">
                      {selection(project)}
                      <h2 className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">
                        <Link to={overview(project)} className="hover:underline">{project.project_name}</Link>
                      </h2>
                      <Badge variant={projectStatusBadge[project.status] ?? "neutral"} label={t(projectStatusI18nKey[project.status] ?? project.status)} />
                    </header>
                    <dl className="grid flex-1 content-start gap-2 border-t pt-3 text-sm">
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
                      className={buttonVariants({ variant: "outline", size: "lg" })}>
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
    </main>
  );
}
