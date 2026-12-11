import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AppPreferencesBar } from "@/components/AppPreferencesBar";
import { Card } from "@/components/form";

export function AuthPage({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <main className="relative isolate flex min-h-svh flex-col items-center bg-surface px-4 pb-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-40 [background-image:radial-gradient(var(--color-border)_1px,transparent_1px)] [background-size:20px_20px] [mask-image:linear-gradient(to_bottom,black,transparent)]"
      />
      <header className="flex w-full max-w-6xl items-center justify-between gap-2 py-4 sm:py-6">
        <div dir="ltr" className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand-600 via-brand-700 to-safety-600 text-white shadow-sm">V</span>
          {t("common.brandName")}
        </div>
        <AppPreferencesBar />
      </header>
      <Card className="my-auto w-full max-w-md gap-6 rounded-2xl py-6 shadow-lg sm:py-8 [&_form]:space-y-6 [&_input]:h-11 [&_button[type=submit]]:min-h-11 [&_[role=alert]]:rounded-lg [&_[role=alert]]:bg-destructive/10 [&_[role=alert]]:p-3 [&_[role=alert]]:[overflow-wrap:anywhere]">
        {children}
      </Card>
    </main>
  );
}
