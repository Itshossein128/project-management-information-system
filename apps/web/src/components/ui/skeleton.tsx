import { cn } from "src/app/lib/utils";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("velora-skeleton rounded-md", className)}
      {...props}
    />
  );
}

/** Multi-line prose skeleton with staggered line lengths. */
function SkeletonText({
  lines = 3,
  className,
}: {
  lines?: number;
  className?: string;
}) {
  return (
    <div aria-busy="true" className={cn("space-y-2", className)}>
      {Array.from({ length: lines }).map((_, idx) => (
        <Skeleton
          key={idx}
          className={cn(
            "h-3.5",
            idx === lines - 1 && lines > 1 ? "w-3/5" : "w-full",
          )}
        />
      ))}
    </div>
  );
}

/** KPI strip skeleton mirroring ExecutiveKpiPanel / Portfolio Summary cards. */
function SkeletonKpiGrid({
  count = 4,
  className,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div
      aria-busy="true"
      className={cn(
        "grid grid-cols-2 gap-3 lg:grid-cols-4",
        className,
      )}
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="velora-kpi-card flex flex-col gap-3 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="size-8 rounded-lg" />
          </div>
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-4 w-24 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** Architectural card panel skeleton. */
function SkeletonCard({ className }: { className?: string }) {
  return (
    <div
      aria-busy="true"
      className={cn("velora-surface space-y-4 p-5", className)}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3 w-52" />
        </div>
        <Skeleton className="h-8 w-20 rounded-md" />
      </div>
      <SkeletonText lines={3} />
    </div>
  );
}

/** Structured table skeleton with header + data rows. */
function SkeletonTable({
  rows = 5,
  columns = 4,
  className,
}: {
  rows?: number;
  columns?: number;
  className?: string;
}) {
  return (
    <div
      aria-busy="true"
      className={cn("velora-surface overflow-hidden", className)}
    >
      <div className="grid gap-3 border-b border-border/80 bg-muted/45 px-4 py-3" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
        {Array.from({ length: columns }).map((_, c) => (
          <Skeleton key={c} className="h-3 w-20" />
        ))}
      </div>
      <div className="divide-y divide-border/60">
        {Array.from({ length: rows }).map((_, r) => (
          <div
            key={r}
            className="grid items-center gap-3 px-4 py-3"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: columns }).map((_, c) => (
              <Skeleton
                key={c}
                className={cn("h-3.5", c === 0 ? "w-4/5" : "w-3/5")}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export {
  Skeleton,
  SkeletonText,
  SkeletonKpiGrid,
  SkeletonCard,
  SkeletonTable,
};
