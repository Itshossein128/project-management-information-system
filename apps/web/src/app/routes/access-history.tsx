import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileClock,
  Filter,
  FolderKanban,
  History,
  KeyRound,
  LogIn,
  Mail,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  User,
  UserCog,
  Users,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { useTranslation } from "react-i18next";

import {
  formatAccessAction,
  formatAccessPayloadEntries,
  type FormattedAccessEntry,
} from "@/app/lib/access-history-format";
import { fetchAccessChanges, type AccessChange } from "@/app/lib/api/members";
import { formatLocaleDateTime } from "@/app/lib/jalali-utils";
import { formatRoleLabel } from "@/app/lib/role-labels";
import { cn } from "@/app/lib/utils";
import { PATHS } from "@/app/routeVars";
import { JalaliDatePicker } from "@/components/form/JalaliDatePicker";
import { EmptyState } from "@/components/layout/empty-state";
import { Breadcrumb, PageHeader } from "@/components/layout/page-header";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { buildAccessHistoryTour } from "@/components/tour/completed-tours";
import { useProductTour } from "@/components/tour/useProductTour";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CodeBadge } from "@/components/ui/code-badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { StatItem, StatStrip } from "@/components/ui/stat-strip";
import { StatusBeacon } from "@/components/ui/status-beacon";

type EventTone = "brand" | "safety" | "success" | "warning" | "danger" | "info";

interface EventVisualMeta {
  tone: EventTone;
  icon: ReactNode;
}

const ORIGIN_KEYS = ["role", "exception", "membership", "account", "event"] as const;
type OriginFilter = "all" | (typeof ORIGIN_KEYS)[number];

const ORIGIN_BADGE_VARIANT: Record<string, BadgeProps["variant"]> = {
  role: "brand",
  exception: "safety",
  membership: "info",
  account: "warning",
  event: "neutral",
};

const TONE_RAIL_CLASS: Record<EventTone, string> = {
  brand: "bg-brand-600 dark:bg-brand-400",
  safety: "bg-safety-500",
  success: "bg-success-600 dark:bg-success-400",
  warning: "bg-warning-500",
  danger: "bg-danger-600 dark:bg-danger-400",
  info: "bg-info-600 dark:bg-info-400",
};

const TONE_ICON_CLASS: Record<EventTone, string> = {
  brand:
    "border-brand-200/80 bg-brand-50/90 text-brand-700 dark:border-brand-800/70 dark:bg-brand-950/60 dark:text-brand-200",
  safety:
    "border-safety-200/90 bg-safety-50/90 text-safety-700 dark:border-safety-800/70 dark:bg-safety-950/55 dark:text-safety-300",
  success:
    "border-success-200/90 bg-success-50/90 text-success-700 dark:border-success-800/70 dark:bg-success-950/55 dark:text-success-300",
  warning:
    "border-warning-200/90 bg-warning-50/90 text-warning-700 dark:border-warning-800/70 dark:bg-warning-950/55 dark:text-warning-300",
  danger:
    "border-danger-200/90 bg-danger-50/90 text-danger-700 dark:border-danger-800/70 dark:bg-danger-950/55 dark:text-danger-300",
  info: "border-info-200/90 bg-info-50/90 text-info-700 dark:border-info-800/70 dark:bg-info-950/55 dark:text-info-300",
};

function getEventVisualMeta(row: AccessChange): EventVisualMeta {
  const action = row.action ?? "";
  if (
    action.includes("refusal") ||
    action.includes("refused") ||
    action.includes("denied") ||
    action.includes("deleted") ||
    action.includes("cancelled")
  ) {
    return { tone: "danger", icon: <ShieldAlert className="size-4" /> };
  }
  if (
    action.includes("override") ||
    action.includes("break_glass") ||
    action.includes("sensitive_export") ||
    row.origin === "exception"
  ) {
    return { tone: "safety", icon: <KeyRound className="size-4" /> };
  }
  if (action === "login_succeeded") {
    return { tone: "success", icon: <LogIn className="size-4" /> };
  }
  if (
    action === "final_approval" ||
    action === "invitation_accepted" ||
    action === "role_created"
  ) {
    return { tone: "success", icon: <ShieldCheck className="size-4" /> };
  }
  if (action.startsWith("invitation_")) {
    return { tone: "info", icon: <Mail className="size-4" /> };
  }
  if (action.includes("recovery") || action.includes("repaired") || row.origin === "account") {
    return { tone: "warning", icon: <AlertTriangle className="size-4" /> };
  }
  if (row.origin === "membership") {
    return { tone: "info", icon: <Users className="size-4" /> };
  }
  return { tone: "brand", icon: <UserCog className="size-4" /> };
}

