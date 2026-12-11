import { RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { getStoredActorId } from "@/app/lib/auth-storage";
import { getOperationsForReport } from "@/app/lib/offlineDB";
import { retryFailedTarget } from "@/app/lib/offlineWrite";
import { operationsForRetry } from "@/app/lib/offlineRowRetry";
import { syncSelectedUnitOperations } from "@/app/lib/syncService";
import { Button } from "@/components/ui/sprint-button";
import { useToast } from "@/components/ui/toast";

export function UnitRowRetryButton({
  localReportId,
  clientId,
  correctedPayload,
}: {
  localReportId: string;
  clientId: string;
  correctedPayload: unknown;
}) {
  const { t } = useTranslation();
  const toast = useToast();

  const onRetry = async () => {
    const actorId = getStoredActorId();
    if (!actorId) return;
    const rowOps = (await getOperationsForReport(localReportId))
      .filter((op) => op.actor_id === actorId && op.client_id === clientId);
    const latestCreate = rowOps.filter((op) => op.operation_kind === "create").at(-1);
    let failed = rowOps.filter((op) => op.status === "failed" || op.status === "conflict").at(-1);
    // Older clients could queue an update using the local id of a failed create.
    if (latestCreate?.status === "failed" && failed?.operation_kind === "update" && failed.target_server_id === clientId) {
      failed = latestCreate;
    }
    if (!failed) {
      toast.error(t("offline.retryMissing", "عملیات ناموفق برای این ردیف یافت نشد"));
      return;
    }
    const retry = await retryFailedTarget(
      failed,
      correctedPayload === undefined || correctedPayload === null
        ? failed.payload
        : correctedPayload,
    );
    const ids = operationsForRetry(await getOperationsForReport(localReportId), retry);
    const result = await syncSelectedUnitOperations(actorId, ids.length ? ids : [retry.operation_id]);
    if (result.synced > 0) {
      toast.success(t("toast.syncSynced", { count: result.synced }));
    } else if (result.failed > 0) {
      toast.warning(t("toast.syncFailed", { count: result.failed }));
    }
  };

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-7"
      data-testid="unit-row-retry-btn"
      aria-label={t("offline.retryRow", "تلاش مجدد ردیف")}
      onClick={() => void onRetry()}
    >
      <RefreshCw className="size-3.5" />
    </Button>
  );
}
