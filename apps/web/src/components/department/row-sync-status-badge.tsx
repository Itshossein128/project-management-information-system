import { useTranslation } from "react-i18next";
import {
  Cloud,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
} from "lucide-react";

export type RowSyncStatus = "pending" | "sending" | "synced" | "failed" | "conflict";

export interface RowSyncStatusBadgeProps {
  status?: RowSyncStatus | string;
  className?: string;
}

export function RowSyncStatusBadge({
  status = "synced",
  className = "",
}: RowSyncStatusBadgeProps) {
  const { t } = useTranslation();

  const normalizedStatus: RowSyncStatus =
    status === "pending" ||
    status === "sending" ||
    status === "synced" ||
    status === "failed" ||
    status === "conflict"
      ? status
      : "synced";

  const config = {
    pending: {
      label: t("offline.statusPending", "در انتظار همگام‌سازی"),
      icon: (
        <Cloud
          data-testid="icon-cloud-pending"
          className="h-3.5 w-3.5 text-warning-500 fill-warning-100 dark:fill-warning-950"
          aria-hidden="true"
        />
      ),
      badgeClass:
        "bg-warning-500/10 text-warning-700 dark:text-warning-400 border-warning-500/30",
    },
    sending: {
      label: t("offline.statusSending", "در حال ارسال…"),
      icon: (
        <RefreshCw
          data-testid="icon-refresh-sending"
          className="h-3.5 w-3.5 animate-spin text-info-500"
          aria-hidden="true"
        />
      ),
      badgeClass:
        "bg-info-500/10 text-info-700 dark:text-info-400 border-info-500/30",
    },
    synced: {
      label: t("offline.statusSynced", "همگام‌سازی‌شده"),
      icon: (
        <CheckCircle2
          data-testid="icon-check-synced"
          className="h-3.5 w-3.5 text-success-600 dark:text-success-400"
          aria-hidden="true"
        />
      ),
      badgeClass:
        "bg-success-500/10 text-success-700 dark:text-success-400 border-success-500/30",
    },
    failed: {
      label: t("offline.statusFailed", "خطا در همگام‌سازی"),
      icon: (
        <AlertCircle
          data-testid="icon-alert-failed"
          className="h-3.5 w-3.5 text-danger-600 dark:text-danger-400"
          aria-hidden="true"
        />
      ),
      badgeClass:
        "bg-danger-500/10 text-danger-700 dark:text-danger-400 border-danger-500/30",
    },
    conflict: {
      label: t("offline.statusConflict", "تعارض همگام‌سازی"),
      icon: (
        <AlertTriangle
          data-testid="icon-triangle-conflict"
          className="h-3.5 w-3.5 text-safety-600 dark:text-safety-400"
          aria-hidden="true"
        />
      ),
      badgeClass:
        "bg-safety-500/10 text-safety-700 dark:text-safety-400 border-safety-500/30",
    },
  }[normalizedStatus];

  if (normalizedStatus === "synced") {
    return (
      <span
        data-testid="row-sync-status"
        data-status={normalizedStatus}
        role="status"
        tabIndex={0}
        aria-label={config.label}
        title={config.label}
        className={`inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-success-500/12 text-success-600 dark:text-success-400 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 ${className}`}
      >
        {config.icon}
        <span className="sr-only">{config.label}</span>
      </span>
    );
  }

  return (
    <span
      data-testid="row-sync-status"
      data-status={normalizedStatus}
      role="status"
      tabIndex={0}
      aria-label={config.label}
      title={config.label}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 ${config.badgeClass} ${className}`}
    >
      {config.icon}
      <span className="select-none">{config.label}</span>
    </span>
  );
}
