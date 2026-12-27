import { useRef } from "react";

// Controlled overlays have no Radix Trigger to receive focus when they close.
export function useDialogFocus() {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus() {
      const current = document.activeElement;
      opener.current = current instanceof HTMLElement && current !== document.body ? current : null;
    },
    onCloseAutoFocus(event: Event) {
      const target = opener.current;
      opener.current = null;
      if (!target?.isConnected || document.activeElement !== document.body) return;
      event.preventDefault();
      target.focus({ preventScroll: true });
    },
  };
}
