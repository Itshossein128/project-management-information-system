import { AppPreferencesBar } from "@/components/AppPreferencesBar";
import { BrandMark } from "@/components/BrandMark";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { Button } from "@/components/form";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { isRTL } from "@/app/lib/i18n";
import { formatRoleLabels } from "@/app/lib/role-labels";
import { cn } from "@/app/lib/utils";
import { useShellStore } from "@/app/store/shellStore";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  ChevronDown,
  Languages,
  LogOut,
  Menu,
  SunMoon,
  UserRound,
} from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router";
import { useAuth } from "~/contexts/auth-context";

import { getUserAvatarInitials } from "./user-avatar-initials";

export interface AppShellHeaderProps {
  className?: string;
}

const wideHeaderQuery = "(min-width: 640px)";
function subscribeWideHeader(callback: () => void) {
  const query = window.matchMedia(wideHeaderQuery);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
const wideHeaderSnapshot = () => window.matchMedia(wideHeaderQuery).matches;
const serverWideHeaderSnapshot = () => false;

/**
 * Global utilities; workspace and contextual project links live in the sidebar.
 */
export function AppShellHeader({ className }: AppShellHeaderProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const rtl = isRTL();
  const openMobileNav = useShellStore((s) => s.openMobileNav);
  const mobileNavOpen = useShellStore((s) => s.mobileNavOpen);
  const isWideHeader = useSyncExternalStore(
    subscribeWideHeader,
    wideHeaderSnapshot,
    serverWideHeaderSnapshot,
  );
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const displayName =
    user?.full_name ||
    `${user?.first_name ?? ""} ${user?.last_name ?? ""}`.trim() ||
    user?.phone_number ||
    "User";
  const roleSummary = user?.roles?.length ? formatRoleLabels(user.roles, t) : null;
  const avatarInitials = getUserAvatarInitials(displayName);
  const showSecondaryPhone =
    Boolean(user?.phone_number) && user?.phone_number !== displayName;

  useEffect(() => {
    setUserMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (isWideHeader) setUserMenuOpen(false);
  }, [isWideHeader]);

  function handleLogout() {
    setUserMenuOpen(false);
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <header
      className={cn(
        "app-chrome shrink-0 border-b px-3 py-2 sm:px-5 sm:py-3 lg:py-4",
        className,
      )}
    >
      <div className="mx-auto flex min-w-0 items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                id="button-openMobileNav"
                type="button"
                variant="outline"
                size="icon"
                className="size-11 shrink-0 rounded-lg border-border/80 bg-card/90 shadow-xs hover:bg-muted dark:bg-card/85 dark:hover:bg-muted lg:hidden"
                aria-label={t("nav.openMenu")}
                aria-haspopup="dialog"
                aria-expanded={mobileNavOpen}
                aria-controls={mobileNavOpen ? "container-mobileNavigation" : undefined}
                onClick={openMobileNav}
              >
                <Menu id="icon-menu" className="size-[18px]" aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("nav.openMenu")}</TooltipContent>
          </Tooltip>

          <Link
            to="/projects"
            aria-label={t("nav.sidebarProjects")}
            className="flex min-w-0 items-center gap-2.5 rounded-lg py-0.5 transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BrandMark size="sm" showWordmark={false} className="lg:hidden" />
            <span
              className="min-w-0 truncate text-base font-bold tracking-tight text-foreground sm:text-xl sm:font-semibold lg:text-sm"
              id="text-appHeaderTitle"
            >
              <span className="lg:hidden">{t("home.headerTitle")}</span>
              <span className="hidden lg:inline">{t("nav.section.workspace")}</span>
            </span>
          </Link>
        </div>

        {isWideHeader ? (
          <div className="flex min-w-0 shrink-0 items-center justify-end gap-2.5 sm:gap-3">
            <NotificationBell />
            <AppPreferencesBar />
            <span
              aria-hidden="true"
              className="hidden h-5 w-px bg-border/80 md:inline-block"
            />
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar size="sm" tone="brand" aria-hidden="true">
                <AvatarFallback>
                  {avatarInitials ?? <UserRound className="size-3.5" />}
                </AvatarFallback>
              </Avatar>
              <span
                className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-foreground"
                id="text-appHeaderUser"
                title={displayName}
              >
                <span className="max-w-[9rem] truncate md:max-w-[12rem]">
                  {displayName}
                </span>
                {roleSummary ? (
                  <span className="hidden max-w-[9rem] truncate rounded-md border border-border/80 bg-muted/65 px-2 py-0.5 text-[11px] font-medium text-muted-foreground lg:inline-block">
                    {roleSummary}
                  </span>
                ) : null}
              </span>
            </div>
            <Button
              id="button-appHeaderSignOut"
              variant="outline"
              size="sm"
              className="shrink-0 gap-1.5"
              onClick={handleLogout}
            >
              <LogOut className="size-3.5 rtl:rotate-180" aria-hidden="true" />
              {t("common.signOut")}
            </Button>
          </div>
        ) : (
          <div className="flex shrink-0 items-center gap-2">
            <NotificationBell />
            <Popover open={userMenuOpen} onOpenChange={setUserMenuOpen}>
              <PopoverTrigger asChild>
                <button
                  id="button-appHeaderUserMenu"
                  type="button"
                  aria-label={`${displayName} — ${t("nav.userMenu")}`}
                  className={cn(
                    "inline-flex h-11 min-w-11 items-center gap-1.5 rounded-lg border border-border/80 bg-card/90 ps-1.5 pe-2 text-foreground shadow-xs transition-colors hover:bg-muted outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] dark:bg-card/85 dark:hover:bg-muted",
                    userMenuOpen && "border-brand-500/40 bg-muted dark:bg-muted",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className="flex size-7 items-center justify-center rounded-md bg-brand-100/80 text-xs font-bold text-brand-800 ring-1 ring-inset ring-brand-500/20 dark:bg-brand-900/60 dark:text-brand-100 dark:ring-brand-400/25"
                  >
                    {avatarInitials ?? <UserRound className="size-4" />}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={cn(
                      "size-3.5 text-muted-foreground transition-transform duration-200",
                      userMenuOpen && "rotate-180",
                    )}
                  />
                </button>
              </PopoverTrigger>
              <PopoverContent
                id="container-appHeaderUserMenu"
                dir={rtl ? "rtl" : "ltr"}
                align="end"
                sideOffset={8}
                collisionPadding={12}
                onOpenAutoFocus={(event) => event.preventDefault()}
                className="w-72 max-w-[calc(100dvw-1.5rem)] overflow-hidden rounded-xl border-border/80 p-0 shadow-lg"
              >
                <div className="border-b border-border/70 bg-muted/35 px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-sm font-bold text-white shadow-xs ring-1 ring-inset ring-white/15 dark:bg-brand-600"
                    >
                      {avatarInitials ?? <UserRound className="size-5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        id="text-appHeaderUser"
                        className="truncate text-sm font-semibold text-foreground"
                        title={displayName}
                      >
                        {displayName}
                      </p>
                      {showSecondaryPhone ? (
                        <p
                          className="mt-0.5 truncate text-xs text-muted-foreground"
                          dir="ltr"
                        >
                          {user?.phone_number}
                        </p>
                      ) : null}
                      {roleSummary ? (
                        <span className="mt-1.5 inline-flex max-w-full items-center rounded-md bg-brand-500/10 px-2 py-0.5 text-[11px] font-medium text-brand-700 dark:bg-brand-400/15 dark:text-brand-200">
                          <span className="truncate">{roleSummary}</span>
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div
                  id="container-appPreferences"
                  className="space-y-2.5 border-b border-border/70 px-4 py-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground">
                      <Languages className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{t("language.select")}</span>
                    </span>
                    <LanguageSwitcher />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground">
                      <SunMoon className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{t("theme.label")}</span>
                    </span>
                    <ThemeToggle />
                  </div>
                </div>

                <div className="p-2">
                  <Button
                    id="button-appHeaderSignOut"
                    type="button"
                    variant="ghost"
                    className="min-h-11 w-full justify-start gap-2.5 rounded-xl px-3 text-sm font-medium text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={handleLogout}
                  >
                    <LogOut
                      className="size-4 shrink-0 rtl:rotate-180"
                      aria-hidden="true"
                    />
                    <span>{t("common.signOut")}</span>
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
          </div>
        )}
      </div>
    </header>
  );
}
