import type { ReactNode } from "react";
import {
  Activity,
  AlertTriangle,
  Banknote,
  CalendarClock,
  Clock3,
  Coins,
  Gauge,
  ShieldAlert,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { KPICard, type KPICardTone } from "@/components/progress/KPICard";
import { formatFaAmount } from "@/app/lib/api/economic";
import type { ProjectKpis } from "@/app/lib/api/kpis";
import { formatLocaleDateTime } from "@/app/lib/jalali-utils";
import { PATHS } from "@/app/routeVars";

function fmtPct(v: number | null | undefined, digits = 1): string {
  if (v == null || Number.isNaN(v)) return "—";
  return `${v.toFixed(digits)}%`;
}

function fmtIndex(v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return "—";
  return v.toFixed(3);
}

function fmtCount(v: number | null | undefined): string {
  if (v == null) return "—";
  return String(v);
}

type Section = "schedule" | "cost" | "cash" | "alerts";

const SECTION_TONE: Record<Section, KPICardTone> = {
  schedule: "brand",
  cost: "success",
  cash: "info",
  alerts: "safety",
};

export function ExecutiveKpiPanel({
  projectId,
  kpis,
  canViewSchedule,
  canViewCost,
  canViewCash,
  canViewAlerts,
}: {
  projectId: string;
  kpis: ProjectKpis;
  canViewSchedule: boolean;
  canViewCost: boolean;
  canViewCash: boolean;
  canViewAlerts: boolean;
}) {
  const { t, i18n } = useTranslation();
  const p = kpis?.panel;
  if (!p) return null;
  const base = `/${PATHS.PROJECT}/${projectId}`;
  const plannedProgress =
    p.physical_actual_pct != null && p.schedule_variance_pct != null
      ? Math.max(0, Math.min(100, p.physical_actual_pct - p.schedule_variance_pct))
      : undefined;

  const cards: Array<{
    section: Section;
    key: string;
    title: string;
    value: string;
    subtitle?: string;
    href: string;
    icon: ReactNode;
    progress?: { actual: number; planned?: number | null };
    trend?: { label: string; positive: boolean } | null;
  }> = [
    {
      section: "schedule",
      key: "spi",
      title: "SPI",
      value: fmtIndex(p.spi),
      subtitle: t("dashboard.spiSubtitle"),
      href: `${base}/${PATHS.PROJECT_PROGRESS}`,
      icon: <Clock3 />,
      trend:
        p.spi == null
          ? null
          : {
              label: p.spi >= 1 ? t("dashboard.onTrack") : t("dashboard.behindSchedule"),
              positive: p.spi >= 1,
            },
    },
    {
      section: "schedule",
      key: "physical",
      title: t("dashboard.physicalProgress"),
      value: fmtPct(p.physical_actual_pct),
      subtitle: `${t("dashboard.variance")}: \u2066${fmtPct(p.schedule_variance_pct)}\u2069`,
      href: `${base}/${PATHS.PROJECT_PROGRESS}`,
      icon: <TrendingUp />,
      progress:
        p.physical_actual_pct != null
          ? { actual: p.physical_actual_pct, planned: plannedProgress }
          : undefined,
    },
    {
      section: "schedule",
      key: "sv",
      title: t("dashboard.scheduleVariance"),
      value: fmtPct(p.schedule_variance_pct),
      href: `${base}/schedule/${PATHS.PROJECT_GANTT}`,
      icon: <Activity />,
      trend:
        p.schedule_variance_pct == null
          ? null
          : {
              label:
                p.schedule_variance_pct >= 0
                  ? t("dashboard.aheadOfSchedule")
                  : t("dashboard.behindSchedule"),
              positive: p.schedule_variance_pct >= 0,
            },
    },
    {
      section: "schedule",
      key: "critical",
      title: t("dashboard.criticalActivities"),
      value: fmtCount(p.critical_activities),
      href: `${base}/schedule/${PATHS.PROJECT_GANTT}`,
      icon: <AlertTriangle />,
    },
    {
      section: "schedule",
      key: "behind",
      title: t("dashboard.behindSchedule"),
      value: fmtCount(p.behind_schedule),
      href: `${base}/${PATHS.PROJECT_PROGRESS}`,
      icon: <CalendarClock />,
      trend:
        p.behind_schedule > 0
          ? { label: t("dashboard.actionNeeded"), positive: false }
          : { label: t("dashboard.noDelay"), positive: true },
    },
    {
      section: "cost",
      key: "cpi",
      title: "CPI",
      value: fmtIndex(p.cpi),
      subtitle: t("dashboard.cpiSubtitle"),
      href: `${base}/${PATHS.PROJECT_COSTS}`,
      icon: <Gauge />,
      trend:
        p.cpi == null
          ? null
          : {
              label: p.cpi >= 1 ? t("dashboard.underBudget") : t("dashboard.overBudget"),
              positive: p.cpi >= 1,
            },
    },
    {
      section: "cost",
      key: "budget",
      title: t("dashboard.budgetConsumption"),
      value: fmtPct(p.budget_consumption_pct),
      href: `${base}/${PATHS.PROJECT_COSTS}`,
      icon: <Coins />,
      progress:
        p.budget_consumption_pct != null
          ? { actual: p.budget_consumption_pct }
          : undefined,
    },
    {
      section: "cash",
      key: "net_cash",
      title: t("dashboard.netCash"),
      value: formatFaAmount(p.net_cash),
      href: `${base}/${PATHS.PROJECT_CASH_FLOW}`,
      icon: <Wallet />,
      trend: p.has_cash_gap
        ? { label: t("dashboard.cashGap"), positive: false }
        : { label: t("dashboard.noCashGap"), positive: true },
    },
    {
      section: "cash",
      key: "cash_gap",
      title: t("dashboard.cashGap"),
      value: p.has_cash_gap ? t("common.yes") : t("common.no"),
      href: `${base}/${PATHS.PROJECT_CASH_FLOW}`,
      icon: <Banknote />,
    },
    {
      section: "alerts",
      key: "alerts",
      title: t("dashboard.openAlerts"),
      value: fmtCount(p.open_alerts),
      href: `${base}/${PATHS.PROJECT_ALERTS}`,
      icon: <ShieldAlert />,
      trend:
        p.open_alerts > 0
          ? { label: t("dashboard.needsReview"), positive: false }
          : { label: t("dashboard.allClear"), positive: true },
    },
  ];

  const visible = cards.filter((c) => {
    if (c.section === "schedule") return canViewSchedule;
    if (c.section === "cost") return canViewCost;
    if (c.section === "cash") return canViewCash;
    if (c.section === "alerts") return canViewAlerts;
    return false;
  });

  if (visible.length === 0) return null;

  return (
    <section className="mb-6" data-testid="executive-kpi-panel">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-section-title">{t("dashboard.projectIndicators")}</h2>
        <span className="rounded-md border border-border/75 bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground tabular-nums shadow-2xs">
          {t("dashboard.asOf", { date: `\u2066${formatLocaleDateTime(kpis.as_of, i18n.language)}\u2069` })}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {visible.map((c) => (
          <Link
            key={c.key}
            to={c.href}
            className="group block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <KPICard
              title={c.title}
              value={c.value}
              subtitle={c.subtitle}
              trend={c.trend}
              tone={SECTION_TONE[c.section]}
              icon={c.icon}
              progress={c.progress}
              interactive
              className="p-4"
            />
          </Link>
        ))}
      </div>
    </section>
  );
}
