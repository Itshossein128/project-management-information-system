import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "src/app/lib/utils";

const cardVariants = cva(
  "relative flex flex-col gap-4 rounded-xl border text-card-foreground py-4 sm:gap-6 sm:py-6",
  {
    variants: {
      variant: {
        default: "border-border/85 bg-card shadow-[var(--shadow-card)]",
        elevated: "border-border/90 bg-card shadow-[var(--shadow-md)]",
        muted: "border-border/75 bg-muted/40 shadow-none dark:bg-muted/25",
        interactive:
          "card-interactive border-border/85 bg-card shadow-[var(--shadow-card)] cursor-pointer",
        accent:
          "overflow-hidden border-border/90 bg-card shadow-[var(--shadow-card)]",
        blueprint:
          "overflow-hidden border-brand-200/90 bg-card shadow-[var(--shadow-card)] dark:border-brand-800/70",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export type CardAccentTone = "brand" | "safety" | "success" | "warning" | "danger" | "info";

export interface CardProps
  extends React.ComponentProps<"div">,
    VariantProps<typeof cardVariants> {
  /** Signal tone for the 3px architectural top rule when `variant="accent" | "blueprint"`. */
  accentTone?: CardAccentTone;
}

function Card({
  className,
  variant = "default",
  accentTone = "brand",
  children,
  ...props
}: CardProps) {
  const showStructuralRule = variant === "accent" || variant === "blueprint";
  return (
    <div
      data-slot="card"
      data-variant={variant}
      className={cn(cardVariants({ variant }), className)}
      {...props}
    >
      {showStructuralRule ? (
        <span
          aria-hidden="true"
          data-tone={accentTone === "brand" || accentTone === "safety" ? undefined : accentTone}
          className="velora-structural-rule absolute inset-x-0 top-0"
        />
      ) : null}
      {variant === "blueprint" ? (
        <span
          aria-hidden="true"
          className="velora-drafting-grid pointer-events-none absolute inset-x-0 top-0 h-24 opacity-50 [mask-image:linear-gradient(to_bottom,black,transparent)]"
        />
      ) : null}
      {children}
    </div>
  );
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot='card-header'
      className={cn(
        "@container/card-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-2 px-4 has-data-[slot=card-action]:grid-cols-1 has-data-[slot=card-action]:sm:grid-cols-[1fr_auto] sm:px-6 [.border-b]:pb-4 sm:[.border-b]:pb-6",
        className,
      )}
      {...props}
    />
  );
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot='card-title'
      className={cn("leading-none font-semibold", className)}
      {...props}
    />
  );
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot='card-description'
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  );
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot='card-action'
      className={cn(
        "col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        className,
      )}
      {...props}
    />
  );
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot='card-content'
      className={cn("px-4 sm:px-6", className)}
      {...props}
    />
  );
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot='card-footer'
      className={cn("flex items-center px-4 sm:px-6 [.border-t]:pt-4 sm:[.border-t]:pt-6", className)}
      {...props}
    />
  );
}

export {
  Card,
  cardVariants,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
};
