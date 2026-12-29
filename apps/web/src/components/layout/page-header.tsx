import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import { cn } from "src/app/lib/utils";
import { CodeBadge } from "@/components/ui/code-badge";
import { Skeleton } from "src/components/ui/skeleton";

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** Optional technical eyebrow above the title (e.g. module or discipline label). */
  eyebrow?: string;
  /** Optional engineering code stamp (e.g. "PRJ-1404-07", "WBS-01"). */
  code?: string;
  /** Optional status badge rendered beside the title. */
  badge?: ReactNode;
  /** Optional architectural icon badge leading the heading. */
  icon?: ReactNode;
  /** Display Velora's subtle inline-start structural accent bar (`true` / `"brand"` / `"safety"` / `"success"` / `"info"`). */
  accent?: boolean | "brand" | "safety" | "success" | "info";
  actions?: ReactNode;
  className?: string;
}

const ACCENT_BAR_TONES = {
  brand:
    "before:bg-brand-700 dark:before:bg-brand-400 after:bg-safety-500",
  safety:
    "before:bg-safety-500 dark:before:bg-safety-400 after:bg-brand-700 dark:after:bg-brand-300",
  success:
    "before:bg-success-600 dark:before:bg-success-400 after:bg-success-400",
  info:
    "before:bg-info-600 dark:before:bg-info-400 after:bg-info-400",
} as const;

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  code,
  badge,
  icon,
  accent = false,
  actions,
  className,
}: PageHeaderProps) {
  const accentTone = accent === true ? "brand" : accent || null;
  return (
    <div
      data-slot="page-header"
      className={cn(
        "mb-5 flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-3",
        className,
      )}
    >
      <div
        className={cn(
          "flex min-w-0 items-start gap-3 [overflow-wrap:anywhere]",
          accentTone &&
            cn(
              "relative ps-3.5 before:absolute before:inset-y-0.5 before:start-0 before:w-[3px] before:rounded-full after:absolute after:top-0.5 after:start-0 after:h-3 after:w-[3px] after:rounded-t-full",
              ACCENT_BAR_TONES[accentTone],
            ),
        )}
      >
        {icon ? (
          <span aria-hidden="true" className="workspace-symbol [&_svg]:size-5">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0">
          {eyebrow ? (
            <p className="mb-0.5 text-xs font-semibold text-muted-foreground">
              {eyebrow}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-page-title font-bold">{title}</h1>
            {code ? <CodeBadge code={code} variant="brand" size="xs" /> : null}
            {badge}
          </div>
          {subtitle ? (
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              {subtitle}
            </p>
          ) : null}
        </div>
      </div>
      {actions ? (
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          {actions}
        </div>
      ) : null}
    </div>
  );
}

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export function Breadcrumb({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav
      aria-label="Breadcrumb"
      data-slot="breadcrumb"
      className="mb-3 text-xs leading-5 text-muted-foreground"
    >
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((item, i) => {
          const isLast = i === items.length - 1;
          return (
            <li
              key={`${item.label}-${i}`}
              className="flex min-w-0 items-center gap-1 [overflow-wrap:anywhere]"
            >
              {i > 0 ? (
                <ChevronRight
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-muted-foreground/55 rtl:rotate-180"
                />
              ) : null}
              {item.href && !isLast ? (
                <Link
                  to={item.href}
                  className="rounded-md px-1.5 py-0.5 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  className="px-1 font-medium text-foreground"
                  aria-current={isLast ? "page" : undefined}
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function LoadingSkeleton({
  rows = 5,
  className,
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <div aria-busy="true" className={cn("space-y-2.5", className)}>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-full rounded-lg" />
      ))}
    </div>
  );
}
