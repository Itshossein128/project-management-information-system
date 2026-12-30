import { useProductTour } from "@/components/tour/useProductTour";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { PageHeader, Breadcrumb, LoadingSkeleton } from "@/components/layout/page-header";
import { ProjectProvider, useProject } from "~/contexts/project-context";
import { usePermission } from "~/contexts/project-context";
import { fetchRequisitions, fetchBlocks, type RequisitionScope } from "~/lib/api/procurement";
import { PATHS } from "~/routeVars";
import { PackageCheck } from "lucide-react";
import { AccessDenied, EmptyState, NotFoundState } from "@/components/layout/empty-state";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { CodeBadge } from "@/components/ui/code-badge";
import { fieldStyles } from "@/components/ui/field-styles";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/app/lib/utils";
import { workflowProgressPercent } from "@/components/procurement/ProcurementWorkflowStepper";
import { formatDisplayDateTime } from "@/app/lib/jalali-utils";

function ScopeBadge({ scope }: { scope: RequisitionScope }) {
  const { t } = useTranslation();
  if (scope === "workshop") {
    return (
      <span className="inline-flex items-center rounded-full bg-safety-100/90 px-2 py-0.5 text-xs font-medium text-safety-800 ring-1 ring-inset ring-safety-600/25 dark:bg-safety-950/60 dark:text-safety-300">
        {t("pages.procurement.workshop.badge")}
      </span>
    );
  }
  return null;
}

