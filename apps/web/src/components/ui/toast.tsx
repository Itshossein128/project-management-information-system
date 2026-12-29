import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, Info, TriangleAlert, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "src/app/lib/utils";

type ToastVariant = "success" | "error" | "warning" | "info";

interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastOptions {
  action?: ToastAction;
  duration?: number;
}

interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
  action?: ToastAction;
  duration: number;
}

interface ToastContextValue {
  success: (message: string, options?: ToastOptions) => void;
  error: (message: string, options?: ToastOptions) => void;
  warning: (message: string, options?: ToastOptions) => void;
  info: (message: string, options?: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const toastStyle = {
  success: {
    Icon: CheckCircle2,
    border: "border-s-success-600 dark:border-s-success-500",
    badge: "bg-success-500/12 text-success-700 dark:bg-success-500/20 dark:text-success-400",
  },
  error: {
    Icon: CircleAlert,
    border: "border-s-danger-600 dark:border-s-danger-500",
    badge: "bg-danger-500/12 text-danger-700 dark:bg-danger-500/20 dark:text-danger-400",
  },
  warning: {
    Icon: TriangleAlert,
    border: "border-s-warning-500 dark:border-s-warning-400",
    badge: "bg-warning-500/15 text-warning-800 dark:bg-warning-500/20 dark:text-warning-300",
  },
  info: {
    Icon: Info,
    border: "border-s-info-600 dark:border-s-info-400",
    badge: "bg-info-500/12 text-info-700 dark:bg-info-500/20 dark:text-info-300",
  },
};

const DEFAULT_DURATION_MS = 4000;
const ACTION_DURATION_MS = 10000;

const UNDO_RING_SIZE = 22;
const UNDO_RING_STROKE = 2.5;
const UNDO_RING_RADIUS = (UNDO_RING_SIZE - UNDO_RING_STROKE) / 2;
const UNDO_RING_CIRCUMFERENCE = 2 * Math.PI * UNDO_RING_RADIUS;

function UndoCountdownButton({
  label,
  durationMs,
  onClick,
}: {
  label: string;
  durationMs: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="inline-flex shrink-0 items-center gap-1.5 rounded px-1.5 py-0.5 text-sm font-semibold underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onClick={onClick}
    >
      <svg
        width={UNDO_RING_SIZE}
        height={UNDO_RING_SIZE}
        viewBox={`0 0 ${UNDO_RING_SIZE} ${UNDO_RING_SIZE}`}
        className="-rotate-90"
        aria-hidden
      >
        <circle
          cx={UNDO_RING_SIZE / 2}
          cy={UNDO_RING_SIZE / 2}
          r={UNDO_RING_RADIUS}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.25}
          strokeWidth={UNDO_RING_STROKE}
        />
        <circle
          cx={UNDO_RING_SIZE / 2}
          cy={UNDO_RING_SIZE / 2}
          r={UNDO_RING_RADIUS}
          fill="none"
          stroke="currentColor"
          strokeWidth={UNDO_RING_STROKE}
          strokeLinecap="round"
          strokeDasharray={UNDO_RING_CIRCUMFERENCE}
          style={{
            strokeDashoffset: 0,
            animation: `toast-undo-countdown ${durationMs}ms linear forwards`,
          }}
        />
      </svg>
      <span>{label}</span>
    </button>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback((message: string, variant: ToastVariant, options?: ToastOptions) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    const duration =
      options?.duration ??
      (options?.action ? ACTION_DURATION_MS : DEFAULT_DURATION_MS);
    setToasts((prev) => [
      ...prev,
      { id, message, variant, action: options?.action, duration },
    ]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  }, []);

  const value = useMemo(
    () => ({
      success: (message: string, options?: ToastOptions) =>
        push(message, "success", options),
      error: (message: string, options?: ToastOptions) =>
        push(message, "error", options),
      warning: (message: string, options?: ToastOptions) =>
        push(message, "warning", options),
      info: (message: string, options?: ToastOptions) =>
        push(message, "info", options),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed bottom-4 start-4 z-[100] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
        aria-live="polite"
        aria-relevant="additions text"
      >
        {toasts.map((item) => {
          const { Icon, border, badge } = toastStyle[item.variant];
          const isAlert = item.variant === "error" || Boolean(item.action);
          return (
            <div
              key={item.id}
              className={cn(
                "animate-scale-in pointer-events-auto flex items-center gap-2.5 rounded-xl border border-border/90 border-s-[3px] bg-popover/95 py-2.5 ps-3 pe-1.5 text-sm text-popover-foreground shadow-lg backdrop-blur-md",
                border,
              )}
              role="alert"
              aria-live={isAlert ? "assertive" : "polite"}
            >
              <span
                aria-hidden="true"
                className={cn("grid size-7 shrink-0 place-items-center rounded-md", badge)}
              >
                <Icon className="size-4" />
              </span>
              <p className="min-w-0 flex-1 leading-relaxed [overflow-wrap:anywhere]">{item.message}</p>
              {item.action ? (
                <UndoCountdownButton
                  label={item.action.label}
                  durationMs={item.duration}
                  onClick={() => {
                    dismiss(item.id);
                    item.action?.onClick();
                  }}
                />
              ) : null}
              <button
                type="button"
                className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={t("common.close", "بستن")}
                onClick={() => dismiss(item.id)}
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}
