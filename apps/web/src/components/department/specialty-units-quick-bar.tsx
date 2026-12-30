import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import {
  Building2,
  ClipboardCheck,
  ShieldAlert,
  Truck,
  Warehouse,
  Wrench,
  Zap,
} from "lucide-react";
import { BUSINESS_DEPARTMENTS } from "@/config/business-departments.config";
import { jalaliToIso } from "@/app/lib/jalali-utils";
import { PATHS } from "@/app/routeVars";

export const DEPT_VISUAL_META: Record<
  string,
  {
    Icon: typeof Building2;
    accentClass: string;
    topBarClass: string;
    activePillClass: string;
  }
> = {
  "daily-reports": {
    Icon: ClipboardCheck,
    accentClass: "bg-safety-500/12 text-safety-700 dark:text-safety-300 border-safety-500/25",
    topBarClass: "from-safety-500 via-safety-600 to-brand-800",
    activePillClass: "border-safety-600/30 bg-safety-600 text-white shadow-sm",
  },
  buildings: {
    Icon: Building2,
    accentClass: "bg-brand-500/12 text-brand-700 dark:text-brand-300 border-brand-500/25",
    topBarClass: "from-brand-700 via-brand-600 to-safety-500",
    activePillClass: "border-brand-800/30 bg-brand-800 text-white shadow-sm",
  },
  electrical: {
    Icon: Zap,
    accentClass: "bg-warning-500/12 text-warning-700 dark:text-warning-300 border-warning-500/25",
    topBarClass: "from-warning-500 via-warning-600 to-brand-700",
    activePillClass: "border-warning-600/30 bg-warning-600 text-white shadow-sm",
  },
  mechanical: {
    Icon: Wrench,
    accentClass: "bg-info-500/12 text-info-700 dark:text-info-300 border-info-500/25",
    topBarClass: "from-info-500 via-info-600 to-brand-700",
    activePillClass: "border-info-600/30 bg-info-600 text-white shadow-sm",
  },
  machinery: {
    Icon: Truck,
    accentClass: "bg-safety-500/12 text-safety-700 dark:text-safety-300 border-safety-500/25",
    topBarClass: "from-safety-500 via-safety-600 to-brand-700",
    activePillClass: "border-safety-600/30 bg-safety-600 text-white shadow-sm",
  },
  warehouse: {
    Icon: Warehouse,
    accentClass: "bg-success-500/12 text-success-700 dark:text-success-300 border-success-500/25",
    topBarClass: "from-success-500 via-success-600 to-brand-700",
    activePillClass: "border-success-600/30 bg-success-600 text-white shadow-sm",
  },
  security: {
    Icon: ShieldAlert,
    accentClass: "bg-danger-500/12 text-danger-700 dark:text-danger-300 border-danger-500/25",
    topBarClass: "from-danger-500 via-danger-600 to-brand-700",
    activePillClass: "border-danger-600/30 bg-danger-600 text-white shadow-sm",
  },
};

export interface SpecialtyUnitsQuickBarProps {
  projectId: string;
  /** Either `"daily-reports"` or one of the 6 canonical department slugs. */
  activeSlug: string;
  /** Optional ISO or Jalali date preserved as ISO when switching to specialty units. */
  date?: string;
  /** When false, hides the consolidated Daily Reports pill (e.g. unit-only reporters). */
  showDailyReports?: boolean;
  /** Optional subset of canonical unit slugs the current user is permitted to access. */
  visibleSlugs?: readonly string[];
}

export function SpecialtyUnitsQuickBar({
  projectId,
  activeSlug,
  date,
  showDailyReports = true,
  visibleSlugs,
}: SpecialtyUnitsQuickBarProps) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const navRef = useRef<HTMLElement>(null);
  const isFa = (i18n.language || "fa").startsWith("fa");
  const isDailyReportsActive = activeSlug === "daily-reports";
  const normalizedDate = date
    ? /^\d{4}\/\d{2}\/\d{2}$/.test(date.trim())
      ? jalaliToIso(date.trim())
      : date.trim()
    : undefined;
  const departments = visibleSlugs
    ? BUSINESS_DEPARTMENTS.filter((item) => visibleSlugs.includes(item.slug))
    : BUSINESS_DEPARTMENTS;

  useEffect(() => {
    const activeEl = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    activeEl?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", inline: "center", block: "nearest" });
  }, [activeSlug]);

  return (
    <nav
      ref={navRef}
      aria-label={
        isFa
          ? "جابجایی سریع بین گزارش روزانه و واحدهای تخصصی"
          : "Quick switch between daily reports and specialty units"
      }
      className="scrollbar-none flex min-w-0 items-center gap-1.5 overflow-x-auto rounded-xl bg-muted/50 p-1"
      data-testid="specialty-units-quick-bar"
    >
      {showDailyReports ? (
        <>
          <button
            type="button"
            onClick={() => navigate(`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_DAILY_REPORTS}`)}
            aria-current={isDailyReportsActive ? "page" : undefined}
            className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-all focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:min-h-8 sm:px-3 sm:py-1.5 ${
              isDailyReportsActive
                ? DEPT_VISUAL_META["daily-reports"].activePillClass
                : "border-transparent text-muted-foreground hover:bg-card hover:text-foreground hover:shadow-2xs"
            }`}
          >
            <ClipboardCheck className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{t("pages.dailyReports.title", isFa ? "گزارش‌های روزانه" : "Daily Reports")}</span>
          </button>

          {departments.length > 0 ? (
            <span className="mx-0.5 h-4 w-px shrink-0 bg-border" aria-hidden="true" />
          ) : null}
        </>
      ) : null}

      {departments.map((item) => {
        const isActive = item.slug === activeSlug;
        const meta = DEPT_VISUAL_META[item.slug] ?? DEPT_VISUAL_META.buildings;
        const ItemIcon = meta.Icon;
        const targetUrl = `/${PATHS.BUSINESS}/${projectId}/${item.slug}${
          normalizedDate ? `?date=${encodeURIComponent(normalizedDate)}` : ""
        }`;
        return (
          <button
            key={item.slug}
            type="button"
            onClick={() => navigate(targetUrl)}
            aria-current={isActive ? "page" : undefined}
            className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-all focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:min-h-8 sm:px-3 sm:py-1.5 ${
              isActive
                ? meta.activePillClass
                : "border-transparent text-muted-foreground hover:bg-card hover:text-foreground hover:shadow-2xs"
            }`}
          >
            <ItemIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{t(item.labelI18nKey)}</span>
          </button>
        );
      })}
    </nav>
  );
}
