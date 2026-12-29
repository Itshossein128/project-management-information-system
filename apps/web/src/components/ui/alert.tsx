import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/app/lib/utils"

const alertVariants = cva(
  "relative grid w-full grid-cols-[0_minmax(0,1fr)] items-start gap-y-1 rounded-xl border border-s-[3px] px-4 py-3 text-sm shadow-2xs has-[>svg]:grid-cols-[calc(var(--spacing)*4)_minmax(0,1fr)] has-[>svg]:gap-x-3 [&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-current",
  {
    variants: {
      variant: {
        default:
          "border-border/90 border-s-brand-600 bg-card text-card-foreground dark:border-s-brand-400",
        safety:
          "border-safety-300/80 border-s-safety-500 bg-safety-50/80 text-safety-950 dark:border-safety-800/80 dark:border-s-safety-400 dark:bg-safety-950/45 dark:text-safety-100 *:data-[slot=alert-description]:text-safety-900/85 dark:*:data-[slot=alert-description]:text-safety-200 [&>svg]:text-safety-600 dark:[&>svg]:text-safety-400",
        destructive:
          "border-danger-300/80 border-s-danger-600 bg-danger-50/75 text-danger-900 dark:border-danger-800/80 dark:border-s-danger-400 dark:bg-danger-950/40 dark:text-danger-100 *:data-[slot=alert-description]:text-danger-800 dark:*:data-[slot=alert-description]:text-danger-200 [&>svg]:text-danger-600 dark:[&>svg]:text-danger-400",
        success:
          "border-success-300/80 border-s-success-600 bg-success-50/80 text-success-900 dark:border-success-800/80 dark:border-s-success-400 dark:bg-success-950/40 dark:text-success-100 *:data-[slot=alert-description]:text-success-800 dark:*:data-[slot=alert-description]:text-success-200 [&>svg]:text-success-600 dark:[&>svg]:text-success-400",
        warning:
          "border-warning-300/85 border-s-warning-500 bg-warning-50/85 text-warning-900 dark:border-warning-800/80 dark:border-s-warning-400 dark:bg-warning-950/40 dark:text-warning-100 *:data-[slot=alert-description]:text-warning-800 dark:*:data-[slot=alert-description]:text-warning-200 [&>svg]:text-warning-600 dark:[&>svg]:text-warning-400",
        info:
          "border-info-300/80 border-s-info-600 bg-info-50/80 text-info-900 dark:border-info-800/80 dark:border-s-info-400 dark:bg-info-950/40 dark:text-info-100 *:data-[slot=alert-description]:text-info-800 dark:*:data-[slot=alert-description]:text-info-200 [&>svg]:text-info-600 dark:[&>svg]:text-info-400",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Alert({
  className,
  variant,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  )
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        "col-start-2 min-w-0 font-semibold leading-relaxed [overflow-wrap:anywhere]",
        className
      )}
      {...props}
    />
  )
}

function AlertDescription({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "col-start-2 grid justify-items-start gap-1 text-sm text-muted-foreground [&_p]:leading-relaxed",
        className
      )}
      {...props}
    />
  )
}

function AlertAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-action"
      className={cn("col-start-2 mt-2 flex flex-wrap items-center gap-2", className)}
      {...props}
    />
  )
}

export { Alert, AlertTitle, AlertDescription, AlertAction, alertVariants }
