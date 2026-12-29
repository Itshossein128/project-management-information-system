import * as React from "react";
import { Progress as ProgressPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/app/lib/utils";

const trackVariants = cva(
  "relative w-full overflow-hidden rounded-full bg-muted/90 shadow-[var(--shadow-inset)]",
  {
    variants: {
      size: {
        xs: "h-1",
        sm: "h-1.5",
        md: "h-2.5",
        lg: "h-3.5",
      },
    },
    defaultVariants: {
      size: "md",
    },
  },
);

const indicatorVariants = cva(
  "h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none",
  {
    variants: {
      tone: {
        brand: "bg-brand-600 dark:bg-brand-400",
        safety: "bg-safety-500 dark:bg-safety-400",
        success: "bg-success-600 dark:bg-success-500",
        warning: "bg-warning-500 dark:bg-warning-400",
        danger: "bg-danger-600 dark:bg-danger-500",
        info: "bg-info-600 dark:bg-info-400",
      },
    },
    defaultVariants: {
      tone: "brand",
    },
  },
);

export type ProgressTone = NonNullable<VariantProps<typeof indicatorVariants>["tone"]>;

export interface ProgressProps
  extends Omit<React.ComponentProps<typeof ProgressPrimitive.Root>, "value">,
    VariantProps<typeof trackVariants>,
    VariantProps<typeof indicatorVariants> {
  /** Percentage value from 0 to 100. */
  value?: number | null;
  /** Show subtle 25% / 50% / 75% architectural calibration ticks along the track. */
  showScale?: boolean;
  /** Apply subtle diagonal concrete/hazard hatching on the indicator fill. */
  striped?: boolean;
}

function clampPct(value: number | null | undefined): number {
  if (value == null || Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function Progress({
  className,
  value = 0,
  size = "md",
  tone = "brand",
  showScale = false,
  striped = false,
  ...props
}: ProgressProps) {
  const pct = clampPct(value);

  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      value={pct}
      max={100}
      className={cn(trackVariants({ size }), className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className={cn(
          indicatorVariants({ tone }),
          striped && "velora-hatch-pattern",
        )}
        style={{ width: `${pct}%` }}
      />
      {showScale ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex justify-evenly"
        >
          <span className="h-full w-px bg-card/55 dark:bg-background/45" />
          <span className="h-full w-px bg-card/55 dark:bg-background/45" />
          <span className="h-full w-px bg-card/55 dark:bg-background/45" />
        </span>
      ) : null}
    </ProgressPrimitive.Root>
  );
}

export interface PlannedActualBarProps {
  /** Actual achieved percentage (0..100). */
  actual: number;
  /** Planned baseline percentage (0..100). When omitted, renders actual only. */
  planned?: number | null;
  /** Optional caption above the meter (e.g. "پیشرفت فیزیکی" / "Physical Progress"). */
  label?: string;
  /** Localized labels for the accessible breakdown row. */
  actualLabel?: string;
  plannedLabel?: string;
  /** Override semantic fill tone; otherwise inferred from variance (actual - planned). */
  tone?: ProgressTone;
  size?: "sm" | "md" | "lg";
  /** Show 25/50/75 calibration ticks. */
  showScale?: boolean;
  /** Compact mode hides the legend row beneath the bar. */
  compact?: boolean;
  className?: string;
}

/**
 * Velora EVM / Schedule dual-track progress bar.
 * Renders actual execution fill alongside a crisp planned-baseline datum needle
 * and accessible variance readout (never conveys status by color alone).
 */
function PlannedActualBar({
  actual,
  planned,
  label,
  actualLabel = "واقعی",
  plannedLabel = "برنامه‌ای",
  tone,
  size = "md",
  showScale = true,
  compact = false,
  className,
}: PlannedActualBarProps) {
  const safeActual = clampPct(actual);
  const hasPlanned = planned != null && !Number.isNaN(planned);
  const safePlanned = hasPlanned ? clampPct(planned) : null;
  const variance = safePlanned != null ? safeActual - safePlanned : null;

  const resolvedTone: ProgressTone =
    tone ??
    (variance == null
      ? "brand"
      : variance >= -1
        ? "success"
        : variance >= -10
          ? "warning"
          : "danger");

  const varianceSign = variance != null && variance > 0 ? "+" : "";
  const varianceText =
    variance != null ? `${varianceSign}${variance.toFixed(1)}%` : null;

  return (
    <div
      data-slot="planned-actual-bar"
      className={cn("min-w-0 space-y-1.5", className)}
    >
      {label || !compact ? (
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
          {label ? (
            <span className="font-medium text-foreground">{label}</span>
          ) : (
            <span className="text-muted-foreground">
              {actualLabel}:{" "}
              <bdi dir="ltr" className="font-semibold text-foreground tabular-nums">
                {safeActual.toFixed(1)}%
              </bdi>
            </span>
          )}
          <div className="flex items-center gap-2 tabular-nums">
            {label ? (
              <bdi dir="ltr" className="font-semibold text-foreground">
                {safeActual.toFixed(1)}%
              </bdi>
            ) : null}
            {varianceText ? (
              <span
                className={cn(
                  "inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
                  variance! >= -1
                    ? "bg-success-50 text-success-700 ring-success-600/20 dark:bg-success-950/50 dark:text-success-300"
                    : variance! >= -10
                      ? "bg-warning-50 text-warning-800 ring-warning-600/25 dark:bg-warning-950/50 dark:text-warning-300"
                      : "bg-danger-50 text-danger-700 ring-danger-600/20 dark:bg-danger-950/50 dark:text-danger-300",
                )}
              >
                <bdi dir="ltr">{varianceText}</bdi>
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="relative py-1">
        <Progress
          value={safeActual}
          tone={resolvedTone}
          size={size}
          showScale={showScale}
          aria-label={label ?? actualLabel}
        />
        {safePlanned != null ? (
          <span
            aria-hidden="true"
            title={`${plannedLabel}: ${safePlanned.toFixed(1)}%`}
            className="pointer-events-none absolute top-0 bottom-0 z-10 w-[2.5px] -translate-x-1/2 rounded-full bg-brand-900 shadow-[0_0_0_1.5px_var(--card)] dark:bg-neutral-50 rtl:translate-x-1/2"
            style={{
              insetInlineStart: `clamp(2px, ${safePlanned}%, calc(100% - 2px))`,
            }}
          />
        ) : null}
      </div>

      {!compact && safePlanned != null ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={cn("size-2 rounded-xs", indicatorVariants({ tone: resolvedTone }))}
            />
            {actualLabel}:{" "}
            <bdi dir="ltr" className="font-medium text-foreground">
              {safeActual.toFixed(1)}%
            </bdi>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-[2.5px] rounded-full bg-brand-900 dark:bg-neutral-50"
            />
            {plannedLabel}:{" "}
            <bdi dir="ltr" className="font-medium text-foreground">
              {safePlanned.toFixed(1)}%
            </bdi>
          </span>
        </div>
      ) : null}
    </div>
  );
}

export { Progress, PlannedActualBar, trackVariants, indicatorVariants };
