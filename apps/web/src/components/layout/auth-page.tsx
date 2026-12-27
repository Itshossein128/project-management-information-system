import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AppPreferencesBar } from "@/components/AppPreferencesBar";
import { BrandMark } from "@/components/BrandMark";
import { ConstructionSite } from "@/components/construction-site";
import { Card } from "@/components/form";

export function AuthPage({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <main className="auth-shell">
      <header className="flex w-full max-w-6xl items-center justify-between gap-2 border-b py-4 sm:py-6">
        <BrandMark size="md" subtitle={t("nav.workspaceSubtitle")} />
        <AppPreferencesBar />
      </header>
      <div className="my-auto grid w-full max-w-5xl items-center justify-items-center gap-8 py-8 lg:grid-cols-[27.5rem_1fr] lg:gap-16">
        <Card className="auth-card gap-6 py-6 sm:py-8 [&_form]:space-y-5 [&_input]:min-h-12 sm:[&_input]:min-h-11 [&_button[type=submit]]:min-h-12 sm:[&_button[type=submit]]:min-h-11">
          {children}
        </Card>
        <div className="hidden w-full lg:block">
          <ConstructionSite />
        </div>
      </div>
    </main>
  );
}
