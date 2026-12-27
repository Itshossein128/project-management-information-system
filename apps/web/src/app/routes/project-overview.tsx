import { useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  CalendarRange,
  ClipboardList,
  CloudSun,
  FileText,
  FolderOpen,
  Network,
  Settings,
  Users,
  Wallet,
} from "lucide-react";
import { Link, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { ProjectProvider, usePermission, useProject } from "@/app/contexts/project-context";
import { fetchMembers } from "@/app/lib/api/members";
import { fetchProjectKpis } from "@/app/lib/api/kpis";
import { formatDisplayDate } from "@/app/lib/jalali-utils";
import { formatRoleLabel } from "@/app/lib/role-labels";
import { useOnlineStatus } from "@/app/hooks/useOnlineStatus";
import { warmProjectCache } from "@/app/lib/offlineCache";
import { isOfflineDBAvailable } from "@/app/lib/offlineDB";
import { useToast } from "@/components/ui/toast";
import { PATHS } from "@/app/routeVars";
import { cn } from "@/app/lib/utils";
import { BUSINESS_DEPARTMENTS } from "@/config/business-departments.config";
import { isProjectPathAllowed } from "@/config/project-navigation-permissions";
import { DEPT_VISUAL_META } from "@/components/department/specialty-units-quick-bar";
import {
  DELIVERY_INCOMPLETE_NAV_CLASS,
  getRouteDeliveryStatus,
} from "@/config/delivery-plan-pages";
import {
  Badge,
  projectStatusBadge,
  projectStatusI18nKey,
} from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/layout/empty-state";
import {
  Breadcrumb,
  LoadingSkeleton,
} from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { ExecutiveKpiPanel } from "@/components/dashboard/ExecutiveKpiPanel";
import { KickoffCharterPanel } from "@/components/projects/KickoffCharterPanel";
import { ProjectArchiveRestoreHistory } from "@/components/projects/ProjectArchiveRestoreHistory";
import { ProjectArchiveRestoreDialog } from "@/components/projects/ProjectArchiveRestoreDialog";
import { ProjectStatusUndoHistory } from "@/components/projects/ProjectStatusUndoHistory";
import { ProjectStatusUndoSection } from "@/components/projects/ProjectStatusUndoDialog";
import { ProjectLifecycleBar } from "@/components/projects/ProjectLifecycleBar";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildProjectOverviewTour } from "@/components/tour/completed-tours";

