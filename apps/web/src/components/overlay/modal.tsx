import { Button } from "@/components/form";
import { cn } from "@/app/lib/utils";
import { X } from "lucide-react";
import type { ComponentProps } from "react";
import { useDialogFocus } from "@/components/overlay/use-dialog-focus";
import { useTranslation } from "react-i18next";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type DialogContentHandlers = Pick<
  ComponentProps<typeof DialogContent>,
  | "onOpenAutoFocus"
  | "onCloseAutoFocus"
  | "onEscapeKeyDown"
  | "onPointerDownOutside"
  | "onFocusOutside"
  | "onInteractOutside"
>;

export interface ModalProps extends DialogContentHandlers {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Base ID like `allAssignments` → modal-allAssignments, text-allAssignmentsTitle, ... */
  idBase: string;
  children: React.ReactNode;
  className?: string;
  /**
   * When false, Radix skips focus trap / body pointer-events lock.
   * Required for flows that open the native OS file picker (Chrome freezes otherwise).
   */
  modal?: boolean;
}

export function Modal({
  open,
  onOpenChange,
  title,
  idBase,
  children,
  className,
  modal = true,
  onOpenAutoFocus,
  onCloseAutoFocus,
  onEscapeKeyDown,
  onPointerDownOutside,
  onFocusOutside,
  onInteractOutside,
}: ModalProps) {
  const { t } = useTranslation();
  const focus = useDialogFocus();

  return (
    <Dialog open={open} onOpenChange={onOpenChange} modal={modal}>
      <DialogContent
        id={`modal-${idBase}Body`}
        showCloseButton={false}
        accentTone="brand"
        className={cn(
          "flex max-h-[92dvh] w-[calc(100vw-1.25rem)] max-w-3xl flex-col gap-0 rounded-xl p-0 sm:max-h-[90dvh] sm:w-[calc(100vw-2rem)] sm:max-w-3xl",
          className
        )}
        aria-describedby={undefined}
        onOpenAutoFocus={onOpenAutoFocus ?? focus.onOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus ?? focus.onCloseAutoFocus}
        onEscapeKeyDown={onEscapeKeyDown}
        onPointerDownOutside={onPointerDownOutside}
        onFocusOutside={onFocusOutside}
        onInteractOutside={onInteractOutside}
      >
        <DialogHeader
          id={`modal-${idBase}Header`}
          className="flex shrink-0 flex-row items-center justify-between gap-3 border-b border-border/80 bg-muted/25 px-4 py-3.5 pt-4"
        >
          <DialogTitle
            id={`text-${idBase}ModalTitle`}
            className="text-base font-semibold text-start"
          >
            {title}
          </DialogTitle>
          <Button
            id={`button-close${idBase.charAt(0).toUpperCase() + idBase.slice(1)}Modal`}
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-10 shrink-0 sm:size-8"
            aria-label={t("common.close")}
            onClick={() => onOpenChange(false)}
          >
            <X className="size-4" aria-hidden />
          </Button>
        </DialogHeader>
        <div
          id={`modal-${idBase}Content`}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"
        >
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
