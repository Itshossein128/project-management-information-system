import type { HTMLAttributes, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { useTranslation } from "react-i18next";
import { cn } from "src/app/lib/utils";

const badgeVariants = cva(
  "inline-flex max-w-full items-center gap-1.5 rounded-full font-medium ring-1 ring-inset transition-colors [overflow-wrap:anywhere] [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        brand:
          "bg-brand-100/90 text-brand-800 ring-brand-600/20 dark:bg-brand-900/55 dark:text-brand-200 dark:ring-brand-400/25",
        safety:
          "bg-safety-100/90 text-safety-800 ring-safety-600/25 dark:bg-safety-950/60 dark:text-safety-300 dark:ring-safety-500/35",
        success:
          "bg-success-100/90 text-success-800 ring-success-600/20 dark:bg-success-900/45 dark:text-success-300 dark:ring-success-500/30",
        warning:
          "bg-warning-100/90 text-warning-800 ring-warning-600/25 dark:bg-warning-900/45 dark:text-warning-300 dark:ring-warning-500/30",
        danger:
          "bg-danger-100/90 text-danger-800 ring-danger-600/20 dark:bg-danger-900/45 dark:text-danger-300 dark:ring-danger-500/30",
        info:
          "bg-info-100/90 text-info-800 ring-info-600/20 dark:bg-info-900/45 dark:text-info-300 dark:ring-info-500/30",
        neutral: "bg-muted text-muted-foreground ring-border/90",
        outline: "bg-card text-foreground ring-border",
      },
      size: {
        sm: "px-2 py-0.5 text-[11px] leading-4 [&_svg]:size-3",
        md: "px-2.5 py-0.5 text-xs leading-5 [&_svg]:size-3.5",
      },
    },
    defaultVariants: { variant: "neutral", size: "md" },
  },
);

const dotVariants = cva("size-1.5 shrink-0 rounded-full", {
  variants: {
    variant: {
      brand: "bg-brand-600 dark:bg-brand-400",
      safety: "bg-safety-500",
      success: "bg-success-500",
      warning: "bg-warning-500",
      danger: "bg-danger-500",
      info: "bg-info-500",
      neutral: "bg-muted-foreground/60",
      outline: "bg-foreground/60",
    },
  },
  defaultVariants: { variant: "neutral" },
});

export interface BadgeProps
  extends VariantProps<typeof badgeVariants>,
    HTMLAttributes<HTMLSpanElement> {
  label: string;
  /** Render the leading semantic status dot (defaults to true unless `icon` is given). */
  dot?: boolean;
  /** Optional leading icon (replaces the status dot). */
  icon?: ReactNode;
  className?: string;
}

export function Badge({
  variant,
  size,
  label,
  dot = true,
  icon,
  className,
  ...props
}: BadgeProps) {
  return (
    <span
      data-slot="badge"
      data-variant={variant ?? "neutral"}
      className={cn(badgeVariants({ variant, size }), className)}
      {...props}
    >
      {icon ? (
        <span aria-hidden="true" className="inline-flex shrink-0 items-center">
          {icon}
        </span>
      ) : dot ? (
        <span aria-hidden="true" className={dotVariants({ variant })} />
      ) : null}
      {label}
    </span>
  );
}

export const projectStatusBadge: Record<string, BadgeProps["variant"]> = {
  draft: "neutral",
  pending_approval: "warning",
  archived: "neutral",
  active: "success",
  suspended: "warning",
  completed: "info",
  handed_over: "neutral",
};

/** i18n keys for project status codes — use with `t(projectStatusI18nKey[status])`. */
export const projectStatusI18nKey: Record<string, string> = {
  draft: "status.draft",
  pending_approval: "status.pendingApproval",
  active: "status.active",
  suspended: "status.suspended",
  completed: "status.completed",
  archived: "status.archived",
  handed_over: "status.handed_over",
};

/** @deprecated Prefer `projectStatusI18nKey` + `t()` for bilingual UI. */
export const projectStatusLabels: Record<string, string> = {
  draft: "پیش‌نویس",
  pending_approval: "در انتظار تصویب",
  active: "فعال",
  suspended: "معلق",
  completed: "تکمیل‌شده",
  archived: "بایگانی",
  handed_over: "تحویل‌شده",
};

/** Localized project status label hook helper. */
export function useProjectStatusLabel(status: string): string {
  const { t } = useTranslation();
  const key = projectStatusI18nKey[status];
  return key ? t(key) : status;
}
