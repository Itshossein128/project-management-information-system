/**
 * V2 unit-report sync conflict card (A.8.02 US3).
 * Explicit correction transfer or discard — never auto-creates a correction on reconnect.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Loader2 } from "lucide-react";
import type { OfflineConflict } from "@/app/lib/offlineDB";
import { requestCorrectionTransfer, discardV2Conflict } from "@/app/lib/syncService";
import { useToast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/sprint-button";

type V2Choice = "server" | "correction";

export function V2ConflictCard({
  conflict,
  index,
  onResolved,
}: {
  conflict: OfflineConflict;
  index: number;
  onResolved: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [choice, setChoice] = useState<V2Choice>("server");
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  const canTransferToCorrection = conflict.reason_code === "conflict_report_approved";
  const reason =
    conflict.reason_code === "conflict_report_approved"
      ? t("pages.syncConflicts.v2.approvedReason")
      : conflict.reason_code === "stale_target_revision"
        ? t("pages.syncConflicts.v2.staleRevisionReason")
        : conflict.reason_code === "non_current_report"
          ? t("pages.syncConflicts.v2.nonCurrentReason")
          : conflict.reason_code === "report_not_editable"
            ? t("pages.syncConflicts.v2.notEditableReason")
            : t("pages.syncConflicts.v2.genericReason", { code: conflict.reason_code });

  const localPreview = JSON.stringify(conflict.local_snapshot ?? {}, null, 2);
  const serverPreview = JSON.stringify(conflict.server_snapshot ?? {}, null, 2);

  const apply = async () => {
    if (!confirmed) {
      toast.error(t("pages.syncConflicts.v2.confirmRequired"));
      return;
    }
    setBusy(true);
    try {
      if (choice === "server") {
        await discardV2Conflict(conflict.conflict_id);
        toast.success(t("pages.syncConflicts.v2.keptServer"));
        onResolved();
        return;
      }
      const ok = await requestCorrectionTransfer(conflict);
      if (!ok) {
        toast.error(t("pages.syncConflicts.v2.transferDenied"));
        return;
      }
      toast.success(t("pages.syncConflicts.v2.transferOk"));
      onResolved();
    } catch {
      toast.error(t("pages.syncConflicts.v2.transferDenied"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      data-testid="v2-conflict-card"
      data-conflict-id={conflict.conflict_id}
      data-reason={conflict.reason_code}
      className="rounded-lg border border-safety-500/40 bg-card p-4 shadow-sm"
      aria-labelledby={`v2-conflict-title-${index}`}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <AlertTriangle className="size-4 text-safety-600" aria-hidden />
        <h3 id={`v2-conflict-title-${index}`} className="text-base font-semibold">
          {t("pages.syncConflicts.v2.title", { index: index + 1 })}
        </h3>
        <Badge variant="danger" label={conflict.reason_code} />
        <span className="text-xs text-muted-foreground">
          {conflict.unit} · {conflict.project_id.slice(0, 8)}
        </span>
      </div>
      <p className="mb-3 text-sm text-muted-foreground" data-testid="v2-conflict-reason">
        {reason}
      </p>
      <div className="mb-4 grid gap-3 md:grid-cols-2">
        <div>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide">
            {t("pages.syncConflicts.v2.localValues")}
          </h4>
          <pre
            data-testid="v2-conflict-local"
            className="max-h-40 overflow-auto rounded border border-border bg-muted/40 p-2 text-xs"
          >
            {localPreview}
          </pre>
        </div>
        <div>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide">
            {t("pages.syncConflicts.v2.serverValues")}
          </h4>
          <pre
            data-testid="v2-conflict-server"
            className="max-h-40 overflow-auto rounded border border-border bg-muted/40 p-2 text-xs"
          >
            {serverPreview}
          </pre>
        </div>
      </div>
      <fieldset className="mb-3 space-y-2">
        <legend className="text-sm font-medium">{t("pages.syncConflicts.v2.chooseAction")}</legend>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="radio"
            name={`v2-choice-${conflict.conflict_id}`}
            value="server"
            checked={choice === "server"}
            onChange={() => setChoice("server")}
            data-testid="v2-conflict-choice-server"
          />
          {t("pages.syncConflicts.v2.keepServer")}
        </label>
        {canTransferToCorrection ? (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name={`v2-choice-${conflict.conflict_id}`}
              value="correction"
              checked={choice === "correction"}
              onChange={() => setChoice("correction")}
              data-testid="v2-conflict-choice-correction"
            />
            {t("pages.syncConflicts.v2.transferCorrection")}
          </label>
        ) : null}
      </fieldset>
      <label className="mb-3 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          data-testid="v2-conflict-confirm"
        />
        {t("pages.syncConflicts.v2.explicitConfirm")}
      </label>
      <Button
        type="button"
        size="sm"
        disabled={busy || !confirmed}
        onClick={() => void apply()}
        data-testid="v2-conflict-apply"
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : null}
        {t("pages.syncConflicts.v2.apply")}
      </Button>
    </article>
  );
}
