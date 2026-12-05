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
    accentClass: "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25",
    topBarClass: "from-amber-500 via-amber-600 to-brand-700",
    activePillClass: "border-amber-600/30 bg-amber-600 text-white shadow-sm",
  },
  mechanical: {
    Icon: Wrench,
    accentClass: "bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25",
    topBarClass: "from-sky-500 via-sky-600 to-brand-700",
    activePillClass: "border-sky-600/30 bg-sky-600 text-white shadow-sm",
  },
  machinery: {
    Icon: Truck,
    accentClass: "bg-orange-500/12 text-orange-700 dark:text-orange-300 border-orange-500/25",
    topBarClass: "from-orange-500 via-orange-600 to-brand-700",
    activePillClass: "border-orange-600/30 bg-orange-600 text-white shadow-sm",
  },
  warehouse: {
    Icon: Warehouse,
    accentClass: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    topBarClass: "from-emerald-500 via-emerald-600 to-brand-700",
    activePillClass: "border-emerald-600/30 bg-emerald-600 text-white shadow-sm",
  },
  security: {
    Icon: ShieldAlert,
    accentClass: "bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25",
    topBarClass: "from-rose-500 via-rose-600 to-brand-700",
    activePillClass: "border-rose-600/30 bg-rose-600 text-white shadow-sm",
  },
};

export interface SpecialtyUnitsQuickBarProps {
  projectId: string;
  /** Either `"daily-reports"` or one of the 6 canonical department slugs. */
  activeSlug: string;
  /** Optional ISO or Jalali date preserved as ISO when switching to specialty units. */
  date?: string;
}

export function SpecialtyUnitsQuickBar({
  projectId,
  activeSlug,
  date,
}: SpecialtyUnitsQuickBarProps) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const isFa = (i18n.language || "fa").startsWith("fa");
  const isDailyReportsActive = activeSlug === "daily-reports";
  const normalizedDate = date
    ? /^\d{4}\/\d{2}\/\d{2}$/.test(date.trim())
      ? jalaliToIso(date.trim())
      : date.trim()
    : undefined;

  return (
    <nav
      aria-label={
        isFa
          ? "جابجایی سریع بین گزارش روزانه و واحدهای تخصصی"
          : "Quick switch between daily reports and specialty units"
      }
      className="flex items-center gap-1.5 overflow-x-auto rounded-xl bg-muted/50 p-1"
      data-testid="specialty-units-quick-bar"
    >
      <button
        type="button"
        onClick={() => navigate(`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_DAILY_REPORTS}`)}
        aria-current={isDailyReportsActive ? "page" : undefined}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
          isDailyReportsActive
            ? DEPT_VISUAL_META["daily-reports"].activePillClass
            : "border-transparent text-muted-foreground hover:bg-card hover:text-foreground hover:shadow-2xs"
        }`}
      >
        <ClipboardCheck className="size-3.5" aria-hidden="true" />
        <span>{t("pages.dailyReports.title", isFa ? "گزارش‌های روزانه" : "Daily Reports")}</span>
      </button>

      <span className="mx-0.5 h-4 w-px shrink-0 bg-border" aria-hidden="true" />

      {BUSINESS_DEPARTMENTS.map((item) => {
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
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
              isActive
                ? meta.activePillClass
                : "border-transparent text-muted-foreground hover:bg-card hover:text-foreground hover:shadow-2xs"
            }`}
          >
            <ItemIcon className="size-3.5" aria-hidden="true" />
            <span>{t(item.labelI18nKey)}</span>
          </button>
        );
      })}
    </nav>
  );
}
