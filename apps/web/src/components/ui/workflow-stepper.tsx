import { Check, Circle, Minus, X } from "lucide-react";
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
  className?: string;
  "aria-label"?: string;
}

function StepBadge({ state }: { state: WorkflowStepStatus }) {
  switch (state) {
    case "completed":
      return (
        <span className="flex size-7 items-center justify-center rounded-full bg-success-600 text-white">
          <Check className="size-4" aria-hidden />
        </span>
      );
    case "current":
      return (
        <span className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground ring-4 ring-primary/20">
          <Circle className="size-3 fill-current" aria-hidden />
        </span>
      );
    case "skipped":
      return (
        <span className="flex size-7 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Minus className="size-4" aria-hidden />
        </span>
      );
    case "rejected":
      return (
        <span className="flex size-7 items-center justify-center rounded-full bg-destructive text-destructive-foreground">
          <X className="size-4" aria-hidden />
        </span>
      );
    case "pending":
      return (
        <span className="flex size-7 items-center justify-center rounded-full border-2 border-muted-foreground/30 bg-background text-muted-foreground">
          <Circle className="size-3" aria-hidden />
        </span>
      );
  }
}

/**
 * Shared horizontal workflow stepper for approval, procurement, and lifecycle flows.
 */
export function WorkflowStepper({
  steps,
  className,
  "aria-label": ariaLabel,
}: WorkflowStepperProps) {
  if (!steps.length) return null;

  return (
    <div className={cn("overflow-x-auto pb-2", className)} aria-label={ariaLabel}>
      <ol className="flex min-w-max items-start gap-0 px-2">
        {steps.map((step, idx) => (
          <li key={step.key} className="flex items-start">
            <div className="flex w-28 flex-col items-center gap-1.5 sm:w-32">
              <StepBadge state={step.state} />
              <p
                className={cn(
                  "text-center text-xs leading-tight",
                  step.state === "current" && "font-semibold text-primary",
                  step.state === "completed" && "font-medium text-foreground",
                  step.state === "skipped" && "text-muted-foreground line-through",
                  step.state === "rejected" && "font-medium text-destructive",
                  step.state === "pending" && "text-muted-foreground",
                )}
                title={step.title}
              >
                {step.label}
              </p>
              {step.badgeText ? (
                <span className="text-[10px] text-muted-foreground">
                  {step.badgeText}
                </span>
              ) : null}
              {step.meta ? (
                <div className="max-w-28 text-center text-[10px] leading-snug text-muted-foreground">
                  {step.meta}
                </div>
              ) : null}
            </div>
            {idx < steps.length - 1 ? (
              <div
                aria-hidden
                className={cn(
                  "mt-3.5 h-0.5 w-6 sm:w-8",
                  step.state === "completed"
                    ? "bg-success-500"
                    : "bg-muted-foreground/20",
                )}
              />
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
