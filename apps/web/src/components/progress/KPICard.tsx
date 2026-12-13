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
        "velora-kpi-card flex h-full min-w-0 flex-col justify-between gap-3",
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
        <p className="truncate text-xs font-medium text-muted-foreground sm:text-sm">
          {title}
        </p>
        <p className="mt-2 text-2xl font-bold tracking-tight text-foreground tabular-nums xl:text-[1.75rem]">
          {value}
        </p>
      </div>
      <div className="min-w-0 space-y-1.5">
        {subtitle ? (
          <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
        ) : null}
        {trend ? (
          <span
            className={cn(
              "inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
              trend.positive
                ? "bg-success-50 text-success-700 dark:bg-success-950/60 dark:text-success-300"
                : "bg-danger-50 text-danger-700 dark:bg-danger-950/60 dark:text-danger-300",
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
