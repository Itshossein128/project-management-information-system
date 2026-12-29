import { Check, Minus, X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/app/lib/utils";

export type WorkflowStepStatus =
  | "completed"
  | "current"
  | "pending"
  | "skipped"
  | "rejected";

export interface WorkflowStepperItem {
  key: string;
  label: string;
  state: WorkflowStepStatus;
  meta?: ReactNode;
  badgeText?: string;
  title?: string;
}

export interface WorkflowStepperProps {
  steps: WorkflowStepperItem[];
  orientation?: "horizontal" | "vertical";
  compact?: boolean;
  onStepClick?: (step: WorkflowStepperItem, index: number) => void;
  className?: string;
  "aria-label"?: string;
}

function StepNode({
  state,
  stepNumber,
  compact,
}: {
  state: WorkflowStepStatus;
  stepNumber: number;
  compact?: boolean;
}) {
  const sizeCls = compact ? "size-6 text-[11px]" : "size-8 text-xs";
  const iconCls = compact ? "size-3.5" : "size-4";

  switch (state) {
    case "completed":
      return (
        <span
          className={cn(
            "relative flex shrink-0 items-center justify-center rounded-full bg-success-600 text-white shadow-xs ring-2 ring-success-500/15 dark:bg-success-500 dark:text-neutral-950",
            sizeCls,
          )}
        >
          <Check className={cn(iconCls, "stroke-[2.4]")} aria-hidden="true" />
        </span>
      );
    case "current":
      return (
        <span
          className={cn(
            "relative flex shrink-0 items-center justify-center rounded-full bg-brand-700 font-bold tabular-nums text-white shadow-sm ring-4 ring-safety-500/20 dark:bg-brand-500 dark:ring-safety-400/25",
            sizeCls,
          )}
        >
          <span
            aria-hidden="true"
            className="velora-beacon-pulse pointer-events-none absolute inset-0 rounded-full border border-safety-500/60"
          />
          <span className="relative z-10 flex items-center justify-center">
            <span className="size-2 rounded-full bg-safety-400 dark:bg-safety-300" />
          </span>
        </span>
      );
    case "skipped":
      return (
        <span
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full border border-dashed border-border bg-muted text-muted-foreground",
            sizeCls,
          )}
        >
          <Minus className={iconCls} aria-hidden="true" />
        </span>
      );
    case "rejected":
      return (
        <span
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full bg-danger-600 text-white shadow-xs ring-4 ring-danger-500/15 dark:bg-danger-500",
            sizeCls,
          )}
        >
          <X className={cn(iconCls, "stroke-[2.4]")} aria-hidden="true" />
        </span>
      );
    case "pending":
      return (
        <span
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full border-2 border-border bg-card font-semibold tabular-nums text-muted-foreground",
            sizeCls,
          )}
        >
          {stepNumber}
        </span>
      );
  }
}

/**
 * Architectural workflow milestone stepper for approval, procurement, and project lifecycle flows.
 * Supports horizontal (control-room bar) and vertical (dossier timeline) orientations.
 */