function getInitials(name?: string | null): string {
  const clean = (name ?? "").trim();
  if (!clean) return "?";
  const parts = clean.split(/\s+/);
  return parts.length >= 2
    ? `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase()
    : clean.slice(0, 2).toUpperCase();
}

function OverviewContent() {
  const { t, i18n } = useTranslation();
  const { projectId, project, isLoading, isError: projectError, error: projectErr, refetch: refetchProject } = useProject();
  const { has } = usePermission(projectId);
  const isOnline = useOnlineStatus();
  const toast = useToast();
  const warmedRef = useRef(false);
  const tourSteps = useMemo(() => buildProjectOverviewTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "project-overview",
    steps: tourSteps,
    autoStart: false,
  });
  const canViewDashboard = has("view_dashboard");
  const canViewCost = has("view_costs") || canViewDashboard;
  const canViewCash = has("view_cashflow") || canViewDashboard;
  const canViewAlerts = has("view_reports") || canViewDashboard || has("edit_project");
  const canManageProjectSettings = has("manage_members") || has("edit_project");

  const { data: members = [] } = useQuery({
    queryKey: ["members", projectId],
    queryFn: () => fetchMembers(projectId),
    enabled: Boolean(project),
  });

  const {
    data: kpis,
    isLoading: kpisLoading,
    isError: kpisError,
    error: kpisErrorObj,
    refetch: refetchKpis,
  } = useQuery({
    queryKey: ["project-kpis", projectId],
    queryFn: () => fetchProjectKpis(projectId),
    enabled: Boolean(projectId && project) && canViewDashboard,
  });

  useEffect(() => {
    if (!projectId || !project || !isOnline || warmedRef.current) return;
    if (!isOfflineDBAvailable()) return;
    warmedRef.current = true;
    void warmProjectCache(projectId).then(() => {
      toast.success(t("projectOverview.offlineSaved"));
    });
  }, [projectId, project, isOnline, toast, t]);

  const MODULES = [
    {
      key: "wbs",
      title: t("projectOverview.moduleWbs"),
      icon: Network,
      badge: "bg-brand-100/80 text-brand-700 dark:bg-brand-900/50 dark:text-brand-200",
      href: (id: string) => `/${PATHS.PROJECT}/${id}/${PATHS.PROJECT_WBS}`,
    },
    {
      key: "weather",
      title: t("projectOverview.moduleWeather"),
      icon: CloudSun,
      badge: "bg-info-100/80 text-info-700 dark:bg-info-950/60 dark:text-info-300",
      href: (id: string) => `/${PATHS.PROJECT}/${id}/${PATHS.PROJECT_WEATHER}`,
    },
    {
      key: "schedule",
      title: t("projectOverview.moduleSchedule"),
      icon: CalendarRange,
      badge: "bg-brand-100/80 text-brand-700 dark:bg-brand-900/50 dark:text-brand-200",
      href: (id: string) => `/${PATHS.PROJECT}/${id}/schedule/${PATHS.PROJECT_GANTT}`,
    },
    {
      key: "reports",
      title: t("projectOverview.moduleReports"),
      icon: ClipboardList,
      badge: "bg-safety-100/80 text-safety-700 dark:bg-safety-950/60 dark:text-safety-300",
      href: (id: string) => `/${PATHS.PROJECT}/${id}/${PATHS.PROJECT_DAILY_REPORTS}`,
    },
    {
      key: "costs",
      title: t("projectOverview.moduleCosts"),
      icon: Wallet,
      badge: "bg-success-100/80 text-success-700 dark:bg-success-950/60 dark:text-success-300",
      href: (id: string) => `/${PATHS.PROJECT}/${id}/${PATHS.PROJECT_COSTS}`,
    },
    {
      key: "contracts",
      title: t("projectOverview.moduleContracts"),
      icon: FileText,
      badge: "bg-warning-100/80 text-warning-800 dark:bg-warning-950/60 dark:text-warning-300",
      href: (id: string) => `/${PATHS.PROJECT}/${id}/${PATHS.PROJECT_CONTRACTS}`,
    },
    {
      key: "documents",
      title: t("projectOverview.moduleDocuments"),
      icon: FolderOpen,
      badge: "bg-info-100/80 text-info-700 dark:bg-info-950/60 dark:text-info-300",
      href: (id: string) => `/${PATHS.PROJECT}/${id}/${PATHS.PROJECT_DOCUMENTS}`,
    },
  ];

  const visibleModules = [
    ...BUSINESS_DEPARTMENTS.filter(
      (dept) =>
        has(`view_unit_${dept.slug}`) ||
        has(`edit_unit_${dept.slug}`) ||
        has("view_reports"),
    ).map((dept) => {
      const meta = DEPT_VISUAL_META[dept.slug] ?? DEPT_VISUAL_META.buildings;
      return {
        key: `unit-${dept.slug}`,
        title: t(dept.labelI18nKey, { defaultValue: dept.slug }),
        icon: meta.Icon,
        badge: meta.accentClass,
        href: (id: string) => `/${PATHS.PROJECT}/${id}/${dept.slug}`,
      };
    }),
    ...MODULES.filter((mod) => isProjectPathAllowed(mod.href(projectId), has)),
  ];

  if (isLoading) return <LoadingSkeleton rows={8} />;
  if (projectError) return <QueryErrorState error={projectErr} onRetry={refetchProject} />;
  if (!project) return <EmptyState title={t("project.notFound")} />;

  const activeMembers = members.filter((m) => m.status === "active");
  const formattedAmount =
    project.contract_amount == null || project.contract_amount === ""
      ? "—"
      : Number.isFinite(Number(project.contract_amount))
        ? Number(project.contract_amount).toLocaleString(i18n.language)
        : String(project.contract_amount);
  const showHistoryRow =
    project.can_view_status_undo_history || project.can_view_restore_history;

  return (
    <>
      <Breadcrumb
        items={[
          { label: t("project.title"), href: `/${PATHS.PROJECT}` },
          { label: project.project_name },
        ]}
      />

      <header data-tour="project-overview-header" className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-[1.75rem]">
              {project.project_name}
            </h1>
            <Badge
              variant={projectStatusBadge[project.status] ?? "neutral"}
              label={t(projectStatusI18nKey[project.status] ?? project.status)}
            />
          </div>
          {project.project_code ? (
            <p>
              <bdi className="inline-block rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
                {project.project_code}
              </bdi>
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ProductTourButton onClick={startTour} />
          {canManageProjectSettings ? (
            <Link
              to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_SETTINGS}/${PATHS.PROJECT_MEMBERS}`}
              className={buttonVariants({
                variant: "outline",
                size: "sm",
                className: "min-h-10 rounded-lg px-3.5",
              })}
            >
              <Settings className="size-4" aria-hidden="true" />
              {t("project.settings")}
            </Link>
          ) : null}
        </div>
      </header>

      <ProjectLifecycleBar project={project} />
      <ProjectStatusUndoSection project={project} />
      <ProjectArchiveRestoreDialog project={project} />

      {canViewDashboard ? (
        kpisLoading ? (
          <LoadingSkeleton rows={3} className="mb-6" />
        ) : kpisError ? (
          <QueryErrorState error={kpisErrorObj} onRetry={() => void refetchKpis()} />
        ) : kpis ? (
          <ExecutiveKpiPanel
            projectId={projectId}
            kpis={kpis}
            canViewSchedule={canViewDashboard}
            canViewCost={canViewCost}
            canViewCash={canViewCash}
            canViewAlerts={canViewAlerts}
          />
        ) : null
      ) : null}

      <div data-tour="project-overview-summary" className="mb-6 grid grid-cols-1 gap-4 xl:grid-cols-[2fr_1fr]">
        <section className="velora-surface p-5 sm:p-6">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">
                {t("project.employer")}
              </dt>
              <dd className="text-sm font-semibold text-foreground">
                {project.employer || "—"}
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">
                {t("project.contractor")}
              </dt>
              <dd className="text-sm font-semibold text-foreground">
                {project.contractor || "—"}
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">
                {t("project.amount")}
              </dt>
              <dd className="text-sm font-semibold text-foreground tabular-nums">
                <bdi>{formattedAmount}</bdi>
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">
                {t("project.startDate")}
              </dt>
              <dd className="text-sm font-semibold text-foreground tabular-nums">
                <bdi>{formatDisplayDate(project.start_date)}</bdi>
              </dd>
            </div>
            <div className="space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">
                {t("project.finish")}
              </dt>
              <dd className="text-sm font-semibold text-foreground tabular-nums">
                <bdi>{formatDisplayDate(project.planned_finish_date)}</bdi>
              </dd>
            </div>
          </dl>

          {project.purpose || project.scope_description || project.main_deliverables ? (
            <div className="mt-5 space-y-3 border-t border-border/60 pt-4 text-sm">
              {project.purpose ? (
                <div data-testid="overview-purpose" className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t("project.purpose")}
                  </p>
                  <p className="leading-relaxed text-foreground">{project.purpose}</p>
                </div>
              ) : null}
              {project.scope_description ? (
                <div data-testid="overview-scope" className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t("project.scope")}
                  </p>
                  <p className="leading-relaxed text-foreground">
                    {project.scope_description}
                  </p>
                </div>
              ) : null}
              {project.main_deliverables ? (
                <div data-testid="overview-deliverables" className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t("project.deliverables")}
                  </p>
                  <p className="leading-relaxed text-foreground">
                    {project.main_deliverables}
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="velora-surface flex flex-col p-5 sm:p-6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Users className="size-4 text-muted-foreground" aria-hidden="true" />
              {t("project.activeMembers")}
            </h2>
            <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground tabular-nums">
              {activeMembers.length.toLocaleString(i18n.language)}
            </span>
          </div>
          {activeMembers.length === 0 ? (
            <EmptyState title={t("projectMembers.empty")} className="my-auto py-6" />
          ) : (
            <ul className="space-y-2">
              {activeMembers.slice(0, 6).map((m) => (
                <li
                  key={m.user_id ?? m.invited_email}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/65 bg-muted/20 px-3 py-2 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-100/80 text-xs font-semibold text-brand-700 dark:bg-brand-900/50 dark:text-brand-200"
                    >
                      {getInitials(m.full_name)}
                    </span>
                    <span className="truncate font-medium text-foreground">
                      {m.full_name}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                    {m.roles?.[0] ? formatRoleLabel(m.roles[0], t) : "—"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {visibleModules.length > 0 ? (
        <section data-tour="project-overview-modules" className="mb-6">
          <h2 className="text-section-title mb-3">{t("project.modules")}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visibleModules.map((mod) => {
              const Icon = mod.icon;
              const href = mod.href(projectId);
              const delivery = getRouteDeliveryStatus(href);
              return (
                <Link
                  key={mod.key}
                  to={href}
                  data-delivery-status={delivery.status}
                  data-delivery-phases={delivery.phases.join(",") || undefined}
                  className={cn(
                    "velora-surface group flex items-center justify-between gap-3 p-4 transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:border-brand-300/80 hover:shadow-md dark:hover:border-brand-700/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                    delivery.incomplete && DELIVERY_INCOMPLETE_NAV_CLASS,
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`grid size-9 shrink-0 place-items-center rounded-xl ${mod.badge}`}
                    >
                      <Icon className="size-[18px]" aria-hidden="true" />
                    </span>
                    <span className="truncate text-sm font-semibold text-foreground group-hover:text-primary">
                      {mod.title}
                    </span>
                  </div>
                  <ArrowUpRight
                    className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:text-primary ltr:group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      <div data-tour="project-overview-charter">
        <KickoffCharterPanel projectId={projectId} />
      </div>

      {showHistoryRow ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {project.can_view_status_undo_history ? (
            <ProjectStatusUndoHistory
              key={`status-undo-${project.project_id}`}
              projectId={project.project_id}
            />
          ) : null}
          {project.can_view_restore_history ? (
            <ProjectArchiveRestoreHistory
              key={`restore-${project.project_id}`}
              projectId={project.project_id}
            />
          ) : null}
        </div>
      ) : null}
    </>
  );
}

export default function ProjectOverviewPage() {
  const { projectId = "" } = useParams();

  return (
    <div className="w-full min-w-0 px-4 py-5 sm:px-6 sm:py-6">
      <ProjectProvider projectId={projectId}>
        <OverviewContent />
      </ProjectProvider>
    </div>
  );
}
