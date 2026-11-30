import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { CheckCircle2, RefreshCw, Trash2 } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { getStoredActorId } from "@/app/lib/auth-storage";
import { PATHS } from "@/app/routeVars";
import {
  type ConflictEntry,
  type OfflineConflict,
  getFailedQueue,
  getQuarantinedRecords,
  getUnresolvedConflicts,
  getUnresolvedOfflineConflicts,
  type LegacyQuarantine,
  isOfflineDBAvailable,
  type QueueItem,
} from "@/app/lib/offlineDB";
import { discardFailedQueueItem, retryFailedQueueItem } from "@/app/lib/syncService";
import { EmptyState } from "@/components/layout/empty-state";
import { Breadcrumb, LoadingSkeleton, PageHeader } from "@/components/layout/page-header";
import { ConflictCard } from "@/components/daily_reports/ConflictCard";
import { V2ConflictCard } from "@/components/sync/ConflictCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/sprint-button";

export default function SyncConflictsPage() {
  const { t } = useTranslation();
  const { projectId = "" } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [conflicts, setConflicts] = useState<ConflictEntry[]>([]);
  const [v2Conflicts, setV2Conflicts] = useState<OfflineConflict[]>([]);
  const [failedItems, setFailedItems] = useState<QueueItem[]>([]);
  const [quarantine, setQuarantine] = useState<LegacyQuarantine[]>([]);
  const [loading, setLoading] = useState(true);
  const [removingIds, setRemovingIds] = useState<Set<string>>(new Set());
  const navigatedRef = useRef(false);

  const listHref = `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_DAILY_REPORTS}`;
  const overviewHref = `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_OVERVIEW}`;

  const load = useCallback(async () => {
    if (!isOfflineDBAvailable() || !projectId) {
      setLoading(false);
      return;
    }
    try {
      const actorId = getStoredActorId();
      const [next, failed, held, v2] = await Promise.all([
        getUnresolvedConflicts(projectId),
        getFailedQueue(actorId),
        getQuarantinedRecords(projectId),
        getUnresolvedOfflineConflicts(projectId, actorId),
      ]);
      setConflicts(next.filter((c) => !removingIds.has(c.conflict_id)));
      setFailedItems(failed.filter((f) => f.project_id === projectId));
      setQuarantine(held);
      setV2Conflicts(v2.filter((c) => !removingIds.has(c.conflict_id)));
    } catch {
      /* db not ready */
    } finally {
      setLoading(false);
    }
  }, [projectId, removingIds]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleResolved = async () => {
    if (!isOfflineDBAvailable() || !projectId) return;
    const actorId = getStoredActorId();
    const [remaining, remainingV2] = await Promise.all([
      getUnresolvedConflicts(projectId),
      getUnresolvedOfflineConflicts(projectId, actorId),
    ]);
    const visible = remaining.filter((c) => !removingIds.has(c.conflict_id));
    const visibleV2 = remainingV2.filter((c) => !removingIds.has(c.conflict_id));
    setConflicts(visible);
    setV2Conflicts(visibleV2);
    if (visible.length === 0 && visibleV2.length === 0 && !navigatedRef.current) {
      navigatedRef.current = true;
      toast.success(t("toast.conflictsAllResolved"));
      navigate(listHref);
    }
  };

  const visibleConflicts = conflicts.filter((c) => !removingIds.has(c.conflict_id));
  const visibleV2 = v2Conflicts.filter((c) => !removingIds.has(c.conflict_id));
  const totalVisible = visibleConflicts.length + visibleV2.length;

  return (
    <main
      data-testid="conflict-page-container"
      className="page-main page-shell mx-auto max-w-4xl px-4 py-6"
    >
      <Breadcrumb
        items={[
          { label: "پروژه‌ها", href: `/${PATHS.PROJECT}` },
          { label: "نمای کلی", href: overviewHref },
          { label: "گزارش‌های روزانه", href: listHref },
          { label: "تعارض‌های همگام‌سازی" },
        ]}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <PageHeader
          title={t("pages.syncConflicts.title")}
          subtitle={t("pages.syncConflicts.subtitle")}
        />
        {totalVisible > 0 ? (
          <Badge
            variant="danger"
            className="shrink-0"
            label={`${totalVisible} تعارض نیاز به بررسی دارد`}
          />
        ) : null}
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : totalVisible === 0 ? (
        <div data-testid="conflict-empty-state">
          <EmptyState
            icon={<CheckCircle2 className="text-success-500" />}
            title={t("pages.syncConflicts.emptyTitle")}
            description={t("pages.syncConflicts.emptyDescription")}
          />
        </div>
      ) : (
        <div className="space-y-4">
          {visibleV2.map((c, index) => (
            <V2ConflictCard
              key={c.conflict_id}
              index={index}
              conflict={c}
              onResolved={() => {
                void handleResolved();
              }}
            />
          ))}
          {visibleConflicts.map((c, index) => (
            <ConflictCard
              key={c.conflict_id}
              index={index}
              conflict={c}
              onRemoving={() => {
                setRemovingIds((prev) => new Set(prev).add(c.conflict_id));
              }}
              onResolved={() => {
                void handleResolved();
              }}
            />
          ))}
        </div>
      )}

      {failedItems.length > 0 ? (
        <section className="mt-8 space-y-3">
          <h2 className="text-lg font-semibold">صف ناموفق ({failedItems.length})</h2>
          {failedItems.map((item) => (
            <div
              key={item.queue_id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-4 text-sm"
            >
              <div>
                <p className="font-medium">{item.entity_type}</p>
                <p className="text-muted-foreground">
                  {item.error_message ?? "خطای نامشخص"}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    void retryFailedQueueItem(item.queue_id).then(() => load());
                  }}
                >
                  <RefreshCw className="size-4" />
                  تلاش مجدد
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    const scope = `${item.entity_type} / ${item.queue_id}`;
                    if (!window.confirm(t("offline.confirmLocalDelete", { scope }))) return;
                    void discardFailedQueueItem(item.queue_id).then(() => load());
                  }}
                >
                  <Trash2 className="size-4" />
                  حذف
                </Button>
              </div>
            </div>
          ))}
        </section>
      ) : null}
      {quarantine.length > 0 ? (
        <section aria-label={t("offline.quarantineTitle")} data-testid="legacy-quarantine">
          <h2 className="mb-2 text-sm font-semibold">{t("offline.quarantineTitle")}</h2>
          <ul className="space-y-2 text-sm">
            {quarantine.map((record) => (
              <li key={record.queue_id}>
                {record.queue_id} — {record.quarantine_reason}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