export function WorkflowStepper({
  steps,
  orientation = "horizontal",
  compact = false,
  onStepClick,
  className,
  "aria-label": ariaLabel,
}: WorkflowStepperProps) {
  if (!steps.length) return null;

  if (orientation === "vertical") {
    return (
      <div className={cn("min-w-0", className)} aria-label={ariaLabel}>
        <ol className="flex flex-col">
          {steps.map((step, idx) => {
            const isLast = idx === steps.length - 1;
            const clickable = Boolean(onStepClick);
            const content = (
              <>
                <div className="flex flex-col items-center">
                  <StepNode
                    state={step.state}
                    stepNumber={idx + 1}
                    compact={compact}
                  />
                  {!isLast ? (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "my-1 w-0.5 flex-1 min-h-6 rounded-full",
                        step.state === "completed"
                          ? "bg-success-500"
                          : step.state === "rejected"
                            ? "border-s-2 border-dashed border-danger-400 bg-transparent"
                            : "bg-border",
                      )}
                    />
                  ) : null}
                </div>
                <div className={cn("min-w-0 flex-1 pb-5", isLast && "pb-0")}>
                  <div className="flex flex-wrap items-center gap-2">
                    <p
                      className={cn(
                        "text-sm leading-snug",
                        step.state === "current" && "font-bold text-foreground",
                        step.state === "completed" && "font-semibold text-foreground",
                        step.state === "skipped" && "text-muted-foreground line-through",
                        step.state === "rejected" && "font-semibold text-destructive",
                        step.state === "pending" && "font-medium text-muted-foreground",
                      )}
                      title={step.title}
                    >
                      {step.label}
                    </p>
                    {step.badgeText ? (
                      <span className="rounded-md border border-border/80 bg-muted/60 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                        {step.badgeText}
                      </span>
                    ) : null}
                  </div>
                  {step.meta ? (
                    <div className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {step.meta}
                    </div>
                  ) : null}
                </div>
              </>
            );

            return (
              <li
                key={step.key}
                aria-current={step.state === "current" ? "step" : undefined}
                className="flex items-stretch gap-3"
              >
                {clickable ? (
                  <button
                    type="button"
                    onClick={() => onStepClick?.(step, idx)}
                    className="flex w-full items-stretch gap-3 rounded-lg text-start outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {content}
                  </button>
                ) : (
                  content
                )}
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  return (
    <div
      className={cn("overflow-x-auto pb-2 scrollbar-none", className)}
      aria-label={ariaLabel}
    >
      <ol className="flex min-w-max items-start gap-0 px-1">
        {steps.map((step, idx) => {
          const isLast = idx === steps.length - 1;
          const clickable = Boolean(onStepClick);
          const inner = (
            <div
              className={cn(
                "flex flex-col items-center gap-1.5 text-center",
                compact ? "w-24 sm:w-28" : "w-28 sm:w-36",
              )}
            >
              <StepNode
                state={step.state}
                stepNumber={idx + 1}
                compact={compact}
              />
              <p
                className={cn(
                  "text-xs leading-snug [overflow-wrap:anywhere]",
                  step.state === "current" && "font-bold text-foreground",
                  step.state === "completed" && "font-semibold text-foreground",
                  step.state === "skipped" && "text-muted-foreground line-through",
                  step.state === "rejected" && "font-semibold text-destructive",
                  step.state === "pending" && "text-muted-foreground",
                )}
                title={step.title}
              >
                {step.label}
              </p>
              {step.badgeText ? (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-medium tabular-nums ring-1 ring-inset",
                    step.state === "current"
                      ? "bg-safety-100/80 text-safety-800 ring-safety-500/25 dark:bg-safety-950/60 dark:text-safety-300"
                      : "bg-muted/80 text-muted-foreground ring-border/70",
                  )}
                >
                  {step.badgeText}
                </span>
              ) : null}
              {step.meta ? (
                <div className="max-w-32 text-[11px] leading-snug text-muted-foreground">
                  {step.meta}
                </div>
              ) : null}
            </div>
          );

          return (
            <li
              key={step.key}
              aria-current={step.state === "current" ? "step" : undefined}
              className="flex items-start"
            >
              {clickable ? (
                <button
                  type="button"
                  onClick={() => onStepClick?.(step, idx)}
                  className="rounded-lg p-1 -m-1 transition-colors hover:bg-muted/50 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {inner}
                </button>
              ) : (
                inner
              )}
              {!isLast ? (
                <div
                  aria-hidden="true"
                  className={cn(
                    "shrink-0 rounded-full",
                    compact ? "mt-3 h-0.5 w-5 sm:w-7" : "mt-4 h-[2.5px] w-6 sm:w-10",
                    step.state === "completed"
                      ? "bg-success-500"
                      : step.state === "current"
                        ? "bg-gradient-to-r from-brand-500 to-border rtl:bg-gradient-to-l"
                        : step.state === "rejected"
                          ? "border-t-2 border-dashed border-danger-400 bg-transparent"
                          : "bg-border",
                  )}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
