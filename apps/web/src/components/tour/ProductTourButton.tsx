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
            "gap-1.5 px-2.5 text-xs font-medium hover:border-safety-400/60 hover:bg-safety-50/55 hover:text-foreground dark:hover:border-safety-500/50 dark:hover:bg-safety-950/35",
            className,
          )}
          data-testid="product-tour-button"
          aria-label={tourTitle}
        >
          <Compass className="size-3.5 text-safety-600 dark:text-safety-400" aria-hidden="true" />
          <span>{t("tour.buttonLabel", { defaultValue: "راهنما" })}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent sideOffset={6}>{tourTitle}</TooltipContent>
    </Tooltip>
  );
}
