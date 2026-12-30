import type { ReactNode } from "react";
import { Lock, Compass } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/app/lib/utils";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  /** Visual framing: `default` (subtle architectural sheet), `blueprint` (drafting grid + corner ticks), `compact` (tight inline panel). */
  variant?: "default" | "blueprint" | "compact";
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  variant = "default",
  className,
}: EmptyStateProps) {
  const showTicks = variant === "blueprint" || variant === "default";

  return (
    <div
      data-slot="empty-state"
      data-variant={variant}
      className={cn(
        "relative flex min-w-0 flex-col items-center justify-center gap-1.5 overflow-hidden rounded-xl border text-center [overflow-wrap:anywhere]",
        variant === "compact"
          ? "border-dashed border-border/90 bg-card/60 px-4 py-6"
          : variant === "blueprint"
            ? "border-brand-200/90 bg-card px-6 py-11 shadow-[var(--shadow-card)] dark:border-brand-800/75 sm:py-14"
            : "border-dashed border-border/90 bg-card/70 px-5 py-10 sm:py-12",
        className,
      )}
      role="status"
    >
      {variant !== "compact" ? (
        <span
          aria-hidden="true"
          className={cn(
            "velora-drafting-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_70%_70%_at_50%_50%,black_30%,transparent_100%)]",
            variant === "blueprint" ? "opacity-75" : "opacity-40",
          )}
        />
      ) : null}

      {showTicks ? (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 start-2.5 size-2.5 border-t border-s border-brand-400/50 dark:border-brand-500/40"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2.5 end-2.5 size-2.5 border-t border-e border-brand-400/50 dark:border-brand-500/40"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-2.5 start-2.5 size-2.5 border-b border-s border-brand-400/50 dark:border-brand-500/40"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-2.5 end-2.5 size-2.5 border-b border-e border-brand-400/50 dark:border-brand-500/40"
          />
        </>
      ) : null}

      {icon ? (
        <div
          aria-hidden="true"
          className="relative mb-2.5 grid size-11 place-items-center rounded-xl border border-border/80 bg-card text-brand-700 shadow-2xs dark:text-brand-300 [&_svg]:size-5 [&_svg]:stroke-[1.6]"
        >
          {icon}
          <span className="absolute inset-x-2.5 bottom-0 h-[2px] rounded-full bg-safety-500/80" />
        </div>
      ) : null}
      <p className="relative text-sm font-semibold text-foreground">{title}</p>
      {description ? (
        <p className="relative max-w-md text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      ) : null}
      {action ? <div className="relative mt-3.5">{action}</div> : null}
    </div>
  );
}

/** Consistent "you don't have permission" state. */
export function AccessDenied({
  description,
  title,
  className,
}: {
  description?: string;
  title?: string;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={<Lock />}
      title={title ?? t("common.accessDenied", "دسترسی ندارید")}
      description={
        description ??
        t(
          "common.accessDeniedDescription",
          "برای مشاهده این بخش به مجوز مربوطه نیاز است.",
        )
      }
      className={className}
    />
  );
}

/** Consistent "not found" state (e.g. missing project/record). */
export function NotFoundState({
  title,
  description,
  className,
}: {
  title?: string;
  description?: string;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={<Compass />}
      variant="blueprint"
      title={title ?? t("common.notFound", "یافت نشد")}
      description={description}
      className={className}
    />
  );
}
