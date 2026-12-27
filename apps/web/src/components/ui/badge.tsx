import type { HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { useTranslation } from "react-i18next";
import { cn } from "src/app/lib/utils";

const badgeVariants = cva(
  "inline-flex max-w-full items-center gap-1.5 rounded-sm px-2 py-0.5 text-xs font-medium leading-5 [overflow-wrap:anywhere]",
  {
    variants: {
      variant: {
        success: "bg-success-100 text-success-800 dark:bg-success-900/40 dark:text-success-300",
        warning: "bg-warning-100 text-warning-800 dark:bg-warning-900/40 dark:text-warning-300",
        danger: "bg-danger-100 text-danger-800 dark:bg-danger-900/40 dark:text-danger-300",
        info: "bg-info-100 text-info-800 dark:bg-info-900/40 dark:text-info-300",
        neutral: "bg-muted text-muted-foreground",
      },
    },
    defaultVariants: { variant: "neutral" },
  },
);

const dotVariants = cva("size-1.5 shrink-0 rounded-full", {
  variants: {
    variant: {
      success: "bg-success-500",
      warning: "bg-warning-500",
      danger: "bg-danger-500",
      info: "bg-info-500",
      neutral: "bg-muted-foreground/60",
    },
  },
  defaultVariants: { variant: "neutral" },
});

export interface BadgeProps
  extends VariantProps<typeof badgeVariants>,
    HTMLAttributes<HTMLSpanElement> {
  label: string;
  className?: string;
}

export function Badge({ variant, label, className, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props}>
      <span aria-hidden className={dotVariants({ variant })} />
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
