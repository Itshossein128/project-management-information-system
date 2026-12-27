import { LoadingMark } from "@/components/ui/loading";
import { useId } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Check, CheckCheck, X } from "lucide-react";
import { cn } from "@/app/lib/utils";
import { formatDisplayDateTime } from "@/app/lib/jalali-utils";
import type {
  AppNotification,
  NotificationType,
} from "@/app/lib/api/notifications";
import {
  useNotificationActions,
  useNotificationList,
} from "@/app/hooks/useNotifications";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const TYPE_ACCENT: Record<NotificationType, string> = {
  report_submitted: "bg-warning-500",
  report_approved: "bg-success-500",
  report_rejected: "bg-danger-500",
  generic: "bg-info-500",
};

export function NotificationPanel({
  onClose,
}: {
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const titleId = useId();
  // We pass `true` to useNotificationList since we only mount this when Popover is open
  const { data, isLoading } = useNotificationList(true);
  const { markRead, markAllRead } = useNotificationActions();

  const responsibleLabel = (n: AppNotification): string | null => {
    const u = n.responsible_user;
    if (!u) return null;
    if (typeof u === "string") return u;
    const name =
      u.full_name?.trim() ||
      [u.first_name, u.last_name].filter(Boolean).join(" ").trim();
    return name || u.phone_number || null;
  };

  const handleClick = (n: AppNotification) => {
    if (!n.is_read) markRead.mutate(n.id);
    if (n.link) {
      onClose();
      navigate(n.link);
    }
  };

  return (
    <>
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <span id={titleId} className="text-sm font-semibold">
          {t("notifications.title")}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => markAllRead.mutate()}
            disabled={markAllRead.isPending}
            aria-busy={markAllRead.isPending}
            className="inline-flex items-center gap-1 rounded-sm text-xs text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            {markAllRead.isPending ? (
              <LoadingMark className="size-3.5" />
            ) : (
              <CheckCheck className="size-3.5" aria-hidden />
            )}
            {t("notifications.markAllRead")}
          </button>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={onClose}
                aria-label={t("common.close")}
                className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-4" aria-hidden />
              </button>
            </TooltipTrigger>
            <TooltipContent>{t("common.close")}</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="max-h-96 overflow-y-auto">
        {isLoading ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">
            {t("common.loading")}
          </p>
        ) : !data || data.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            {t("notifications.empty")}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {data.map((n) => {
              const owner = responsibleLabel(n);
              return (
              <li key={n.id} className="flex items-stretch gap-0">
                <button
                  type="button"
                  onClick={() => handleClick(n)}
                  className={cn(
                    "flex min-w-0 flex-1 gap-3 px-4 py-3 text-right hover:bg-muted/50 focus-visible:outline-none focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                    !n.is_read && "bg-primary/5",
                  )}
                >
                  <span
                    className={cn(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      n.link?.includes("/procurement/req/")
                        ? "bg-danger-500"
                        : TYPE_ACCENT[n.notification_type],
                      n.is_read && "opacity-30",
                    )}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block truncate text-sm",
                        n.is_read ? "text-muted-foreground" : "font-medium",
                      )}
                    >
                      {n.title}
                    </span>
                    {n.message ? (
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                        {n.message}
                      </span>
                    ) : null}
                    {owner ? (
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                        {t("notifications.responsible", "مسئول")}: {owner}
                      </span>
                    ) : null}
                    {n.due_at ? (
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                        {t("notifications.dueAt", "سررسید")}:{" "}
                        {formatDisplayDateTime(n.due_at)}
                      </span>
                    ) : null}
                    {n.link ? (
                      <span className="mt-0.5 block truncate text-xs text-primary">
                        {t("notifications.openLink", "مشاهده")}
                      </span>
                    ) : null}
                    <span className="mt-1 block text-[11px] text-muted-foreground">
                      {formatDisplayDateTime(n.created_at)}
                    </span>
                  </span>
                </button>
                {!n.is_read ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        className="shrink-0 px-3 text-muted-foreground hover:bg-muted/50 hover:text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
                        aria-label={t("notifications.markAsRead")}
                        disabled={markRead.isPending && markRead.variables === n.id}
                        aria-busy={markRead.isPending && markRead.variables === n.id}
                        onClick={() => markRead.mutate(n.id)}
                      >
                        {markRead.isPending && markRead.variables === n.id ? (
                          <LoadingMark className="size-3.5" />
                        ) : (
                          <Check className="size-3.5" aria-hidden />
                        )}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>{t("notifications.markAsRead")}</TooltipContent>
                  </Tooltip>
                ) : null}
              </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
