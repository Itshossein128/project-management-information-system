import { AlertCircle, Lock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ApiRequestError } from "@/app/lib/api-client";
import { cn } from "@/app/lib/utils";
import { Button } from "@/components/ui/sprint-button";
import { Alert } from "@/components/ui/alert";

export interface QueryErrorStateProps {
  message?: string;
  error?: unknown;
  onRetry?: () => void;
  className?: string;
}

export function QueryErrorState({
  message,
  error,
  onRetry,
  className,
}: QueryErrorStateProps) {
  const { t } = useTranslation();
  const isForbidden = error instanceof ApiRequestError && error.status === 403;
  const resolvedMessage =
    message ?? (isForbidden ? t("common.accessDenied") : t("common.loadFailed"));

  const Icon = isForbidden ? Lock : AlertCircle;
  return (
    <Alert
      variant={isForbidden ? "default" : "destructive"}
      className={cn("flex min-w-0 flex-wrap items-center gap-3", className)}
    >
      <Icon aria-hidden="true" className="shrink-0" />
      <p className="min-w-0 flex-[1_1_10rem] leading-relaxed [overflow-wrap:anywhere]">
        {resolvedMessage}
      </p>
      {onRetry && !isForbidden ? (
        <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
          {t("common.retry")}
        </Button>
      ) : null}
    </Alert>
  );
}
