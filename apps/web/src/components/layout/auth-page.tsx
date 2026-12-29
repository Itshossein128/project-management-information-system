import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AppPreferencesBar } from "@/components/AppPreferencesBar";
import { BrandMark } from "@/components/BrandMark";
import { ConstructionSite } from "@/components/construction-site";
import { Card } from "@/components/form";

export function AuthPage({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <main className="auth-shell app-canvas">
      <header className="flex w-full max-w-6xl items-center justify-between gap-2 border-b border-border/80 py-4 sm:py-5">
        <BrandMark size="md" subtitle={t("nav.workspaceSubtitle")} />
        <AppPreferencesBar />
      </header>
      <div className="my-auto grid w-full max-w-5xl items-center justify-items-center gap-8 py-8 lg:grid-cols-[27.5rem_1fr] lg:gap-12">
        <Card className="auth-card gap-6 py-6 sm:py-8 [&_form]:space-y-5 [&_input]:min-h-12 sm:[&_input]:min-h-11 [&_button[type=submit]]:min-h-12 sm:[&_button[type=submit]]:min-h-11">
          <div
            aria-hidden="true"
            className="velora-structural-rule absolute inset-x-0 top-0"
          />
          {children}
        </Card>
        <div className="relative hidden w-full overflow-hidden rounded-2xl border border-border/75 bg-card/65 p-8 shadow-xs lg:block">
          <div
            aria-hidden="true"
            className="velora-drafting-grid pointer-events-none absolute inset-0 opacity-75 [mask-image:radial-gradient(ellipse_80%_75%_at_50%_50%,black_40%,transparent_100%)]"
          />
          <div className="relative">
            <ConstructionSite />
          </div>
        </div>
      </div>
    </main>
  );
}
