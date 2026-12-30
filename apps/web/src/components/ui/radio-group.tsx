import * as React from "react";
import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import { cn } from "@/app/lib/utils";

function RadioGroup({
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="radio-group"
      className={cn("grid gap-2.5", className)}
      {...props}
    />
  );
}

function RadioGroupItem({
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-group-item"
      className={cn(
        "aspect-square size-4.5 shrink-0 rounded-full border border-input bg-card text-primary shadow-2xs transition-[border-color,box-shadow] duration-150 outline-none hover:border-brand-400 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/35 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 data-[state=checked]:border-primary",
        className,
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator
        data-slot="radio-group-indicator"
        className="flex items-center justify-center"
      >
        <span className="size-2 rounded-full bg-primary" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  );
}

export interface RadioCardProps {
  value: string;
  title: string;
  description?: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}

/**
 * Architectural selectable radio card for project wizards, contract types,
 * procurement modes, and approval strategies.
 */
function RadioCard({
  value,
  title,
  description,
  icon,
  badge,
  disabled,
  className,
}: RadioCardProps) {
  const id = React.useId();

  return (
    <label
      htmlFor={id}
      className={cn(
        "group/rc relative flex cursor-pointer items-start gap-3 overflow-hidden rounded-xl border border-border/90 bg-card p-4 shadow-2xs transition-[border-color,background-color,box-shadow] duration-150",
        "hover:border-brand-300 hover:bg-brand-50/30 dark:hover:border-brand-700 dark:hover:bg-brand-950/30",
        "has-[[data-state=checked]]:border-brand-600 has-[[data-state=checked]]:bg-brand-50/45 has-[[data-state=checked]]:shadow-xs dark:has-[[data-state=checked]]:border-brand-400 dark:has-[[data-state=checked]]:bg-brand-950/45",
        "has-[[data-state=checked]]:before:opacity-100 before:pointer-events-none before:absolute before:inset-y-0 before:start-0 before:w-[3px] before:bg-safety-500 before:opacity-0 before:transition-opacity",
        "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background",
        disabled && "cursor-not-allowed opacity-55",
        className,
      )}
    >
      <RadioGroupItem
        id={id}
        value={value}
        disabled={disabled}
        className="mt-0.5"
      />
      {icon ? (
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-lg border border-border/80 bg-muted/60 text-brand-700 transition-colors group-has-[[data-state=checked]]/rc:border-brand-300 group-has-[[data-state=checked]]/rc:bg-brand-100/80 dark:text-brand-200 dark:group-has-[[data-state=checked]]/rc:border-brand-700 dark:group-has-[[data-state=checked]]/rc:bg-brand-900/60 [&_svg]:size-4"
        >
          {icon}
        </span>
      ) : null}
      <span className="min-w-0 flex-1 space-y-1">
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold leading-snug text-foreground">
            {title}
          </span>
          {badge}
        </span>
        {description ? (
          <span className="block text-xs leading-relaxed text-muted-foreground">
            {description}
          </span>
        ) : null}
      </span>
    </label>
  );
}

export { RadioGroup, RadioGroupItem, RadioCard };
