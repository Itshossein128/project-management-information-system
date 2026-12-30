import { useTranslation } from "react-i18next";
import { cn } from "@/app/lib/utils";
import { ConstructionSite } from "@/components/construction-site";

export function ConstructionLoading({ label, fullScreen = false }: {
  label?: string;
  fullScreen?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div role="status" className={cn(
      "flex flex-col items-center justify-center gap-4 px-4 py-6 text-center",
      fullScreen ? "min-h-svh bg-background" : "min-h-[45svh]",
    )}>
      <div className={cn("w-full", fullScreen ? "max-w-[min(22rem,65svh)]" : "max-w-56")}>
        <ConstructionSite moving />
      </div>
      <span className="text-sm font-medium text-muted-foreground">{label ?? t("common.loading")}</span>
    </div>
  );
}

/** Three stacked slabs, legible at button and table sizes. */
export function LoadingMark({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <svg {...props} className={cn("loading-bays size-4 shrink-0", className)} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path d="M1 12 10 16 19 12v2.5l-9 4-9-4Z" />
      <path d="M1 7.5 10 11.5 19 7.5V10l-9 4-9-4Z" />
      <path d="M1 5 10 1l9 4-9 4Z" />
    </svg>
  );
}
