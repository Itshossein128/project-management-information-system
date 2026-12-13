import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AppPreferencesBar } from "@/components/AppPreferencesBar";
import { BrandMark } from "@/components/BrandMark";
import { Card } from "@/components/form";

export function AuthPage({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <main className="auth-shell app-aurora">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-35 dark:opacity-25 [background-image:radial-gradient(var(--color-neutral-400)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:radial-gradient(ellipse_75%_65%_at_50%_35%,black_30%,transparent_100%)]"
      />
      <header className="flex w-full max-w-6xl items-center justify-between gap-2 py-4 sm:py-6">
        <BrandMark
          size="md"
          subtitle={t("nav.workspaceSubtitle")}
        />
        <AppPreferencesBar />
      </header>
      <Card className="auth-card gap-6 py-6 sm:py-8 [&_form]:space-y-5 [&_input]:min-h-12 sm:[&_input]:min-h-11 [&_button[type=submit]]:min-h-12 sm:[&_button[type=submit]]:min-h-11">
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand-700 via-brand-500 to-safety-500"
        />
        {children}
      </Card>
    </main>
  );
}
