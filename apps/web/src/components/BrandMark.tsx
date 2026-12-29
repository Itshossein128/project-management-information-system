import { isDevelop } from "@/app/lib/environment";
import { cn } from "@/app/lib/utils";
import { useTranslation } from "react-i18next";

export interface BrandMarkProps {
  /** Visual size preset for the architectural badge. */
  size?: "sm" | "md" | "lg";
  /** Show brand name beside the mark. */
  showWordmark?: boolean;
  /** Optional subtitle below the brand name (e.g. workspace subtitle). */
  subtitle?: string;
  /** Optional ID for the mark badge (preserves existing selectors). */
  markId?: string;
  /** Optional ID for the brand title text. */
  titleId?: string;
  className?: string;
}

const SIZE_CLASSES = {
  sm: "size-8 rounded-md text-xs",
  md: "size-9 rounded-[10px] text-sm",
  lg: "size-10 rounded-[10px] text-base",
} as const;

/**
 * Canonical Velora brand mark: steel-slate architectural badge with safety-orange
 * site-signal accent strip. Used across Auth pages, Sidebar, and Mobile Header.
 */
export function BrandMark({
  size = "md",
  showWordmark = true,
  subtitle,
  markId,
  titleId,
  className,
}: BrandMarkProps) {
  const { t } = useTranslation();

  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2.5", className)}>
      <span
        id={markId}
        aria-hidden="true"
        className={cn(
          "relative grid shrink-0 place-items-center overflow-hidden bg-brand-700 font-bold text-white shadow-sm ring-1 ring-inset ring-white/15 dark:bg-brand-600",
          SIZE_CLASSES[size],
        )}
      >
        {t("common.brandShort", { defaultValue: "V" })}
        <span className="absolute inset-x-0 bottom-0 h-[3px] bg-safety-500" />
      </span>
      {showWordmark ? (
        <span className="min-w-0 leading-tight">
          <span
            id={titleId}
            className="block truncate text-lg font-bold tracking-tight text-foreground"
          >
            {t("common.brandName", { defaultValue: "Velora" })}
            {isDevelop && <bdi className="ms-1.5 rounded-sm bg-warning-100 px-1 text-xs text-warning-900">DEV</bdi>}
          </span>
          {subtitle ? (
            <span className="block truncate text-xs font-normal text-muted-foreground">
              {subtitle}
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
