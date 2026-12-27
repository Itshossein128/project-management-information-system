import { useShellStore } from "@/app/store/shellStore";
import { cn } from "@/app/lib/utils";
import { isRTL } from "@/app/lib/i18n";
import {
  DELIVERY_INCOMPLETE_PAGE_CLASS,
  getRouteDeliveryStatus,
} from "@/config/delivery-plan-pages";
import { AppShellHeader } from "@/components/navigation/app-shell-header";
import { Sidebar } from "@/components/navigation/sidebar";
import { ProjectNavigation } from "@/components/navigation/project-navigation";
import { OfflineIndicator } from "@/components/ui/OfflineIndicator";
import { useAutoSync } from "@/app/hooks/useAutoSync";
import { usePermission } from "@/app/contexts/project-context";
import { isDirectProjectRouteAllowed } from "@/config/project-navigation-permissions";
import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useTranslation } from "react-i18next";
import { Link, Outlet, useLocation } from "react-router";

const desktopQuery = "(min-width: 1024px)";
function subscribeDesktop(callback: () => void) {
  const query = window.matchMedia(desktopQuery);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
const desktopSnapshot = () => window.matchMedia(desktopQuery).matches;
const serverDesktopSnapshot = () => false;

const PROJECT_WITH_ID = /^\/projects\/([0-9a-f-]{36})(?:\/|$)/i;

function ProjectRouteGuard({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation();
  const { pathname } = useLocation();
  const projectId = pathname.match(PROJECT_WITH_ID)?.[1] ?? "";
  const { has, isReady } = usePermission(projectId);

  if (projectId && isReady && !isDirectProjectRouteAllowed(pathname, has)) {
    const isFa = (i18n.language || "fa").startsWith("fa");
    return (
      <div className="mx-auto max-w-xl p-6" data-testid="project-route-access-denied">
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive shadow-xs space-y-3"
        >
          <p className="font-semibold">
            {isFa
              ? "شما اجازه دسترسی به این بخش از پروژه را ندارید."
              : "You do not have permission to access this project section."}
          </p>
          <p className="text-xs text-muted-foreground">
            {isFa
              ? "دسترسی شما فقط برای بخش‌های مجاز نقش شما فعال است."
              : "Access is restricted to the sections permitted for your project role."}
          </p>
          <div>
            <Link
              to={`/projects/${projectId}/overview`}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
            >
              {isFa ? "بازگشت به نمای کلی پروژه" : "Back to project overview"}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export function AppShell() {
  const { t } = useTranslation();
  const location = useLocation();
  const mobileNavOpen = useShellStore((s) => s.mobileNavOpen);
  const closeMobileNav = useShellStore((s) => s.closeMobileNav);
  const rtl = isRTL();
  const desktop = useSyncExternalStore(subscribeDesktop, desktopSnapshot, serverDesktopSnapshot);
  const routeDelivery = getRouteDeliveryStatus(location.pathname);

  useAutoSync();

  // Finish closing the old page's drawer before the new page is interactive.
  useLayoutEffect(() => {
    closeMobileNav();
  }, [location.pathname, closeMobileNav]);

  useEffect(() => {
    if (desktop) closeMobileNav();
  }, [desktop, closeMobileNav]);

  return (
    <div id="container-appShell" className="min-h-dvh bg-background">
      {desktop ? <Sidebar
        className={cn(
          "fixed inset-y-0 z-30 w-[248px]",
          rtl ? "right-0" : "left-0",
        )}
      /> : (
        <Dialog open={mobileNavOpen} onOpenChange={(open) => { if (!open) closeMobileNav(); }}>
          <DialogContent
            id="container-mobileNavigation"
            showCloseButton={false}
            aria-describedby={undefined}
            className={cn("top-0 bottom-0 h-dvh w-72 max-w-[calc(100vw-2rem)] translate-x-0 translate-y-0 gap-0 rounded-none border-0 p-0 sm:max-w-72 motion-reduce:animate-none", rtl ? "right-0 left-auto" : "left-0")}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              document.getElementById("button-openMobileNav")?.focus();
            }}
          >
            <DialogTitle className="sr-only">{t("nav.main")}</DialogTitle>
            <Sidebar onClose={closeMobileNav} />
          </DialogContent>
        </Dialog>
      )}

      <div
        id="container-appShellContent"
        className={cn(
          "flex h-dvh min-h-dvh flex-col",
          "lg:ps-[248px]",
        )}
      >
        <OfflineIndicator />
        <AppShellHeader className="z-20 shrink-0" />

        <main
          id="container-appShellMain"
          className="relative isolate min-h-0 flex-1 scroll-pt-28 overflow-x-hidden overflow-y-auto overscroll-y-contain [scrollbar-gutter:stable]"
        >
          <ProjectNavigation />
          <div
            key={location.pathname}
            data-delivery-status={routeDelivery.status}
            data-delivery-phases={routeDelivery.phases.join(",") || undefined}
            className={cn(
              "page-enter",
              routeDelivery.incomplete && DELIVERY_INCOMPLETE_PAGE_CLASS,
            )}
          >
            <ProjectRouteGuard>
              <Outlet />
            </ProjectRouteGuard>
          </div>
        </main>
      </div>
    </div>
  );
}
