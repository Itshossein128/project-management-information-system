import { LoadingMark } from "@/components/ui/loading";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import * as React from "react";

import { cn } from "src/app/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.985] motion-reduce:active:scale-100 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-[inset_0_1px_0_oklch(1_0_0/0.14),var(--shadow-xs)] hover:bg-brand-700 hover:shadow-[inset_0_1px_0_oklch(1_0_0/0.16),var(--shadow-sm)] active:bg-brand-800 dark:shadow-[inset_0_1px_0_oklch(1_0_0/0.28),var(--shadow-xs)] dark:hover:bg-brand-200 dark:active:bg-brand-100",
        safety:
          "bg-highlight text-highlight-foreground shadow-[inset_0_1px_0_oklch(1_0_0/0.18),var(--shadow-xs)] hover:bg-safety-600 hover:shadow-[inset_0_1px_0_oklch(1_0_0/0.2),var(--shadow-sm)] active:bg-safety-700 focus-visible:ring-highlight/30",
        success:
          "bg-success-600 text-white shadow-[inset_0_1px_0_oklch(1_0_0/0.16),var(--shadow-xs)] hover:bg-success-700 hover:shadow-[inset_0_1px_0_oklch(1_0_0/0.18),var(--shadow-sm)] active:bg-success-800 focus-visible:ring-success-500/30",
        destructive:
          "bg-destructive text-destructive-foreground shadow-[inset_0_1px_0_oklch(1_0_0/0.16),var(--shadow-xs)] hover:bg-danger-600 hover:shadow-[inset_0_1px_0_oklch(1_0_0/0.18),var(--shadow-sm)] active:bg-danger-700 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/80 dark:hover:bg-destructive",
        outline:
          "border border-border/90 bg-card text-foreground shadow-2xs hover:border-brand-300 hover:bg-brand-50/55 hover:text-brand-800 hover:shadow-xs dark:bg-card/80 dark:hover:border-brand-700 dark:hover:bg-muted dark:hover:text-foreground",
        blueprint:
          "border border-brand-300/85 bg-brand-50/55 text-brand-800 shadow-2xs hover:border-brand-500/80 hover:bg-brand-100/70 hover:text-brand-950 hover:shadow-xs dark:border-brand-700/75 dark:bg-brand-950/55 dark:text-brand-200 dark:hover:border-brand-500 dark:hover:bg-brand-900/65 dark:hover:text-brand-50",
        "subtle-destructive":
          "border border-danger-300/80 bg-danger-50/70 text-danger-700 shadow-2xs hover:border-danger-400 hover:bg-danger-100/80 hover:text-danger-800 dark:border-danger-800/80 dark:bg-danger-950/45 dark:text-danger-300 dark:hover:border-danger-700 dark:hover:bg-danger-950/75",
        secondary:
          "border border-border/60 bg-secondary text-secondary-foreground shadow-2xs hover:bg-secondary/80",
        ghost:
          "hover:bg-muted hover:text-foreground dark:hover:bg-muted/60",
        link: "text-primary underline-offset-4 hover:underline active:scale-100",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        xs: "h-6 gap-1 rounded-md px-2 text-xs has-[>svg]:px-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9",
        "icon-xs": "size-6 rounded-md [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  loading = false,
  disabled,
  children,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    loading?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot='button'
      data-variant={variant}
      data-size={size}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {loading ? <LoadingMark /> : null}
          {children}
        </>
      )}
    </Comp>
  );
}

export { Button, buttonVariants };
