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

export const DEPT_VISUAL_META: Record<string, { Icon: typeof Building2 }> = {
  "daily-reports": { Icon: ClipboardCheck },
  buildings: { Icon: Building2 },
  electrical: { Icon: Zap },
  mechanical: { Icon: Wrench },
  machinery: { Icon: Truck },
  warehouse: { Icon: Warehouse },
  security: { Icon: ShieldAlert },
};

const unitLink =
  "inline-flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 border-transparent px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current=page]:border-safety-500 aria-[current=page]:font-semibold aria-[current=page]:text-foreground sm:min-h-10";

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
      className="scrollbar-none flex min-w-0 items-center overflow-x-auto border-b"
      data-testid="specialty-units-quick-bar"
    >
      {showDailyReports ? (
        <>
          <button
            type="button"
            onClick={() => navigate(`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_DAILY_REPORTS}`)}
            aria-current={isDailyReportsActive ? "page" : undefined}
            className={unitLink}
          >
            <ClipboardCheck className="size-3.5" aria-hidden="true" />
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
            className={unitLink}
          >
            <ItemIcon className="size-3.5" aria-hidden="true" />
            <span>{t(item.labelI18nKey)}</span>
          </button>
        );
      })}
    </nav>
  );
}
