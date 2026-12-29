import type { ReactNode } from "react";
import { cn } from "@/app/lib/utils";

export type StatTone =
  | "default"
  | "brand"
  | "safety"
  | "success"
  | "warning"
  | "danger"
  | "info";

const valueToneClasses: Record<StatTone, string> = {
  default: "text-foreground",
  brand: "text-brand-700 dark:text-brand-300",
  safety: "text-safety-700 dark:text-safety-400",
  success: "text-success-700 dark:text-success-400",
  warning: "text-warning-700 dark:text-warning-300",
  danger: "text-danger-700 dark:text-danger-400",
  info: "text-info-700 dark:text-info-400",
};

export interface StatStripProps extends React.ComponentProps<"dl"> {
  /** Number of columns at desktop widths (`2 | 3 | 4 | 5`). */
  columns?: 2 | 3 | 4 | 5;
  /** Optional 3px Velora structural top bar. */
  accent?: boolean;
}

const columnClasses: Record<NonNullable<StatStripProps["columns"]>, string> = {
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
  5: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5",
};

/**
 * Architectural Engineering Title Block — a crisp 1px hairline-divided specification strip
 * for contract metadata, daily report headers, project profiles, and EVM summaries.
 */
export function StatStrip({
  columns = 4,
  accent = false,
  className,
  children,
  ...props
}: StatStripProps) {
  return (
    <div
      data-slot="stat-strip"
      className={cn(
        "velora-title-block relative",
        className,
      )}
    >
      {accent ? (
        <span aria-hidden="true" className="velora-structural-rule block" />
      ) : null}
      <dl
        className={cn(
          "grid -me-px -mb-px bg-card",
          columnClasses[columns],
        )}
        {...props}
      >
        {children}
      </dl>
    </div>
  );
}

export interface StatItemProps {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: string;
  icon?: ReactNode;
  tone?: StatTone;
  /** Isolate value in `<bdi dir="ltr">` when rendering numeric/code strings. */
  numeric?: boolean;
  className?: string;
}

export function StatItem({
  label,
  value,
  unit,
  hint,
  icon,
  tone = "default",
  numeric = false,
  className,
}: StatItemProps) {
  const isNumericString =
    numeric || (typeof value === "string" && /[0-9۰-۹]/.test(value));

  return (
    <div
      data-slot="stat-item"
      className={cn(
        "flex min-w-0 flex-col justify-between gap-1 border-e border-b border-border/75 bg-card px-4 py-3.5 [overflow-wrap:anywhere]",
        className,
      )}
    >
      <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {icon ? (
          <span
            aria-hidden="true"
            className="inline-flex shrink-0 text-muted-foreground/80 [&_svg]:size-3.5"
          >
            {icon}
          </span>
        ) : null}
        <span className="truncate">{label}</span>
      </dt>
      <dd
        className={cn(
          "flex flex-wrap items-baseline gap-1.5 text-base font-bold leading-snug tabular-nums sm:text-lg",
          valueToneClasses[tone],
        )}
      >
        {isNumericString && (typeof value === "string" || typeof value === "number") ? (
          <bdi dir="ltr">{value}</bdi>
        ) : (
          value
        )}
        {unit ? (
          <span className="text-xs font-medium text-muted-foreground">
            {unit}
          </span>
        ) : null}
      </dd>
      {hint ? (
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
