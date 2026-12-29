import * as React from "react";
import { Separator as SeparatorPrimitive } from "radix-ui";
import { cn } from "@/app/lib/utils";

export interface SeparatorProps
  extends React.ComponentProps<typeof SeparatorPrimitive.Root> {
  /** Visual style of the rule. */
  variant?: "solid" | "dashed" | "structural";
  /** Optional inline text label (horizontal only). */
  label?: string;
  labelAlign?: "start" | "center";
}

function Separator({
  className,
  orientation = "horizontal",
  decorative = true,
  variant = "solid",
  label,
  labelAlign = "start",
  ...props
}: SeparatorProps) {
  if (variant === "structural" && orientation === "horizontal") {
    return (
      <div
        data-slot="separator"
        role={decorative ? "none" : "separator"}
        aria-orientation="horizontal"
        className={cn("velora-structural-rule rounded-full", className)}
      />
    );
  }

  if (label && orientation === "horizontal") {
    return (
      <div
        data-slot="separator"
        role={decorative ? "none" : "separator"}
        aria-orientation="horizontal"
        className={cn("flex items-center gap-3", className)}
      >
        {labelAlign === "center" ? (
          <span
            aria-hidden="true"
            className={cn(
              "h-px flex-1",
              variant === "dashed"
                ? "border-t border-dashed border-border"
                : "bg-border/90",
            )}
          />
        ) : null}
        <span className="shrink-0 text-xs font-semibold text-muted-foreground">
          {label}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "h-px flex-1",
            variant === "dashed"
              ? "border-t border-dashed border-border"
              : "bg-border/90",
          )}
        />
      </div>
    );
  }

  return (
    <SeparatorPrimitive.Root
      data-slot="separator"
      decorative={decorative}
      orientation={orientation}
      className={cn(
        "shrink-0",
        orientation === "horizontal" ? "h-px w-full" : "h-full w-px",
        variant === "dashed"
          ? orientation === "horizontal"
            ? "border-t border-dashed border-border bg-transparent"
            : "border-s border-dashed border-border bg-transparent"
          : "bg-border/90",
        className,
      )}
      {...props}
    />
  );
}

export { Separator };
