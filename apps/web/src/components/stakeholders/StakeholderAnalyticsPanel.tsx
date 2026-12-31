import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, CheckCircle2, Grid3x3, PhoneCall, Users } from "lucide-react";
import type {
  StakeholderAnalyticsResponse,
  StakeholderIssueCode,
  StakeholderMatrixResponse,
} from "@/app/lib/api/central-data";
import { LoadingSkeleton } from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { KPICard } from "@/components/progress/KPICard";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EMPTY_ROLE_FILTER, formatRoleLabel } from "./stakeholder-roles";

export type StakeholderAnalyticsTab = "role-status" | "coverage" | "completeness" | "matrix";

const INFLUENCE_ROWS = [5, 4, 3, 2, 1] as const;
const INTEREST_COLS = [1, 2, 3, 4, 5] as const;

export interface StakeholderAnalyticsPanelProps {
  analytics?: StakeholderAnalyticsResponse;
  matrix?: StakeholderMatrixResponse;
  canViewSensitive: boolean;
  analyticsLoading: boolean;
  analyticsError?: boolean;
  analyticsErrorObj?: unknown;
  onRetryAnalytics?: () => void;
  matrixLoading: boolean;
  matrixError?: boolean;
  matrixErrorObj?: unknown;
  onRetryMatrix?: () => void;
  activeTab?: StakeholderAnalyticsTab;
  onTabChange?: (tab: StakeholderAnalyticsTab) => void;
  onSelectRoleStatus: (role: string, status: string) => void;
  onSelectIssue: (issue: StakeholderIssueCode) => void;
}

