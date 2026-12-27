import type { ReactNode } from "react";
import { cn } from "@/app/lib/utils";

export function KPICard({
  title,
  value,
  subtitle,
  trend,
  footer,
  accentClass,
  className,
  children,
}: {
  title: string;
  value: string;
  subtitle?: string;
  trend?: { label: string; positive: boolean } | null;
  footer?: ReactNode;
  accentClass?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "velora-kpi-card flex h-full min-w-0 flex-col gap-2 [overflow-wrap:anywhere]",
        className,
      )}
    >
      {accentClass ? (
        <span
          aria-hidden="true"
          className={cn("absolute inset-x-0 top-0 h-[3px]", accentClass)}
        />
      ) : null}
      <div className="min-w-0">
        <p className="text-sm font-medium leading-5 text-muted-foreground">
          {title}
        </p>
        <p className="mt-1 text-xl font-bold leading-snug text-foreground tabular-nums sm:text-2xl">
          <bdi dir={/[0-9۰-۹]/.test(value) ? "ltr" : "auto"} className={value.length > 10 ? "text-base" : undefined}>{value}</bdi>
        </p>
      </div>
      <div className="mt-auto min-w-0 space-y-1 empty:hidden">
        {subtitle ? (
          <p className="text-xs leading-relaxed text-muted-foreground">{subtitle}</p>
        ) : null}
        {trend ? (
          <span
            className={cn(
              "inline-flex max-w-full items-center text-xs font-medium",
              trend.positive
                ? "text-success-700 dark:text-success-300"
                : "text-danger-700 dark:text-danger-300",
            )}
          >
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
