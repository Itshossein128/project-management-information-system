import { useTranslation } from "react-i18next";
import {
  Activity,
  ArrowUpRight,
  Banknote,
  ChartNoAxesColumn,
  Clock3,
  Gauge,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import {
  type DashboardFigure,
  figureTitleKey,
  formatFigureValue,
} from "@/app/lib/api/dashboards";
import { cn } from "@/app/lib/utils";

const figureMeta = {
  "evm.spi": {
    Icon: Clock3,
    topBar: "bg-brand-600/85 dark:bg-brand-400/75",
    badge:
      "border-brand-200/80 bg-brand-50/90 text-brand-700 dark:border-brand-800/70 dark:bg-brand-950/60 dark:text-brand-200",
  },
  "evm.cpi": {
    Icon: Gauge,
    topBar: "bg-success-600/85 dark:bg-success-400/75",
    badge:
      "border-success-200/80 bg-success-50/90 text-success-700 dark:border-success-800/70 dark:bg-success-950/55 dark:text-success-300",
  },
  "progress.plan_vs_actual": {
    Icon: Activity,
    topBar: "bg-brand-600/85 dark:bg-brand-400/75",
    badge:
      "border-brand-200/80 bg-brand-50/90 text-brand-700 dark:border-brand-800/70 dark:bg-brand-950/60 dark:text-brand-200",
  },
  "cash.net_balance": {
    Icon: Wallet,
    topBar: "bg-info-600/85 dark:bg-info-400/75",
    badge:
      "border-info-200/80 bg-info-50/90 text-info-700 dark:border-info-800/70 dark:bg-info-950/55 dark:text-info-300",
  },
  "schedule.critical_activities": {
    Icon: TriangleAlert,
    topBar: "bg-safety-500/90 dark:bg-safety-400/85",
    badge:
      "border-safety-200/80 bg-safety-50/90 text-safety-700 dark:border-safety-800/70 dark:bg-safety-950/55 dark:text-safety-300",
  },
  "finance.budget": {
    Icon: Banknote,
    topBar: "bg-success-600/85 dark:bg-success-400/75",
    badge:
      "border-success-200/80 bg-success-50/90 text-success-700 dark:border-success-800/70 dark:bg-success-950/55 dark:text-success-300",
  },
  "finance.actual_cost": {
    Icon: Banknote,
    topBar: "bg-safety-500/90 dark:bg-safety-400/85",
    badge:
      "border-safety-200/80 bg-safety-50/90 text-safety-700 dark:border-safety-800/70 dark:bg-safety-950/55 dark:text-safety-300",
  },
} as const;

const fallbackMeta = {
  Icon: ChartNoAxesColumn,
  topBar: "bg-brand-500/75",
  badge: "border-border/80 bg-muted/65 text-muted-foreground",
};

export function DashboardFigureGrid({
  figures,
  onFigureClick,
  className,
}: {
  figures: DashboardFigure[];
  onFigureClick?: (figure: DashboardFigure) => void;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  if (!figures.length)
    return (
      <p className="text-sm text-muted-foreground">
        {t("dashboard.noFigures")}
      </p>
    );

  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5",
        className,
      )}
    >
      {figures.map((figure, index) => {
        const available = figure.status === "ok" && figure.value != null;
        const clickable =
          available && Boolean(figure.drill?.href && onFigureClick);
        const title = t(figureTitleKey(figure.figure_key), figure.figure_key);
        const meta =
          figureMeta[figure.figure_key as keyof typeof figureMeta] ??
          fallbackMeta;
        const { Icon } = meta;
        const statusNote =
          figure.status === "inactive"
            ? t("dashboard.statusInactive")
            : !available
              ? t("dashboard.statusUnavailable")
              : figure.label_unapproved
                ? t("dashboard.unapprovedLabel")
                : undefined;
        const description =
          figure.figure_key === "evm.spi"
            ? t("dashboard.portfolio.spiDescription")
            : figure.figure_key === "evm.cpi"
              ? t("dashboard.portfolio.cpiDescription")
              : null;
        const Tile = clickable ? "button" : "div";

        return (
          <Tile
            key={figure.figure_key}
            type={clickable ? "button" : undefined}
            onClick={clickable ? () => onFigureClick?.(figure) : undefined}
            aria-label={
              clickable
                ? t("dashboard.portfolio.openIndicator", {
                    indicator: title,
                    value: formatFigureValue(figure, i18n.language),
                  })
                : undefined
            }
            className={cn(
              "velora-kpi-card flex h-full min-h-40 min-w-0 flex-col p-4 text-start",
              figures.length % 2 === 1 &&
                index === figures.length - 1 &&
                "min-[380px]:col-span-2 lg:col-span-1",
              clickable &&
                "group card-interactive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              !available && "border-dashed bg-muted/25 shadow-none",
            )}
            data-testid={`dashboard-figure-${figure.figure_key}`}
          >
            {available ? (
              <span
                aria-hidden="true"
                className={cn("absolute inset-x-0 top-0 h-[2.5px]", meta.topBar)}
              />
            ) : null}
            <span className="flex min-h-9 items-start justify-between gap-2">
              <span className="text-xs font-medium leading-snug text-muted-foreground sm:text-[13px]">
                {title}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-lg border",
                  available
                    ? meta.badge
                    : "border-border/70 bg-muted/60 text-muted-foreground",
                )}
              >
                <Icon className="size-4" />
              </span>
            </span>
            <span className="my-2 break-words text-2xl font-bold tabular-nums tracking-tight text-foreground">
              <bdi>{formatFigureValue(figure, i18n.language)}</bdi>
            </span>
            {description ? (
              <span className="mb-2 text-xs leading-relaxed text-muted-foreground">
                {description}
              </span>
            ) : null}
            {statusNote ? (
              <span
                className={cn(
                  "mt-auto text-xs leading-relaxed",
                  figure.label_unapproved && available
                    ? "font-medium text-warning-800 dark:text-warning-300"
                    : "text-muted-foreground",
                )}
              >
                {statusNote}
              </span>
            ) : null}
            {clickable ? (
              <span className="mt-auto flex items-center justify-between gap-2 border-t border-border/50 pt-2 text-xs font-medium text-muted-foreground transition-colors group-hover:text-primary">
                {t("dashboard.portfolio.viewDetails")}
                <ArrowUpRight
                  className="size-3.5 shrink-0 transition-transform duration-150 group-hover:-translate-y-0.5 ltr:group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            ) : null}
          </Tile>
        );
      })}
    </div>
  );
}