export function StakeholderAnalyticsPanel({
  analytics,
  matrix,
  canViewSensitive,
  analyticsLoading,
  analyticsError = false,
  analyticsErrorObj,
  onRetryAnalytics,
  matrixLoading,
  matrixError = false,
  matrixErrorObj,
  onRetryMatrix,
  activeTab,
  onTabChange,
  onSelectRoleStatus,
  onSelectIssue,
}: StakeholderAnalyticsPanelProps) {
  const { t, i18n } = useTranslation();
  const [internalTab, setInternalTab] = useState<StakeholderAnalyticsTab>("role-status");
  const requestedTab = activeTab ?? internalTab;
  const effectiveTab: StakeholderAnalyticsTab =
    !canViewSensitive && requestedTab === "coverage" ? "role-status" : requestedTab;
  const handleTabChange = (next: string) => {
    const tab = next as StakeholderAnalyticsTab;
    if (!canViewSensitive && tab === "coverage") return;
    if (onTabChange) onTabChange(tab);
    else setInternalTab(tab);
  };
  const locale = i18n.language?.startsWith("en") ? "en-US" : "fa-IR";
  const fmt = (n: number) => new Intl.NumberFormat(locale).format(n);

  const analyticsUnavailable = analyticsLoading || analyticsError || !analytics;
  const coverage = canViewSensitive && !analyticsError ? analytics?.contact_coverage : undefined;
  const coverageDisplay =
    analyticsUnavailable || coverage == null
      ? "—"
      : coverage.coverage_pct == null
        ? t("stakeholderRegister.notCalculable", "قابل محاسبه نیست")
        : `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(coverage.coverage_pct)}%`;

  const oa = !analyticsError ? analytics?.ownership_and_assessment : undefined;

  const matrixLookup = useMemo(() => {
    const map = new Map<string, Array<{ id: string; name: string }>>();
    for (const cell of matrix?.cells ?? []) {
      map.set(`${cell.influence}-${cell.interest}`, cell.stakeholders);
    }
    return map;
  }, [matrix]);

  const renderAnalyticsFallback = () => {
    if (analyticsLoading) {
      return <LoadingSkeleton rows={3} />;
    }
    if (analyticsError) {
      return (
        <div data-testid="analytics-error-state">
          <QueryErrorState
            message={t(
              "stakeholderRegister.analyticsLoadError",
              "بارگذاری تحلیل‌ها و شاخص‌های کیفیت ناموفق بود.",
            )}
            error={analyticsErrorObj}
            onRetry={onRetryAnalytics}
          />
        </div>
      );
    }
    return null;
  };

  return (
    <section
      aria-label={t("stakeholderRegister.analyticsTitle", "تحلیل و کیفیت داده")}
      className="space-y-4"
      data-testid="stakeholder-analytics-panel"
    >
      {/* KPI strip */}
      <div
        data-tour="stakeholders-kpi"
        className={`grid grid-cols-2 gap-3 ${canViewSensitive ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}
      >
        <KPICard
          tone="brand"
          icon={<Users />}
          title={t("stakeholderRegister.kpiTotal", "کل ذی‌نفعان (نمای فعلی)")}
          value={analyticsUnavailable ? "—" : fmt(analytics.total_count)}
        >
          <span className="sr-only" data-testid="stakeholder-total-count">
            {analyticsUnavailable ? "—" : analytics.total_count}
          </span>
        </KPICard>
        <KPICard
          tone="success"
          icon={<CheckCircle2 />}
          title={t("stakeholderRegister.kpiActive", "فعال")}
          value={analyticsUnavailable ? "—" : fmt(analytics.active_count)}
        />
        <KPICard
          tone={oa && oa.deficient_count > 0 ? "warning" : "brand"}
          icon={<AlertCircle />}
          title={t("stakeholderRegister.kpiDeficient", "فعال‌های نیازمند تکمیل")}
          value={analyticsUnavailable || !oa ? "—" : fmt(oa.deficient_count)}
        >
          <span className="sr-only" data-testid="stakeholder-deficient-count">
            {analyticsUnavailable || !oa ? "—" : oa.deficient_count}
          </span>
        </KPICard>
        {canViewSensitive ? (
          <KPICard
            tone="info"
            icon={<PhoneCall />}
            title={t("stakeholderRegister.kpiCoverage", "پوشش تماس (فعال‌ها)")}
            value={coverageDisplay}
          >
            <span className="sr-only" data-testid="stakeholder-contact-coverage">
              {analyticsUnavailable ? "—" : (coverage?.coverage_pct ?? "not_calculable")}
            </span>
          </KPICard>
        ) : null}
      </div>

      {/* Integrated R02-R05 Views */}
      <div className="velora-surface p-4 sm:p-5">
        <Tabs value={effectiveTab} onValueChange={handleTabChange} dir={i18n.dir()}>
          <TabsList className="mb-3.5 h-auto flex-wrap">
            <TabsTrigger
              value="role-status"
              data-testid="tab-r02-role-status"
              data-tour="stakeholders-tab-role-status"
            >
              {t("stakeholderRegister.tabRoleStatus", "توزیع نقش و وضعیت")}
            </TabsTrigger>
            {canViewSensitive ? (
              <TabsTrigger
                value="coverage"
                data-testid="tab-r03-coverage"
                data-tour="stakeholders-tab-coverage"
              >
                {t("stakeholderRegister.tabCoverage", "پوشش تماس")}
              </TabsTrigger>
            ) : null}
            <TabsTrigger
              value="completeness"
              data-testid="tab-r04-completeness"
              data-tour="stakeholders-tab-completeness"
            >
              {t("stakeholderRegister.tabCompleteness", "مسئول و ارزیابی")}
            </TabsTrigger>
            <TabsTrigger
              value="matrix"
              data-testid="tab-r05-matrix"
              data-tour="stakeholders-tab-matrix"
            >
              <Grid3x3 className="size-3.5" aria-hidden="true" />
              {t("stakeholderRegister.tabMatrix", "ماتریس نفوذ و علاقه")}
            </TabsTrigger>
          </TabsList>

          {/* R02: Role x Status distribution */}
          <TabsContent value="role-status" data-testid="panel-r02-role-status">
            {renderAnalyticsFallback() ??
              (analytics && analytics.role_status_distribution.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-border/80">
                  <table className="w-full text-sm tabular-nums">
                    <thead className="border-b border-border/80 bg-muted/60 text-xs font-semibold text-muted-foreground">
                      <tr>
                        <th scope="col" className="px-3.5 py-2.5 text-start">
                          {t("centralData.role", "نقش")}
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 text-center">
                          {t("centralData.statusActive", "فعال")}
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 text-center">
                          {t("centralData.statusInactive", "غیرفعال")}
                        </th>
                        <th scope="col" className="px-3.5 py-2.5 text-center">
                          {t("stakeholderRegister.totalColumn", "جمع")}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {analytics.role_status_distribution.map((item) => {
                        const roleParam = item.normalized_role || EMPTY_ROLE_FILTER;
                        return (
                          <tr
                            key={roleParam}
                            className="transition-colors duration-150 hover:bg-muted/40 dark:hover:bg-muted/25"
                          >
                            <th scope="row" className="px-3.5 py-2.5 text-start font-medium">
                              <button
                                type="button"
                                className="rounded-sm underline decoration-dotted underline-offset-4 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                onClick={() => onSelectRoleStatus(roleParam, "")}
                              >
                                {formatRoleLabel(item.role, t)}
                              </button>
                            </th>
                            <td className="px-3.5 py-2.5 text-center">
                              <button
                                type="button"
                                className="rounded-md px-2 py-0.5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                onClick={() => onSelectRoleStatus(roleParam, "active")}
                              >
                                {fmt(item.active)}
                              </button>
                            </td>
                            <td className="px-3.5 py-2.5 text-center">
                              <button
                                type="button"
                                className="rounded-md px-2 py-0.5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                onClick={() => onSelectRoleStatus(roleParam, "inactive")}
                              >
                                {fmt(item.inactive)}
                              </button>
                            </td>
                            <td className="px-3.5 py-2.5 text-center font-semibold text-foreground">
                              {fmt(item.total)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {t("stakeholderRegister.noResultsDescription", "ردیفی در این نما وجود ندارد.")}
                </p>
              ))}
          </TabsContent>

          {/* R03: Contact coverage (ONLY rendered when canViewSensitive) */}
          {canViewSensitive ? (
            <TabsContent value="coverage" data-testid="panel-r03-coverage">
              {renderAnalyticsFallback() ??
                (coverage ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    <div className="rounded-xl border border-border/80 bg-card p-3.5 shadow-2xs">
                      <div className="text-xs font-medium text-muted-foreground">
                        {t("stakeholderRegister.phoneOnly", "فقط تلفن")}
                      </div>
                      <div className="mt-1 text-lg font-bold tabular-nums text-foreground">
                        {fmt(coverage.phone_only)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-border/80 bg-card p-3.5 shadow-2xs">
                      <div className="text-xs font-medium text-muted-foreground">
                        {t("stakeholderRegister.emailOnly", "فقط ایمیل")}
                      </div>
                      <div className="mt-1 text-lg font-bold tabular-nums text-foreground">
                        {fmt(coverage.email_only)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-border/80 bg-card p-3.5 shadow-2xs">
                      <div className="text-xs font-medium text-muted-foreground">
                        {t("stakeholderRegister.bothChannels", "تلفن و ایمیل")}
                      </div>
                      <div className="mt-1 text-lg font-bold tabular-nums text-success-700 dark:text-success-400">
                        {fmt(coverage.both)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectIssue("no_contact")}
                      data-testid="r03-filter-no-contact"
                      className="card-interactive rounded-xl border border-border/85 bg-card p-3.5 text-start shadow-2xs hover:border-warning-400/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="text-xs font-medium text-muted-foreground">
                        {t("stakeholderRegister.neitherChannel", "بدون راه تماس")}
                      </div>
                      <div
                        className={`mt-1 text-lg font-bold tabular-nums ${
                          coverage.neither > 0
                            ? "text-warning-700 dark:text-warning-300"
                            : "text-foreground"
                        }`}
                      >
                        {fmt(coverage.neither)}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectIssue("invalid_contact")}
                      data-testid="r03-filter-invalid-contact"
                      className="card-interactive rounded-xl border border-border/85 bg-card p-3.5 text-start shadow-2xs hover:border-danger-400/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="text-xs font-medium text-muted-foreground">
                        {t("stakeholderRegister.invalidContacts", "تماس نیازمند اصلاح")}
                      </div>
                      <div
                        className={`mt-1 text-lg font-bold tabular-nums ${
                          coverage.invalid_contact_count > 0
                            ? "text-danger-700 dark:text-danger-400"
                            : "text-foreground"
                        }`}
                      >
                        {fmt(coverage.invalid_contact_count)}
                      </div>
                    </button>
                  </div>
                ) : null)}
            </TabsContent>
          ) : null}

          {/* R04: Ownership & Assessment Completeness */}
          <TabsContent value="completeness" data-testid="panel-r04-completeness">
            {renderAnalyticsFallback() ??
              (oa ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {(
                    [
                      ["missing_owner", oa.missing_owner_count],
                      ["missing_need", oa.missing_need_count],
                      ["missing_role", oa.missing_role_count],
                      ["missing_scores", oa.missing_scores_count],
                    ] as const
                  ).map(([issueCode, count]) => (
                    <button
                      key={issueCode}
                      type="button"
                      data-testid={`r04-filter-${issueCode}`}
                      onClick={() => onSelectIssue(issueCode)}
                      className="card-interactive rounded-xl border border-border/85 bg-card p-3.5 text-start shadow-2xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="text-xs font-medium text-muted-foreground">
                        {t(`stakeholderRegister.issues.${issueCode}`, issueCode)}
                      </div>
                      <div
                        className={`mt-1 text-lg font-bold tabular-nums ${
                          count > 0
                            ? "text-warning-700 dark:text-warning-300"
                            : "text-foreground"
                        }`}
                      >
                        {fmt(count)}
                      </div>
                    </button>
                  ))}
                </div>
              ) : null)}
          </TabsContent>

          {/* R05: Filtered 5x5 Influence-Interest Matrix (all 25 positions) */}
          <TabsContent value="matrix" data-testid="panel-r05-matrix">
            {matrixLoading ? (
              <LoadingSkeleton rows={5} />
            ) : matrixError || !matrix ? (
              <div data-testid="matrix-error-state">
                <QueryErrorState
                  message={t(
                    "stakeholderRegister.matrixLoadError",
                    "بارگذاری ماتریس نفوذ و علاقه ناموفق بود.",
                  )}
                  error={matrixErrorObj}
                  onRetry={onRetryMatrix}
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="success"
                    className="tabular-nums"
                    label={t("stakeholderRegister.matrixComplete", {
                      count: fmt(matrix.complete_count) as unknown as number,
                      defaultValue: `دارای هر دو امتیاز: ${fmt(matrix.complete_count)}`,
                    })}
                    data-testid="matrix-complete-badge"
                  />
                  <Badge
                    variant="warning"
                    className="tabular-nums"
                    label={t("stakeholderRegister.matrixIncomplete", {
                      count: fmt(matrix.incomplete_count) as unknown as number,
                      defaultValue: `ارزیابی ناقص (خارج از ماتریس): ${fmt(matrix.incomplete_count)}`,
                    })}
                    data-testid="matrix-incomplete-badge"
                  />
                </div>

                {matrix.complete_count === 0 ? (
                  <p className="text-sm text-muted-foreground" data-testid="matrix-empty-note">
                    {t(
                      "stakeholderRegister.matrixEmpty",
                      "ذی‌نفع دارای هر دو امتیاز نفوذ و علاقه در این نما وجود ندارد.",
                    )}
                  </p>
                ) : null}

                <div
                  tabIndex={0}
                  role="region"
                  aria-label={t("stakeholderRegister.matrixCaption", "ماتریس ۵×۵ نفوذ در برابر علاقه")}
                  className="overflow-x-auto rounded-lg border border-border/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <table
                    className="w-full min-w-[540px] table-fixed border-collapse text-xs tabular-nums"
                    data-testid="stakeholder-matrix-table"
                  >
                    <caption className="sr-only">
                      {t("stakeholderRegister.matrixCaption", "ماتریس ۵×۵ نفوذ در برابر علاقه")}
                    </caption>
                    <thead className="border-b border-border/80 bg-muted/60 text-muted-foreground">
                      <tr>
                        <th
                          scope="col"
                          className="w-24 border-e border-border/70 px-2.5 py-2 text-start font-semibold"
                        >
                          {t("stakeholderRegister.matrixInfluenceAxis", "نفوذ")} \{" "}
                          {t("stakeholderRegister.matrixInterestAxis", "علاقه")}
                        </th>
                        {INTEREST_COLS.map((intr) => (
                          <th
                            key={intr}
                            scope="col"
                            className="border-e border-border/60 px-2 py-2 text-center font-semibold last:border-e-0"
                          >
                            {t("stakeholderRegister.matrixInterestAxis", "علاقه")} {fmt(intr)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {INFLUENCE_ROWS.map((inf) => (
                        <tr key={inf} className="align-top">
                          <th
                            scope="row"
                            className="border-e border-border/70 bg-muted/35 px-2.5 py-2.5 text-start font-semibold text-foreground"
                          >
                            {t("stakeholderRegister.matrixInfluenceAxis", "نفوذ")} {fmt(inf)}
                          </th>
                          {INTEREST_COLS.map((intr) => {
                            const list = matrixLookup.get(`${inf}-${intr}`) ?? [];
                            return (
                              <td
                                key={`${inf}-${intr}`}
                                data-testid={`matrix-cell-${inf}-${intr}`}
                                data-influence={inf}
                                data-interest={intr}
                                className="min-h-14 border-e border-border/60 p-2 align-top last:border-e-0"
                              >
                                {list.length > 0 ? (
                                  <div className="flex flex-wrap gap-1">
                                    {list.map((st) => (
                                      <Badge
                                        key={st.id}
                                        variant="outline"
                                        size="sm"
                                        dot={false}
                                        label={st.name}
                                        data-testid={`matrix-chip-${st.id}`}
                                      />
                                    ))}
                                  </div>
                                ) : (
                                  <span
                                    className="text-muted-foreground/60"
                                    aria-label={t("stakeholderRegister.matrixCellEmpty", "خالی")}
                                  >
                                    —
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </section>
  );
}