function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return "؟";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function isTechnicalValue(value: string): boolean {
  return /^[a-zA-Z0-9_.:@/+ -]+$/.test(value) && /[a-zA-Z0-9]/.test(value);
}

function PayloadDiffBox({
  title,
  entries,
  emptyLabel,
  variant,
  changedKeys,
  locale,
}: {
  title: string;
  entries: FormattedAccessEntry[];
  emptyLabel: string;
  variant: "before" | "after";
  changedKeys: Set<string>;
  locale: string;
}) {
  const isAfter = variant === "after";
  return (
    <div
      className={cn(
        "min-w-0 rounded-lg border p-3",
        isAfter
          ? "border-brand-200/75 bg-brand-50/35 dark:border-brand-800/60 dark:bg-brand-950/25"
          : "border-border/75 bg-muted/35 dark:bg-muted/20",
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
            isAfter
              ? "bg-brand-100/80 text-brand-800 ring-brand-600/20 dark:bg-brand-900/60 dark:text-brand-200 dark:ring-brand-400/25"
              : "bg-card text-muted-foreground ring-border/90",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-1.5 rounded-full",
              isAfter ? "bg-brand-600 dark:bg-brand-400" : "bg-muted-foreground/60",
            )}
          />
          {title}
        </span>
        {entries.length > 0 ? (
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {entries.length.toLocaleString(locale)}
          </span>
        ) : null}
      </div>

      {entries.length === 0 ? (
        <p className="text-xs italic text-muted-foreground/80">{emptyLabel}</p>
      ) : (
        <dl className="space-y-1.5">
          {entries.map((entry) => {
            const changed = isAfter && changedKeys.has(entry.key);
            const technical = isTechnicalValue(entry.value);
            return (
              <div
                key={entry.key}
                className={cn(
                  "flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-md px-2 py-1 text-xs",
                  changed && "bg-safety-50/75 ring-1 ring-safety-500/20 dark:bg-safety-950/40 dark:ring-safety-400/25",
                )}
              >
                <dt className="flex items-center gap-1.5 font-medium text-muted-foreground">
                  {changed ? (
                    <span
                      aria-hidden="true"
                      className="size-1.5 shrink-0 rounded-full bg-safety-500"
                    />
                  ) : null}
                  <span>{entry.label}</span>
                </dt>
                <dd
                  className={cn(
                    "min-w-0 font-semibold text-foreground [overflow-wrap:anywhere]",
                    technical && "font-mono text-[11px]",
                  )}
                >
                  {technical ? <bdi dir="ltr">{entry.value}</bdi> : entry.value}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </div>
  );
}

export default function AccessHistoryPage() {
  const { projectId } = useParams();
  const organization = !projectId;
  const { t, i18n } = useTranslation();
  const tourSteps = useMemo(() => buildAccessHistoryTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "access-history",
    steps: tourSteps,
    autoStart: false,
  });

  const [subject, setSubject] = useState("");
  const [actor, setActor] = useState("");
  const [project, setProject] = useState("");
  const [since, setSince] = useState("");
  const [until, setUntil] = useState("");
  const [originFilter, setOriginFilter] = useState<OriginFilter>("all");
  const [page, setPage] = useState(1);
  const [applied, setApplied] = useState({
    subject: "",
    actor: "",
    project: "",
    since: "",
    until: "",
  });

  const query = useQuery({
    queryKey: ["access-history", projectId ?? "organization", applied, page],
    queryFn: () =>
      fetchAccessChanges(projectId ?? null, {
        subject: applied.subject || undefined,
        actor: applied.actor || undefined,
        project: applied.project || undefined,
        since: applied.since || undefined,
        until: applied.until || undefined,
        page,
      }),
  });

  const rawResults = query.data?.results ?? [];
  const filteredResults = useMemo(() => {
    if (originFilter === "all") return rawResults;
    return rawResults.filter((row) => row.origin === originFilter);
  }, [rawResults, originFilter]);

  const totalCount = query.data?.count ?? 0;
  const pageSize = query.data?.page_size ?? 50;
  const currentPage = query.data?.page ?? page;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const hasNext = currentPage * pageSize < totalCount;
  const hasPrev = currentPage > 1;

  const activeServerFilterCount = [
    applied.subject,
    applied.actor,
    organization ? applied.project : "",
    applied.since,
    applied.until,
  ].filter(Boolean).length;

  const hasDraftOrAppliedFilters =
    activeServerFilterCount > 0 ||
    originFilter !== "all" ||
    Boolean(subject || actor || project || since || until);

  const exceptionCount = useMemo(
    () => rawResults.filter((r) => r.origin === "exception").length,
    [rawResults],
  );
  const securityEventCount = useMemo(
    () =>
      rawResults.filter(
        (r) =>
          r.origin === "event" ||
          r.action.includes("refusal") ||
          r.action.includes("refused") ||
          r.action.includes("denied") ||
          r.action.includes("break_glass"),
      ).length,
    [rawResults],
  );

  const originCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const row of rawResults) {
      counts[row.origin] = (counts[row.origin] ?? 0) + 1;
    }
    return counts;
  }, [rawResults]);

  const handleClearFilters = () => {
    setSubject("");
    setActor("");
    setProject("");
    setSince("");
    setUntil("");
    setOriginFilter("all");
    setPage(1);
    setApplied({ subject: "", actor: "", project: "", since: "", until: "" });
  };

  const fmtNum = (n: number) => n.toLocaleString(i18n.language);
  const rangeStart = totalCount === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const rangeEnd = Math.min(totalCount, currentPage * pageSize);

  return (
    <section className="space-y-6">
      <div data-tour="access-history-header">
        <Breadcrumb
          items={
            organization
              ? [
                  { label: t("nav.section.administration") },
                  { label: t("projectMembers.historyTitle") },
                ]
              : [
                  { label: t("project.title"), href: `/${PATHS.PROJECT}` },
                  {
                    label: t("project.settings"),
                    href: `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_SETTINGS}/${PATHS.PROJECT_MEMBERS}`,
                  },
                  { label: t("projectMembers.historyTitle") },
                ]
          }
        />

        <PageHeader
          accent="brand"
          icon={<ShieldCheck />}
          title={t("projectMembers.historyTitle")}
          subtitle={t("projectMembers.historySubtitle")}
          badge={
            <span className="inline-flex items-center rounded-full border border-border/80 bg-card px-2.5 py-1 shadow-2xs">
              <StatusBeacon
                status="live"
                label={
                  organization
                    ? t("projectMembers.historyScopeOrganization")
                    : t("projectMembers.historyScopeProject")
                }
              />
            </span>
          }
          actions={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void query.refetch()}
                disabled={query.isFetching}
              >
                <RefreshCw
                  className={cn("size-4", query.isFetching && "animate-spin")}
                  aria-hidden="true"
                />
                {t("projectMembers.refresh")}
              </Button>
              <ProductTourButton onClick={startTour} />
            </>
          }
        />
      </div>

      {/* Engineering Audit Telemetry Strip */}
      <StatStrip columns={4} accent>
        <StatItem
          icon={<History />}
          label={t("projectMembers.totalRecords")}
          value={query.isLoading ? "—" : fmtNum(totalCount)}
          tone="brand"
          numeric
        />
        <StatItem
          icon={<FileClock />}
          label={t("projectMembers.pageRecords")}
          value={query.isLoading ? "—" : fmtNum(filteredResults.length)}
          tone="info"
          numeric
        />
        <StatItem
          icon={<KeyRound />}
          label={t("projectMembers.exceptionsInPage")}
          value={query.isLoading ? "—" : fmtNum(exceptionCount)}
          tone={exceptionCount > 0 ? "safety" : "default"}
          numeric
        />
        <StatItem
          icon={<ShieldAlert />}
          label={t("projectMembers.securityEventsInPage")}
          value={query.isLoading ? "—" : fmtNum(securityEventCount)}
          tone={securityEventCount > 0 ? "warning" : "default"}
          numeric
        />
      </StatStrip>

      {/* Architectural Filter Panel */}
      <Card variant="blueprint" className="gap-0">
        <CardHeader className="border-b border-border/75 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <span
                aria-hidden="true"
                className="grid size-7 place-items-center rounded-lg border border-brand-200/80 bg-brand-50/90 text-brand-700 dark:border-brand-800/70 dark:bg-brand-950/60 dark:text-brand-200"
              >
                <Filter className="size-3.5" />
              </span>
              {t("projectMembers.filterTitle")}
              {activeServerFilterCount > 0 ? (
                <Badge
                  variant="safety"
                  size="sm"
                  dot={false}
                  label={fmtNum(activeServerFilterCount)}
                />
              ) : null}
            </CardTitle>

            {/* Quick origin facet pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setOriginFilter("all")}
                className={cn(
                  "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  originFilter === "all"
                    ? "border-primary bg-primary text-primary-foreground shadow-2xs"
                    : "border-border/80 bg-card text-muted-foreground hover:border-brand-300 hover:text-foreground",
                )}
              >
                <span>{t("projectMembers.allOrigins")}</span>
                {!query.isLoading ? (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.2 text-[10px] tabular-nums",
                      originFilter === "all"
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {fmtNum(rawResults.length)}
                  </span>
                ) : null}
              </button>
              {ORIGIN_KEYS.map((origin) => {
                const count = originCounts[origin] ?? 0;
                const active = originFilter === origin;
                return (
                  <button
                    key={origin}
                    type="button"
                    onClick={() => setOriginFilter(origin)}
                    className={cn(
                      "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      active
                        ? "border-primary bg-primary text-primary-foreground shadow-2xs"
                        : "border-border/80 bg-card text-muted-foreground hover:border-brand-300 hover:text-foreground",
                    )}
                  >
                    <span>
                      {t(`projectMembers.origins.${origin}`, { defaultValue: origin })}
                    </span>
                    {count > 0 ? (
                      <span
                        className={cn(
                          "rounded-full px-1.5 text-[10px] tabular-nums",
                          active
                            ? "bg-primary-foreground/20 text-primary-foreground"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {fmtNum(count)}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          <form
            data-tour="access-history-filters"
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
              setApplied({ subject, actor, project, since, until });
            }}
          >
            <div
              className={cn(
                "grid grid-cols-1 items-end gap-3.5 sm:grid-cols-2",
                organization ? "lg:grid-cols-5" : "lg:grid-cols-4",
              )}
            >
              <div className="space-y-1.5">
                <Label htmlFor="filter-access-subject" className="text-xs font-medium text-muted-foreground">
                  {t("projectMembers.filterSubject")}
                </Label>
                <div className="relative">
                  <User
                    aria-hidden="true"
                    className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/75"
                  />
                  <Input
                    id="filter-access-subject"
                    aria-label={t("projectMembers.filterSubject")}
                    value={subject}
                    onChange={(event) => setSubject(event.target.value)}
                    placeholder={t("projectMembers.filterSubject")}
                    className="ps-9"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="filter-access-actor" className="text-xs font-medium text-muted-foreground">
                  {t("projectMembers.filterActor")}
                </Label>
                <div className="relative">
                  <UserCog
                    aria-hidden="true"
                    className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/75"
                  />
                  <Input
                    id="filter-access-actor"
                    aria-label={t("projectMembers.filterActor")}
                    value={actor}
                    onChange={(event) => setActor(event.target.value)}
                    placeholder={t("projectMembers.filterActor")}
                    className="ps-9"
                  />
                </div>
              </div>

              {organization ? (
                <div className="space-y-1.5">
                  <Label htmlFor="filter-access-project" className="text-xs font-medium text-muted-foreground">
                    {t("projectMembers.filterProject")}
                  </Label>
                  <div className="relative">
                    <FolderKanban
                      aria-hidden="true"
                      className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/75"
                    />
                    <Input
                      id="filter-access-project"
                      aria-label={t("projectMembers.filterProject")}
                      value={project}
                      onChange={(event) => setProject(event.target.value)}
                      placeholder={t("projectMembers.filterProject")}
                      className="ps-9"
                    />
                  </div>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="filter-access-since" className="text-xs font-medium text-muted-foreground">
                  {t("projectMembers.filterSince")}
                </Label>
                <JalaliDatePicker
                  id="filter-access-since"
                  name="access-since"
                  placeholder={t("projectMembers.sincePlaceholder")}
                  value={since}
                  onChange={setSince}
                  maxDate={until || undefined}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="filter-access-until" className="text-xs font-medium text-muted-foreground">
                  {t("projectMembers.filterUntil")}
                </Label>
                <JalaliDatePicker
                  id="filter-access-until"
                  name="access-until"
                  placeholder={t("projectMembers.untilPlaceholder")}
                  value={until}
                  onChange={setUntil}
                  minDate={since || undefined}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-3.5">
              {hasDraftOrAppliedFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleClearFilters}
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  {t("projectMembers.clearFilters")}
                </Button>
              ) : null}
              <Button type="submit" size="sm">
                <Search className="size-3.5" aria-hidden="true" />
                {t("projectMembers.applyFilters")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Error / Forbidden Banner */}
      {query.isError ? (
        <Alert variant="destructive">
          <ShieldAlert className="size-4" />
          <AlertTitle>{t("projectMembers.historyTitle")}</AlertTitle>
          <AlertDescription>{t("projectMembers.historyForbidden")}</AlertDescription>
        </Alert>
      ) : null}

      {/* Audit Timeline List */}
      <div data-tour="access-history-list" className="space-y-3">
        {query.isLoading ? (
          <div className="space-y-3" aria-busy="true">
            {Array.from({ length: 4 }).map((_, idx) => (
              <Card key={idx} className="gap-3 p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Skeleton className="size-9 rounded-lg" />
                    <div className="space-y-2">
                      <Skeleton className="h-4 w-44" />
                      <Skeleton className="h-3 w-28" />
                    </div>
                  </div>
                  <Skeleton className="h-6 w-32 rounded-md" />
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <Skeleton className="h-16 rounded-lg" />
                  <Skeleton className="h-16 rounded-lg" />
                </div>
              </Card>
            ))}
          </div>
        ) : !query.isError && filteredResults.length === 0 ? (
          <EmptyState
            variant="blueprint"
            icon={<ShieldCheck className="size-6" />}
            title={t("projectMembers.historyEmptyTitle")}
            description={
              hasDraftOrAppliedFilters
                ? t("projectMembers.historyEmptyFiltered")
                : t("projectMembers.historyEmptyDefault")
            }
            action={
              hasDraftOrAppliedFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleClearFilters}
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  {t("projectMembers.clearFilters")}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="space-y-3">
            {filteredResults.map((row) => {
              const visual = getEventVisualMeta(row);
              const actorName = row.actor_name || t("projectMembers.unknownValue");
              const subjectName =
                row.subject_name ||
                (row.role_name ? formatRoleLabel(row.role_name, t) : "") ||
                t("projectMembers.unknownValue");
              const sameActorAndSubject =
                Boolean(row.actor_name) &&
                Boolean(row.subject_name) &&
                row.actor_name === row.subject_name &&
                !row.role_name;

              const beforeEntries = formatAccessPayloadEntries(row.before, t);
              const afterEntries = formatAccessPayloadEntries(row.after, t);
              const beforeMap = new Map(beforeEntries.map((e) => [e.key, e.value]));
              const changedKeys = new Set(
                afterEntries
                  .filter((e) => beforeMap.get(e.key) !== e.value)
                  .map((e) => e.key),
              );

              return (
                <li
                  key={row.id}
                  className="group relative overflow-hidden rounded-xl border border-border/85 bg-card shadow-[var(--shadow-card)] transition-[border-color,box-shadow] duration-150 hover:border-brand-300/80 hover:shadow-[var(--shadow-card-hover)] dark:hover:border-brand-700/75"
                >
                  {/* Semantic Architectural Start Rail */}
                  <span
                    aria-hidden="true"
                    className={cn(
                      "pointer-events-none absolute inset-y-0 start-0 w-[3px]",
                      TONE_RAIL_CLASS[visual.tone],
                    )}
                  />

                  <div className="space-y-3.5 p-4 ps-5 sm:p-5 sm:ps-6">
                    {/* Header Row: Action + Badges + Timestamp */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg border",
                            TONE_ICON_CLASS[visual.tone],
                          )}
                        >
                          {visual.icon}
                        </span>
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold leading-snug text-foreground sm:text-[15px]">
                              {formatAccessAction(row.action, t)}
                            </h3>
                            <Badge
                              variant={ORIGIN_BADGE_VARIANT[row.origin] ?? "neutral"}
                              size="sm"
                              label={t(`projectMembers.origins.${row.origin}`, {
                                defaultValue: row.origin,
                              })}
                            />
                            {row.role_name ? (
                              <Badge
                                variant="outline"
                                size="sm"
                                dot={false}
                                label={formatRoleLabel(row.role_name, t)}
                              />
                            ) : null}
                            {row.unknown.length > 0 ? (
                              <Badge
                                variant="warning"
                                size="sm"
                                label={t("projectMembers.unknownFieldsWarning")}
                              />
                            ) : null}
                          </div>

                          {/* Actor -> Subject Identity Strip */}
                          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-muted/40 px-2 py-0.5 text-foreground">
                              <Avatar size="xs" tone="solid">
                                <AvatarFallback>{getInitials(actorName)}</AvatarFallback>
                              </Avatar>
                              <span className="text-[11px] text-muted-foreground">
                                {t("projectMembers.actorLabel")}:
                              </span>
                              <span className="font-medium">{actorName}</span>
                            </span>

                            {!sameActorAndSubject ? (
                              <>
                                <ArrowRight
                                  aria-hidden="true"
                                  className="size-3.5 shrink-0 text-muted-foreground/70 rtl:rotate-180"
                                />
                                <span className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-card px-2 py-0.5 text-foreground">
                                  <Avatar size="xs" tone="brand">
                                    <AvatarFallback>{getInitials(subjectName)}</AvatarFallback>
                                  </Avatar>
                                  <span className="text-[11px] text-muted-foreground">
                                    {t("projectMembers.subjectLabel")}:
                                  </span>
                                  <span className="font-medium">{subjectName}</span>
                                </span>
                              </>
                            ) : null}

                            {organization && row.project_id ? (
                              <CodeBadge
                                code={row.project_id.slice(0, 8).toUpperCase()}
                                prefix="PRJ"
                                variant="brand"
                                size="xs"
                                copyable
                                copyValue={row.project_id}
                                title={`${t("projectMembers.projectLabel")}: ${row.project_id}`}
                              />
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border/75 bg-muted/35 px-2.5 py-1 text-xs font-medium text-muted-foreground tabular-nums">
                        <Clock className="size-3.5 text-muted-foreground/80" aria-hidden="true" />
                        <bdi dir="ltr">{formatLocaleDateTime(row.created_at, i18n.language)}</bdi>
                      </div>
                    </div>

                    {/* Structured Before / After Diff Panel */}
                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                      <PayloadDiffBox
                        title={t("projectMembers.beforeValue")}
                        entries={beforeEntries}
                        emptyLabel={t("projectMembers.noChangesPayload")}
                        variant="before"
                        changedKeys={changedKeys}
                        locale={i18n.language}
                      />
                      <PayloadDiffBox
                        title={t("projectMembers.afterValue")}
                        entries={afterEntries}
                        emptyLabel={t("projectMembers.noAfterPayload")}
                        variant="after"
                        changedKeys={changedKeys}
                        locale={i18n.language}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Pagination Bar */}
      {!query.isLoading && !query.isError && totalCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/85 bg-card px-4 py-3 shadow-2xs">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
            <span>
              {t("projectMembers.showingRange", {
                from: fmtNum(rangeStart),
                to: fmtNum(rangeEnd),
                total: fmtNum(totalCount),
              })}
            </span>
            <span aria-hidden="true" className="text-border">
              •
            </span>
            <span className="font-medium text-foreground">
              {t("projectMembers.pageOf", {
                page: fmtNum(currentPage),
                total: fmtNum(totalPages),
              })}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasPrev}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
              {t("projectMembers.previousPage")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasNext}
              onClick={() => setPage((current) => current + 1)}
            >
              {t("projectMembers.nextPage")}
              <ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
