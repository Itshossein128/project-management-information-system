import type { ReactNode } from "react";
import { cn } from "@/app/lib/utils";
import { PlannedActualBar, type ProgressTone } from "@/components/ui/progress";

const ICON_TONE_CLASSES = {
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
} as const;

export type KPICardTone = keyof typeof ICON_TONE_CLASSES;

const TOP_ACCENT_TONE_CLASSES: Record<KPICardTone, string> = {
  brand: "bg-brand-600/85 dark:bg-brand-400/75",
  safety: "bg-safety-500/90 dark:bg-safety-400/85",
  success: "bg-success-600/85 dark:bg-success-400/75",
  warning: "bg-warning-500/90 dark:bg-warning-400/80",
  danger: "bg-danger-600/85 dark:bg-danger-400/80",
  info: "bg-info-600/85 dark:bg-info-400/75",
};

export interface KPICardProps {
  title: string;
  value: string;
  subtitle?: string;
  trend?: { label: string; positive: boolean } | null;
  footer?: ReactNode;
  /** Semantic tone that styles both the top hairline and icon badge unless overridden. */
  tone?: KPICardTone;
  accentClass?: string;
  /** Optional soft-tinted architectural icon badge. */
  icon?: ReactNode;
  /** Color tone override for the icon badge (defaults to `tone` or `"brand"`). */
  iconTone?: KPICardTone;
  /** Optional compact EVM planned-vs-actual micro-bar inside the KPI card. */
  progress?: { actual: number; planned?: number | null; tone?: ProgressTone };
  interactive?: boolean;
  className?: string;
  children?: ReactNode;
}

export function KPICard({
  title,
  value,
  subtitle,
  trend,
  footer,
  tone,
  accentClass,
  icon,
  iconTone,
  progress,
  interactive = false,
  className,
  children,
}: KPICardProps) {
  const resolvedAccentClass = accentClass ?? (tone ? TOP_ACCENT_TONE_CLASSES[tone] : undefined);
  const resolvedIconTone = iconTone ?? tone ?? "brand";
  return (
    <div
      data-slot="kpi-card"
      className={cn(
        "velora-kpi-card flex h-full min-w-0 flex-col justify-between gap-2.5 [overflow-wrap:anywhere]",
        className,
      )}
    >
      {resolvedAccentClass ? (
        <span
          aria-hidden="true"
          className={cn("absolute inset-x-0 top-0 h-[2.5px]", resolvedAccentClass)}
        />
      ) : null}
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {icon ? (
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-lg border [&_svg]:size-4",
                  ICON_TONE_CLASSES[resolvedIconTone],
                )}
              >
                {icon}
              </span>
            ) : null}
            <p className="text-xs font-medium leading-5 text-muted-foreground sm:text-[13px]">
              {title}
            </p>
          </div>
          {interactive ? (
            <span
              aria-hidden="true"
              className="mt-0.5 text-muted-foreground/50 transition-[color,transform] duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary rtl:group-hover:-translate-x-0.5"
            >
              <svg
                className="size-3.5 rtl:-scale-x-100"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M5 11L11 5M6 5h5v5" />
              </svg>
            </span>
          ) : null}
        </div>
        <p className="mt-2 text-xl font-bold leading-snug tracking-tight text-foreground tabular-nums sm:text-2xl">
          <bdi
            dir={/[0-9۰-۹]/.test(value) ? "ltr" : "auto"}
            className={value.length > 12 ? "text-lg sm:text-xl" : undefined}
          >
            {value}
          </bdi>
        </p>
      </div>
      <div className="mt-auto min-w-0 space-y-2 empty:hidden">
        {progress ? (
          <PlannedActualBar
            actual={progress.actual}
            planned={progress.planned}
            tone={progress.tone}
            size="sm"
            compact
            showScale={false}
          />
        ) : null}
        {subtitle ? (
          <p className="text-xs leading-relaxed text-muted-foreground">
            {subtitle}
          </p>
        ) : null}
        {trend ? (
          <span
            className={cn(
              "inline-flex max-w-full items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
              trend.positive
                ? "bg-success-50 text-success-700 ring-success-600/15 dark:bg-success-950/50 dark:text-success-300 dark:ring-success-500/25"
                : "bg-danger-50 text-danger-700 ring-danger-600/15 dark:bg-danger-950/50 dark:text-danger-300 dark:ring-danger-500/25",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "size-1.5 shrink-0 rounded-full",
                trend.positive ? "bg-success-500" : "bg-danger-500",
              )}
            />
            {trend.label}
          </span>
        ) : null}
        {children}
        {footer ? (
          <div className="pt-1 text-xs text-muted-foreground">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
