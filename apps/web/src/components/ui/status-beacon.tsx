import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/app/lib/utils";

const beaconDotVariants = cva("relative block rounded-full", {
  variants: {
    status: {
      live: "bg-success-500",
      active: "bg-brand-600 dark:bg-brand-400",
      safety: "bg-safety-500",
      warning: "bg-warning-500",
      critical: "bg-danger-500",
      syncing: "bg-info-500",
      idle: "bg-neutral-400 dark:bg-neutral-500",
    },
    size: {
      sm: "size-2",
      md: "size-2.5",
      lg: "size-3",
    },
  },
  defaultVariants: {
    status: "active",
    size: "md",
  },
});

const beaconRingVariants = cva(
  "velora-beacon-pulse pointer-events-none absolute inset-0 rounded-full",
  {
    variants: {
      status: {
        live: "bg-success-500/45",
        active: "bg-brand-500/40",
        safety: "bg-safety-500/45",
        warning: "bg-warning-500/45",
        critical: "bg-danger-500/50",
        syncing: "bg-info-500/45",
        idle: "hidden",
      },
    },
    defaultVariants: {
      status: "active",
    },
  },
);

export interface StatusBeaconProps
  extends React.ComponentProps<"span">,
    VariantProps<typeof beaconDotVariants> {
  /** Visible text label (always pair status indicators with text for WCAG 1.4.1). */
  label?: string;
  /** Emit a subtle animated telemetry pulse ring (respects prefers-reduced-motion). */
  pulse?: boolean;
}

/**
 * Site & control-room operational status beacon.
 * Pair with `label` so operational state is never communicated by color alone.
 */
export function StatusBeacon({
  status = "active",
  size = "md",
  label,
  pulse = false,
  className,
  ...props
}: StatusBeaconProps) {
  return (
    <span
      data-slot="status-beacon"
      data-status={status}
      className={cn(
        "inline-flex items-center gap-2 text-xs font-medium text-foreground",
        className,
      )}
      {...props}
    >
      <span className="relative inline-flex shrink-0 items-center justify-center">
        {pulse && status !== "idle" ? (
          <span aria-hidden="true" className={beaconRingVariants({ status })} />
        ) : null}
        <span aria-hidden="true" className={beaconDotVariants({ status, size })} />
      </span>
      {label ? <span>{label}</span> : null}
    </span>
  );
}
