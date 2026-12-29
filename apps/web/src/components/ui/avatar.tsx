import * as React from "react";
import { Avatar as AvatarPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/app/lib/utils";

const avatarVariants = cva(
  "relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden font-semibold ring-1 ring-inset",
  {
    variants: {
      size: {
        xs: "size-6 text-[10px]",
        sm: "size-8 text-xs",
        md: "size-9 text-xs",
        lg: "size-11 text-sm",
        xl: "size-14 text-base",
      },
      shape: {
        architectural: "rounded-lg",
        circle: "rounded-full",
      },
      tone: {
        brand:
          "bg-brand-100/90 text-brand-800 ring-brand-500/20 dark:bg-brand-900/65 dark:text-brand-100 dark:ring-brand-400/25",
        solid:
          "bg-brand-700 text-white ring-white/15 dark:bg-brand-600",
        safety:
          "bg-safety-100/90 text-safety-800 ring-safety-500/25 dark:bg-safety-950/60 dark:text-safety-200 dark:ring-safety-400/30",
        success:
          "bg-success-100/90 text-success-800 ring-success-500/25 dark:bg-success-950/60 dark:text-success-200",
        info:
          "bg-info-100/90 text-info-800 ring-info-500/25 dark:bg-info-950/60 dark:text-info-200",
        neutral:
          "bg-muted text-muted-foreground ring-border/90",
      },
    },
    defaultVariants: {
      size: "md",
      shape: "architectural",
      tone: "brand",
    },
  },
);

const statusDotColors = {
  online: "bg-success-500",
  busy: "bg-safety-500",
  away: "bg-warning-500",
  offline: "bg-neutral-400",
} as const;

export type AvatarStatus = keyof typeof statusDotColors;

export interface AvatarProps
  extends React.ComponentProps<typeof AvatarPrimitive.Root>,
    VariantProps<typeof avatarVariants> {
  status?: AvatarStatus;
}

function Avatar({
  className,
  size = "md",
  shape = "architectural",
  tone = "brand",
  status,
  children,
  ...props
}: AvatarProps) {
  return (
    <span className="relative inline-flex shrink-0">
      <AvatarPrimitive.Root
        data-slot="avatar"
        className={cn(avatarVariants({ size, shape, tone }), className)}
        {...props}
      >
        {children}
      </AvatarPrimitive.Root>
      {status ? (
        <span
          aria-hidden="true"
          className={cn(
            "absolute -bottom-0.5 -end-0.5 block rounded-full ring-2 ring-card",
            size === "xs" || size === "sm" ? "size-2" : "size-2.5",
            statusDotColors[status],
          )}
        />
      ) : null}
    </span>
  );
}

function AvatarImage({
  className,
  ...props
}: React.ComponentProps<typeof AvatarPrimitive.Image>) {
  return (
    <AvatarPrimitive.Image
      data-slot="avatar-image"
      className={cn("aspect-square size-full object-cover", className)}
      {...props}
    />
  );
}

function AvatarFallback({
  className,
  ...props
}: React.ComponentProps<typeof AvatarPrimitive.Fallback>) {
  return (
    <AvatarPrimitive.Fallback
      data-slot="avatar-fallback"
      className={cn(
        "flex size-full items-center justify-center font-bold tracking-tight",
        className,
      )}
      {...props}
    />
  );
}

export interface AvatarGroupProps extends React.ComponentProps<"div"> {
  max?: number;
  size?: VariantProps<typeof avatarVariants>["size"];
}

/** Overlapping roster strip for project teams, engineers, and approvers. */
function AvatarGroup({
  children,
  max,
  size = "sm",
  className,
  ...props
}: AvatarGroupProps) {
  const items = React.Children.toArray(children);
  const visible = max != null && items.length > max ? items.slice(0, max) : items;
  const overflow = max != null && items.length > max ? items.length - max : 0;

  return (
    <div
      data-slot="avatar-group"
      className={cn(
        "flex items-center -space-x-2 rtl:space-x-reverse [&>[data-slot=avatar]]:ring-2 [&>[data-slot=avatar]]:ring-card",
        className,
      )}
      {...props}
    >
      {visible.map((child, idx) => (
        <span key={idx} className="rounded-lg ring-2 ring-card">
          {child}
        </span>
      ))}
      {overflow > 0 ? (
        <span
          className={cn(
            avatarVariants({ size, shape: "architectural", tone: "neutral" }),
            "ring-2 ring-card tabular-nums",
          )}
        >
          <bdi dir="ltr">+{overflow}</bdi>
        </span>
      ) : null}
    </div>
  );
}

export { Avatar, AvatarImage, AvatarFallback, AvatarGroup, avatarVariants };
