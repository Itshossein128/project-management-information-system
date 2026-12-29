import { useTranslation } from "react-i18next";
import { cn } from "src/app/lib/utils";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadingSkeleton } from "src/components/layout/page-header";

export interface Column<T> {
  key: string;
  label: string;
  render?: (row: T) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  loading?: boolean;
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
  rowKey: (row: T) => string;
}

export function DataTable<T>({
  columns,
  data,
  loading,
  emptyMessage,
  onRowClick,
  rowKey,
}: DataTableProps<T>) {
  const { t } = useTranslation();
  const resolvedEmptyMessage = emptyMessage ?? t("common.empty", "داده‌ای یافت نشد");

  if (loading) {
    return <LoadingSkeleton rows={6} />;
  }

  if (data.length === 0) {
    return <EmptyState title={resolvedEmptyMessage} className="velora-surface border-solid bg-card" />;
  }

  const cellContent = (col: Column<T>, row: T) =>
    col.render
      ? col.render(row)
      : String((row as Record<string, unknown>)[col.key] ?? "");

  return (
    <>
      {/* Mobile (< sm): stacked cards — avoids the table's horizontal scroll */}
      <div className="flex flex-col gap-3 sm:hidden">
        {data.map((row) => {
          const labelled = columns.filter((c) => c.label);
          const unlabelled = columns.filter((c) => !c.label);
          return (
            <div
              key={rowKey(row)}
              role={onRowClick ? "button" : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              onClick={() => onRowClick?.(row)}
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && onRowClick && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  onRowClick(row);
                }
              }}
              className={cn(
                "velora-surface p-4 text-sm",
                onRowClick &&
                  "card-interactive cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              )}
            >
              <dl className="flex flex-col gap-2.5">
                {labelled.map((col) => (
                  <div
                    key={col.key}
                    className="flex items-start justify-between gap-3"
                  >
                    <dt className="max-w-[45%] text-xs font-medium text-muted-foreground [overflow-wrap:anywhere]">
                      {col.label}
                    </dt>
                    <dd className="min-w-0 text-end font-medium [overflow-wrap:anywhere]">
                      {cellContent(col, row)}
                    </dd>
                  </div>
                ))}
              </dl>
              {unlabelled.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-3">
                  {unlabelled.map((col) => (
                    <div key={col.key}>{cellContent(col, row)}</div>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Desktop (>= sm): table */}
      <div className="velora-surface hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[640px] text-sm tabular-nums">
          <thead>
            <tr className="border-b bg-muted/60">
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className="px-4 py-3 text-start text-xs font-semibold text-muted-foreground"
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr
                key={rowKey(row)}
                tabIndex={onRowClick ? 0 : undefined}
                onKeyDown={(event) => {
                  if (onRowClick && event.target === event.currentTarget && ["Enter", " "].includes(event.key)) {
                    event.preventDefault();
                    onRowClick(row);
                  }
                }}
                className={cn(
                  "border-b border-border/60 transition-colors duration-150 last:border-0 hover:bg-muted/40 dark:hover:bg-muted/25",
                  onRowClick &&
                    "cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                )}
                onClick={() => onRowClick?.(row)}
              >
                {columns.map((col) => (
                  <td key={col.key} className="px-4 py-3">
                    {cellContent(col, row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
