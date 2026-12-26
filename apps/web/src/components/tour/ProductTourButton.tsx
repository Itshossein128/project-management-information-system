import { Compass } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/app/lib/utils";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface ProductTourButtonProps {
  onClick: () => void;
  className?: string;
  variant?: "outline" | "ghost" | "default" | "secondary";
  size?: "default" | "sm" | "lg" | "icon";
}

export function ProductTourButton({
  onClick,
  className = "",
  variant = "outline",
  size = "sm",
}: ProductTourButtonProps) {
  const { t } = useTranslation();
  const tourTitle = t("tour.buttonTitle", { defaultValue: "شروع تور راهنمای تعاملی صفحه" });

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={variant}
          size={size}
          onClick={onClick}
          className={cn(
            "group relative gap-1.5 rounded-lg border-border/85 bg-card/95 px-2.5 text-xs font-semibold text-foreground shadow-2xs transition-[background-color,border-color,color,box-shadow,transform] duration-200 hover:border-safety-400/75 hover:bg-safety-50/75 hover:text-brand-900 hover:shadow-sm active:scale-[0.97] dark:bg-card/90 dark:hover:border-safety-500/55 dark:hover:bg-safety-950/40 dark:hover:text-foreground",
            className,
          )}
          data-testid="product-tour-button"
          aria-label={tourTitle}
        >
          <span
            aria-hidden="true"
            className="inline-flex size-5 items-center justify-center rounded-md bg-safety-500/12 text-safety-600 transition-colors duration-200 group-hover:bg-safety-500/20 group-hover:text-safety-700 dark:bg-safety-500/20 dark:text-safety-400 dark:group-hover:bg-safety-500/30 dark:group-hover:text-safety-300"
          >
            <Compass className="size-3.5 transition-transform duration-300 ease-out group-hover:rotate-45 motion-reduce:transition-none motion-reduce:group-hover:rotate-0" />
          </span>
          <span>{t("tour.buttonLabel", { defaultValue: "راهنما / Tour" })}</span>
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-safety-500 transition-transform duration-200 group-hover:scale-125"
          />
        </Button>
      </TooltipTrigger>
      <TooltipContent sideOffset={6} className="flex items-center gap-1.5">
        <Compass className="size-3.5 text-safety-400 dark:text-safety-600" aria-hidden="true" />
        <span>{tourTitle}</span>
      </TooltipContent>
    </Tooltip>
  );
}
