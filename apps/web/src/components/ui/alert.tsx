import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/app/lib/utils"

const alertVariants = cva(
  "relative grid w-full grid-cols-[0_minmax(0,1fr)] items-start gap-y-0.5 rounded-lg border px-4 py-3 text-sm has-[>svg]:grid-cols-[calc(var(--spacing)*4)_minmax(0,1fr)] has-[>svg]:gap-x-3 [&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-current",
  {
    variants: {
      variant: {
        default: "bg-card text-card-foreground",
        destructive:
          "border-danger-300 bg-danger-50/70 text-danger-900 dark:border-danger-800 dark:bg-danger-950/40 dark:text-danger-100 *:data-[slot=alert-description]:text-danger-800 dark:*:data-[slot=alert-description]:text-danger-200 [&>svg]:text-current",
        success:
          "border-success-300 bg-success-50/80 text-success-900 dark:border-success-800 dark:bg-success-950/40 dark:text-success-100 *:data-[slot=alert-description]:text-success-800 dark:*:data-[slot=alert-description]:text-success-200 [&>svg]:text-current",
        warning:
          "border-warning-300 bg-warning-50/80 text-warning-900 dark:border-warning-800 dark:bg-warning-950/40 dark:text-warning-100 *:data-[slot=alert-description]:text-warning-800 dark:*:data-[slot=alert-description]:text-warning-200 [&>svg]:text-current",
        info:
          "border-info-300 bg-info-50/80 text-info-900 dark:border-info-800 dark:bg-info-950/40 dark:text-info-100 *:data-[slot=alert-description]:text-info-800 dark:*:data-[slot=alert-description]:text-info-200 [&>svg]:text-current",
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

export { Alert, AlertTitle, AlertDescription }
