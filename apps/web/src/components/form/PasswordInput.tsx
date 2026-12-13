import { Eye, EyeOff } from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/app/lib/utils";

/**
 * Form middleware: password input with visibility toggle.
 * Forwards all input props; type is controlled internally.
 */
function PasswordInput({
  type: _type,
  className,
  ...props
}: React.ComponentProps<"input">) {
  const [visible, setVisible] = React.useState(false);
  const { t } = useTranslation();
  const inputId =
    typeof props.id === "string" && props.id.trim()
      ? props.id.trim()
      : "password";
  const toggleLabel = visible
    ? t("common.hidePassword")
    : t("common.showPassword");

  return (
    <div className="relative" dir="ltr">
      <Input
        dir="ltr"
        type={visible ? "text" : "password"}
        autoComplete="current-password"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        className={cn("pe-11", className)}
        {...props}
      />
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            id={`button-togglePasswordVisibility-${inputId}`}
            type="button"
            variant="ghost"
            size="icon"
            aria-label={toggleLabel}
            disabled={props.disabled}
            aria-pressed={visible}
            className="absolute end-1 top-1/2 -translate-y-1/2 size-9 text-muted-foreground hover:text-foreground"
            onClick={() => setVisible((v) => !v)}
            onPointerDown={(e) => e.preventDefault()}
          >
            {visible ? <EyeOff size={16} /> : <Eye size={16} />}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{toggleLabel}</TooltipContent>
      </Tooltip>
    </div>
  );
}

export { PasswordInput };
