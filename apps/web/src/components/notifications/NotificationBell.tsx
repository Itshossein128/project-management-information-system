import { useState } from "react";
import { Bell } from "lucide-react";
import { isRTL } from "@/app/lib/i18n";
import { cn } from "@/app/lib/utils";
import { useAuth } from "~/contexts/auth-context";
import { useTranslation } from "react-i18next";
import { useUnreadCount } from "@/app/hooks/useNotifications";
import { NotificationPanel } from "./NotificationPanel";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function NotificationBell() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const enabled = Boolean(user);
  const { data: unread = 0 } = useUnreadCount(enabled);
  const [open, setOpen] = useState(false);

  if (!enabled) return null;

  const locale = i18n.resolvedLanguage ?? i18n.language ?? "fa";
  const numberFormatter = new Intl.NumberFormat(locale, { useGrouping: false });
  const formattedUnread = numberFormatter.format(unread);
  const badgeText =
    unread > 99 ? `${numberFormatter.format(99)}+` : formattedUnread;

  const bellLabel = unread > 0
    ? `${t("notifications.title")} (${formattedUnread})`
    : t("notifications.title");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              data-tour="notification-bell"
              aria-label={bellLabel}
              className={cn(
                "relative inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-border/80 bg-card/90 shadow-xs transition-colors hover:bg-muted outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] dark:bg-card/85 dark:hover:bg-muted sm:size-9 sm:rounded-md sm:border-border sm:bg-transparent sm:shadow-none dark:sm:bg-transparent",
                open && "bg-muted dark:bg-muted",
              )}
            >
              <Bell className="size-4" aria-hidden="true" />
              {unread > 0 ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-1.5 -end-1.5 inline-flex h-[18px] min-w-[18px] select-none items-center justify-center rounded-full bg-danger-500 px-1 text-[10px] font-bold leading-none tabular-nums text-white shadow-xs ring-2 ring-background"
                >
                  {badgeText}
                </span>
              ) : null}
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>{bellLabel}</TooltipContent>
      </Tooltip>
      <PopoverContent
        dir={isRTL() ? "rtl" : "ltr"}
        align="end"
        sideOffset={8}
        collisionPadding={12}
        className="w-[min(22rem,calc(100dvw-1.5rem))] overflow-hidden rounded-2xl p-0 sm:w-96"
      >
        <NotificationPanel onClose={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}
