import { X } from "lucide-react";
import { cn } from "src/app/lib/utils";
import { Button } from "src/components/ui/sprint-button";
import { useDialogFocus } from "@/components/overlay/use-dialog-focus";
import { useTranslation } from "react-i18next";
import { Dialog as DialogPrimitive } from "radix-ui";

export interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

export function Drawer({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  className,
}: DrawerProps) {
  const { t } = useTranslation();
  const focus = useDialogFocus();

  return (
    <DialogPrimitive.Root open={isOpen} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[2px] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          {...focus}
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(
            "fixed inset-y-0 end-0 z-50 flex h-dvh w-full max-w-md flex-col overflow-hidden border-border/90 bg-card shadow-xl",
            "data-[state=closed]:animate-out data-[state=closed]:slide-out-to-end",
            "data-[state=open]:animate-in data-[state=open]:slide-in-from-end duration-200",
            "border-s outline-none",
            className,
          )}
        >
          <span aria-hidden="true" className="velora-structural-rule shrink-0" />
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border/80 bg-muted/25 px-5 py-4">
            <div className="min-w-0 space-y-0.5">
              <DialogPrimitive.Title className="text-base font-semibold leading-snug text-foreground [overflow-wrap:anywhere]" asChild>
                <h2 id="drawer-title">{title}</h2>
              </DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="text-xs leading-relaxed text-muted-foreground">
                  {description}
                </DialogPrimitive.Description>
              ) : null}
            </div>
            <DialogPrimitive.Close asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="size-10 shrink-0 sm:size-8"
                aria-label={t("common.close")}
              >
                <X className="size-4" aria-hidden />
              </Button>
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
          {footer ? (
            <div className="shrink-0 border-t border-border/80 bg-muted/20 px-5 py-3.5">{footer}</div>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