function ProcurementListContent() {
  const { t } = useTranslation();
  const { startTour } = useProductTour({
    tourId: "procurement-list",
    steps: [
      {
        element: "[data-tour='list-filters']",
        popover: {
          title: t("tour.procurementList.step1Title"),
          description: t("tour.procurementList.step1Desc"),
        },
      },
      {
        element: "[data-tour='quick-actions']",
        popover: {
          title: t("tour.procurementList.step2Title"),
          description: t("tour.procurementList.step2Desc"),
        },
      },
      {
        element: "[data-tour='requisitions-results']",
        popover: {
          title: t("tour.procurementList.step3Title"),
          description: t("tour.procurementList.step3Desc"),
        },
      },
      {
        element: "[data-tour='requisition-row-actions']",
        popover: {
          title: t("tour.procurementList.step4Title"),
          description: t("tour.procurementList.step4Desc"),
        },
      },
      {
        element: "[data-tour='notification-bell']",
        popover: {
          title: t("tour.procurementList.step5Title"),
          description: t("tour.procurementList.step5Desc"),
          side: "bottom",
          align: "end",
        },
      },
    ],
  });

  const { projectId, project, isLoading } = useProject();
  const { has } = usePermission(projectId);
  const canView = has("view_procurement");
  const canCreate = has("edit_reports");

  const [statusFilter, setStatusFilter] = useState("");
  const [blockFilter, setBlockFilter] = useState("");
  const [scopeFilter, setScopeFilter] = useState("");

  const { data: requisitions = [], isLoading: loadingReqs, isError, refetch } = useQuery({
    queryKey: ["procurement", projectId, statusFilter, blockFilter, scopeFilter],
    queryFn: () =>
      fetchRequisitions(projectId, {
        ...(statusFilter && { status: statusFilter }),
        ...(blockFilter && { block: blockFilter }),
        ...(scopeFilter && { scope: scopeFilter }),
      }),
    enabled: canView,
  });

  const { data: blocks = [] } = useQuery({
    queryKey: ["blocks", projectId, "standard"],
    queryFn: () => fetchBlocks(projectId, { standardOnly: true }),
    enabled: canView,
  });

  if (isLoading) return <LoadingSkeleton rows={10} />;
  if (!project) return <NotFoundState title={t("project.notFound")} />;
  if (!canView) return <AccessDenied />;

  return (
    <div className="space-y-5">
      <PageHeader
        accent="safety"
        icon={<PackageCheck />}
        title={t("pages.procurement.workshop.listTitle")}
        subtitle={project.project_name}
        actions={<ProductTourButton onClick={startTour} />}
      />

      <div className="velora-surface space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3" data-tour="list-filters">
          <label className="flex min-w-[10rem] flex-col gap-1.5 text-xs font-medium text-muted-foreground">
            <span>{t("pages.procurement.workshop.filterScope")}</span>
            <select
              className={cn(fieldStyles, "h-10 sm:h-9 text-foreground")}
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value)}
            >
              <option value="">{t("pages.procurement.workshop.filterAll")}</option>
              <option value="block">{t("pages.procurement.workshop.scopeBlock")}</option>
              <option value="workshop">{t("pages.procurement.workshop.scopeWorkshop")}</option>
            </select>
          </label>

          <label className="flex min-w-[12rem] flex-col gap-1.5 text-xs font-medium text-muted-foreground">
            <span>{t("pages.procurement.workshop.filterStatus")}</span>
            <select
              className={cn(fieldStyles, "h-10 sm:h-9 text-foreground")}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">{t("pages.procurement.workshop.filterAll")}</option>
              <option value="draft">{t("pages.procurement.workshop.statusDraft")}</option>
              <option value="technical_review">{t("pages.procurement.workshop.statusTechnicalReview")}</option>
              <option value="workshop_approval">{t("pages.procurement.workshop.statusWorkshopApproval")}</option>
              <option value="control_check">{t("pages.procurement.workshop.statusControlCheck")}</option>
              <option value="pm_approval">{t("pages.procurement.workshop.statusPmApproval")}</option>
              <option value="procurement_queue">{t("pages.procurement.workshop.statusProcurementQueue")}</option>
              <option value="hq_control_approval">{t("pages.procurement.workshop.statusHqControl")}</option>
              <option value="final_approval">{t("pages.procurement.workshop.statusFinalApproval")}</option>
              <option value="approved">{t("pages.procurement.workshop.statusApproved")}</option>
              <option value="rejected">{t("pages.procurement.workshop.statusRejected")}</option>
            </select>
          </label>

          <label className="flex min-w-[11rem] flex-col gap-1.5 text-xs font-medium text-muted-foreground">
            <span>{t("pages.procurement.workshop.filterBlock")}</span>
            <select
              className={cn(fieldStyles, "h-10 sm:h-9 text-foreground")}
              value={blockFilter}
              onChange={(e) => setBlockFilter(e.target.value)}
            >
              <option value="">{t("pages.procurement.workshop.filterAll")}</option>
              {blocks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.block_code} - {b.block_name}
                </option>
              ))}
            </select>
          </label>

          {canView && (
            <Link to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_PROCUREMENT_BLOCKS}`}>
              <Button variant="blueprint" size="sm" className="min-h-10 sm:min-h-9">
                {t("pages.procurement.blocks.manage")}
              </Button>
            </Link>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-3.5" data-tour="quick-actions">
            {canCreate && (
              <>
                <Link to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_PROCUREMENT_NEW}`}>
                  <Button variant="default" size="sm">{t("pages.procurement.workshop.newBlockRequest")}</Button>
                </Link>
                <Link to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_PROCUREMENT_NEW}?scope=workshop`}>
                  <Button variant="safety" size="sm">{t("pages.procurement.workshop.newWorkshopRequest")}</Button>
                </Link>
              </>
            )}

            <Link to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_PROCUREMENT_OFFICER}`}>
              <Button variant="outline" size="sm">{t("pages.procurement.workshop.officerDesk")}</Button>
            </Link>
            <Link to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_PROCUREMENT_INVENTORY}`}>
              <Button variant="outline" size="sm">{t("pages.procurement.workshop.blockInventory")}</Button>
            </Link>
            <Link to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_PROCUREMENT_REPORTS}`}>
              <Button variant="outline" size="sm">{t("pages.procurement.workshop.reports")}</Button>
            </Link>
            <Link to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_PROCUREMENT_QUOTES}`}>
              <Button variant="outline" size="sm">استعلام قیمت (RFQ)</Button>
            </Link>
            <Link to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_PROCUREMENT_ORDERS}`}>
              <Button variant="outline" size="sm">سفارش‌های خرید (PO)</Button>
            </Link>
            <Link to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_PROCUREMENT_TRANSFERS}`}>
              <Button variant="outline" size="sm">{t("pages.procurement.transfers.nav")}</Button>
            </Link>
        </div>
      </div>

      <div data-tour="requisitions-results">
        {loadingReqs ? (
          <LoadingSkeleton rows={8} />
        ) : isError ? (
          <QueryErrorState onRetry={() => void refetch()} />
        ) : requisitions.length === 0 ? (
          <EmptyState
            variant="blueprint"
            icon={<PackageCheck />}
            title={t("pages.procurement.empty")}
          />
        ) : (
          <div className="velora-surface overflow-x-auto">
          <table className="w-full text-sm text-start tabular-nums">
            <thead className="border-b border-border/80 bg-muted/60 text-xs font-semibold text-muted-foreground">
              <tr>
                <th className="px-3.5 py-3 text-start">{t("pages.procurement.workshop.colNumber")}</th>
                <th className="px-3.5 py-3 text-start">{t("pages.procurement.workshop.colScope")}</th>
                <th className="px-3.5 py-3 text-start">{t("pages.procurement.workshop.colBlock")}</th>
                <th className="px-3.5 py-3 text-start">{t("pages.procurement.workshop.colType")}</th>
                <th className="px-3.5 py-3 text-start">{t("pages.procurement.workshop.colDate")}</th>
                <th className="px-3.5 py-3 text-start">{t("pages.procurement.workshop.colItems")}</th>
                <th className="px-3.5 py-3 text-start">{t("pages.procurement.workshop.colStatus")}</th>
                <th className="px-3.5 py-3 text-start">{t("pages.procurement.approval.colProgress")}</th>
                <th className="px-3.5 py-3 text-start">{t("pages.procurement.approval.colLastAction")}</th>
                <th className="px-3.5 py-3 text-start">{t("pages.procurement.approval.colNextApprover")}</th>
                <th className="px-3.5 py-3 text-start">{t("pages.procurement.workshop.colActions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {requisitions.map((req) => (
                <tr key={req.id} className="transition-colors hover:bg-muted/40">
                  <td className="px-3.5 py-2.5">
                    <CodeBadge code={req.requisition_number} variant="brand" size="xs" />
                  </td>
                  <td className="px-3.5 py-2.5">
                    <ScopeBadge scope={req.scope} />
                    {req.scope === "block" && (
                      <span className="text-xs text-muted-foreground">{t("pages.procurement.workshop.scopeBlock")}</span>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5">
                    {req.scope === "workshop" ? t("pages.procurement.workshop.workshopBlockLabel") : req.block_code}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <span className="flex flex-wrap items-center gap-1">
                      <span>{req.requisition_type_display}</span>
                      {req.requisition_type === "fast_track" ? (
                        <span className="rounded-full bg-danger-100/90 px-2 py-0.5 text-[10px] font-semibold text-danger-800 ring-1 ring-inset ring-danger-600/20 dark:bg-danger-950/60 dark:text-danger-300">
                          {t("pages.procurement.workshop.fastTrackTag")}
                        </span>
                      ) : null}
                      {req.priority === "emergency" || req.requisition_type === "post_facto" ? (
                        <span className="rounded-full bg-warning-100/90 px-2 py-0.5 text-[10px] font-medium text-warning-800 ring-1 ring-inset ring-warning-600/25 dark:bg-warning-950/60 dark:text-warning-300">
                          {t("pages.procurement.workshop.priorityEmergency")}
                        </span>
                      ) : null}
                    </span>
                  </td>
                  <td className="px-3.5 py-2.5"><bdi dir="ltr">{req.request_date}</bdi></td>
                  <td className="px-3.5 py-2.5 font-medium">{(req as any).item_count || 0}</td>
                  <td className="px-3.5 py-2.5">
                    <span className="inline-flex rounded-full bg-info-100/90 px-2.5 py-0.5 text-xs font-medium text-info-800 ring-1 ring-inset ring-info-600/20 dark:bg-info-950/60 dark:text-info-300">{req.status_display}</span>
                  </td>
                  <td className="px-3.5 py-2.5">
                    {req.workflow_progress ? (
                      <div className="min-w-[5.5rem] space-y-1">
                        <span className="text-xs font-semibold tabular-nums">{req.workflow_progress}</span>
                        <Progress value={workflowProgressPercent(req.workflow_progress)} size="xs" tone="brand" />
                        {req.workflow_step_label ? (
                          <p className="text-[10px] text-muted-foreground">{req.workflow_step_label}</p>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {req.last_action_display ? (
                      <div className="space-y-0.5">
                        <p className="text-xs font-medium">{req.last_action_display}</p>
                        {req.last_action_at ? (
                          <p className="text-[10px] text-muted-foreground">
                            {formatDisplayDateTime(req.last_action_at)}
                            {req.last_action_by_name ? ` — ${req.last_action_by_name}` : ""}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {req.next_approver_role_label ? (
                      <span className="text-xs">{req.next_approver_role_label}</span>
                    ) : (
                      <span className="text-xs text-muted-foreground">{t("pages.procurement.approval.noNextApprover")}</span>
                    )}
                  </td>
                  <td
                    className="px-3 py-2"
                    {...(req === requisitions[0] ? { "data-tour": "requisition-row-actions" } : {})}
                  >
                    <Link to={`/${PATHS.PROJECT}/${projectId}/procurement/req/${req.id}`}>
                      <Button size="sm" variant="outline">
                        {t("pages.procurement.workshop.view")}
                      </Button>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ProcurementListPage() {
  const { projectId } = useParams();
  const { t } = useTranslation();

  return (
    <ProjectProvider projectId={projectId!}>
      <main className="page-main page-shell mx-auto px-4 py-8">
        <Breadcrumb
          items={[
            { label: t("project.title"), href: `/${PATHS.PROJECT}` },
            { label: t("pages.procurement.title") },
          ]}
        />
        <ProcurementListContent />
      </main>
    </ProjectProvider>
  );
}
