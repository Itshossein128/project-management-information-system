import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "@/app/contexts/auth-context";
import { ProjectProvider, usePermission, useProject } from "@/app/contexts/project-context";
import {
  computeOverallLive,
  createScore,
  createWarning,
  deleteSubcontractor,
  exportSubcontractorActivities,
  exportSubcontractorDossier,
  fetchSubcontractor,
  fetchSubcontractorDeleteCheck,
  formatFaAmount,
  formatScore,
  resolveWarning,
  scoreBg,
  scoreColor,
  updateSubcontractor,
  STATUS_COLORS,
  type SubcontractorWarning,
} from "@/app/lib/api/subcontractors";
import { fetchIPCs } from "@/app/lib/api/contracts";
import { formatDisplayDate, isPersianLanguage, jalaliToIso } from "@/app/lib/jalali-utils";
import { PATHS } from "@/app/routeVars";
import { Select, TextArea } from "@/components/form";
import { JalaliDatePicker } from "@/components/form/JalaliDatePicker";
import { EmptyState } from "@/components/layout/empty-state";
import { Breadcrumb, LoadingSkeleton } from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";
import {
  KEEP_CONTRACT,
  NO_CONTRACT,
  SubcontractorForm,
  contractOptionsKey,
  contractPayload,
  isInvalidSubcontractorContract,
  type SubcontractorFormValue,
} from "@/components/subcontractors/SubcontractorForm";
import { SubcontractorDossierPanel } from "@/components/subcontractors/SubcontractorDossierPanel";
import { RiskBadge } from "@/components/subcontractors/RiskBadge";
import { PerformanceRadarChart } from "@/components/subcontractors/PerformanceRadarChart";
import { ScoreSlider } from "@/components/subcontractors/ScoreSlider";
import { WarningTimeline } from "@/components/subcontractors/WarningTimeline";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/sprint-button";
import { useToast } from "@/components/ui/toast";
import { Tabs, TabsContent as ShadcnTabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildProjectSubcontractorDetailTour } from "@/components/tour/completed-tours";

type Tab = "dossier" | "performance" | "financial" | "warnings" | "activities";

function trendIcon(trend: string) {
  if (trend === "improving") return "↑";
  if (trend === "declining") return "↓";
  return "→";
}

function SubcontractorDetailContent() {
  const { t, i18n } = useTranslation();

  const { user } = useAuth();
  const { projectId, project, isLoading: projectLoading } = useProject();
  const { subId = "" } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const tourSteps = useMemo(() => buildProjectSubcontractorDetailTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "project-subcontractor-detail",
    steps: tourSteps,
    autoStart: false,
  });
  const { has, effective } = usePermission(projectId);
  const canView = has("view_contracts");
  const canEdit = effective.edit_contracts === true;
  const canContacts = effective.view_sensitive_contacts === true;
  const canCosts = effective.view_costs === true;
  const canEval = effective.view_subcontractor_evaluations === true;
  const canIpcs = effective.view_ipcs === true;
  const canExport = effective.view_contracts === true && effective.export_subcontractors === true;
  const [editOpen, setEditOpen] = useState(false);
  const [initialEditContract, setInitialEditContract] = useState<string>(NO_CONTRACT);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [exportingActivities, setExportingActivities] = useState(false);
  const [editForm, setEditForm] = useState<SubcontractorFormValue>({
    company_name: "",
    discipline: "",
    responsible_person: "",
    phone: "",
    contract: NO_CONTRACT,
    status: "active",
    change_reason: "",
  });

  const [tab, setTab] = useState<Tab>("performance");
  const [scoreDrawer, setScoreDrawer] = useState(false);
  const [warningDrawer, setWarningDrawer] = useState(false);
  const [resolveModal, setResolveModal] = useState<SubcontractorWarning | null>(null);
  const [activityFrom, setActivityFrom] = useState("");
  const [activityTo, setActivityTo] = useState("");

  const [scoreForm, setScoreForm] = useState({
    score_date: new Date().toISOString().slice(0, 10),
    progress_score: 7,
    quality_score: 7,
    hse_score: 7,
    payment_compliance_score: 7,
    cooperation_score: 7,
    notes: "",
  });

  const [warningForm, setWarningForm] = useState({
    warning_date: new Date().toISOString().slice(0, 10),
    warning_type: "written",
    reason: "",
  });

  const [resolveForm, setResolveForm] = useState({
    resolved_date: new Date().toISOString().slice(0, 10),
    resolution_notes: "",
  });

  const {
    data: sub,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["subcontractor", projectId, subId, user?.id, canContacts, canCosts, canEval],
    queryFn: () => fetchSubcontractor(projectId, subId),
    enabled: canView && Boolean(subId),
  });

  const { data: ipcs } = useQuery({
    queryKey: ["ipcs", projectId, sub?.contract, user?.id, canCosts, canIpcs],
    queryFn: () => fetchIPCs(projectId, { contract_id: sub!.contract! }),
    enabled: canCosts && canIpcs && sub?.contract_state === "linked" && Boolean(sub?.contract),
  });

  const deleteCheckQuery = useQuery({
    queryKey: ["subcontractor-delete-check", projectId, subId],
    queryFn: () => fetchSubcontractorDeleteCheck(projectId, subId),
    enabled: canEdit && deleteDialogOpen && Boolean(subId),
  });

  const deleteMut = useMutation({
    mutationFn: () => deleteSubcontractor(projectId, subId),
    onSuccess: () => {
      toast.success(t("pages.subcontractors.deleted"));
      setDeleteDialogOpen(false);
      void qc.invalidateQueries({ queryKey: ["subcontractors", projectId] });
      navigate(`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_SUBCONTRACTORS}`);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const saveEdit = useMutation({
    mutationFn: () => {
      const contract = contractPayload(editForm.contract);
      const body: Record<string, unknown> = {
        company_name: editForm.company_name,
        discipline: editForm.discipline,
        status: editForm.status,
      };
      if (contract !== undefined) body.contract = contract;
      if (editForm.change_reason?.trim()) body.change_reason = editForm.change_reason.trim();
      if (canContacts) {
        body.responsible_person = editForm.responsible_person;
        body.phone = editForm.phone;
      }
      return updateSubcontractor(projectId, subId, body);
    },
    onSuccess: () => {
      toast.success(t("pages.subcontractors.saved"));
      setEditOpen(false);
      void qc.invalidateQueries({ queryKey: ["subcontractor", projectId, subId] });
      void qc.invalidateQueries({ queryKey: ["subcontractor-dossier", projectId, subId] });
      void qc.invalidateQueries({ queryKey: ["subcontractors", projectId] });
    },
    onError: (error: Error) => {
      if (isInvalidSubcontractorContract(error)) {
        void qc.invalidateQueries({ queryKey: contractOptionsKey(projectId) });
      } else {
        toast.error(error.message);
      }
    },
  });

  const contractRejected = isInvalidSubcontractorContract(saveEdit.error);

  const liveOverall = useMemo(
    () =>
      computeOverallLive({
        progress_score: scoreForm.progress_score,
        quality_score: scoreForm.quality_score,
        hse_score: scoreForm.hse_score,
        payment_compliance_score: scoreForm.payment_compliance_score,
        cooperation_score: scoreForm.cooperation_score,
      }),
    [scoreForm],
  );

  const saveScore = useMutation({
    mutationFn: () => createScore(projectId, subId, scoreForm),
    onSuccess: () => {
      toast.success(t("pages.subcontractors.scoreSaved"));
      setScoreDrawer(false);
      void qc.invalidateQueries({ queryKey: ["subcontractor", projectId, subId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveWarning = useMutation({
    mutationFn: () => createWarning(projectId, subId, warningForm),
    onSuccess: () => {
      toast.success(t("pages.subcontractors.warningSaved"));
      setWarningDrawer(false);
      void qc.invalidateQueries({ queryKey: ["subcontractor", projectId, subId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveResolve = useMutation({
    mutationFn: () =>
      resolveWarning(projectId, subId, resolveModal!.id, {
        resolved: true,
        ...resolveForm,
      }),
    onSuccess: () => {
      toast.success(t("pages.subcontractors.resolveSaved"));
      setResolveModal(null);
      void qc.invalidateQueries({ queryKey: ["subcontractor", projectId, subId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const activityRangeInvalid = Boolean(activityFrom && activityTo && activityFrom > activityTo);

  const filteredActivities = useMemo(() => {
    if (!sub?.recent_activities || activityRangeInvalid) return [];
    return sub.recent_activities.filter((a) => {
      if (activityFrom && a.report_date < activityFrom) return false;
      if (activityTo && a.report_date > activityTo) return false;
      return true;
    });
  }, [sub?.recent_activities, activityFrom, activityTo, activityRangeInvalid]);

  const exportExcel = async () => {
    if (!canExport || activityRangeInvalid || exportingActivities) return;
    setExportingActivities(true);
    try {
      await exportSubcontractorActivities(projectId, subId, {
        from: activityFrom || undefined,
        to: activityTo || undefined,
      });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t("pages.subcontractors.activitiesDownloadError"),
      );
    } finally {
      setExportingActivities(false);
    }
  };

  if (projectLoading || (canView && isLoading)) {
    return (
      <div className="page-main page-shell mx-auto max-w-7xl px-4 py-8">
        <LoadingSkeleton rows={12} />
      </div>
    );
  }

  if (!canView) {
    return (
      <div className="page-main page-shell mx-auto max-w-7xl px-4 py-8">
        <EmptyState
          title={t("common.accessDenied")}
          description={t("pages.subcontractors.detailAccessDenied")}
        />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="page-main page-shell mx-auto max-w-7xl px-4 py-8">
        <QueryErrorState onRetry={() => void refetch()} />
      </div>
    );
  }

  if (!project || !sub) {
    return (
      <div className="page-main page-shell mx-auto max-w-7xl px-4 py-8">
        <EmptyState title={t("pages.subcontractors.notFound")} />
      </div>
    );
  }

  const latest = sub.performance_history[0] ?? null;
  const fin = sub.financial_status;
  const advancePaid = Number(fin?.advance_paid ?? 0);
  const recoveredPercent = advancePaid > 0 ? (Number(fin?.advance_recovered) / advancePaid) * 100 : 0;
  const tabs = [
    ["performance", t("pages.subcontractors.tabPerformance")],
    ["dossier", t("pages.subcontractors.tabDossier")],
    ["financial", t("pages.subcontractors.tabFinancial")],
    ["warnings", t("pages.subcontractors.tabWarnings")],
    ["activities", t("pages.subcontractors.tabActivities")],
  ] as const;

  return (
    <div className="page-main page-shell mx-auto max-w-7xl space-y-6 px-4 py-8">
      <Breadcrumb
        items={[
          { label: t("pages.subcontractors.breadcrumbProjects"), href: `/${PATHS.PROJECT}` },
          {
            label: project.project_name,
            href: `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_OVERVIEW}`,
          },
          {
            label: t("pages.subcontractors.title"),
            href: `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_SUBCONTRACTORS}`,
          },
          { label: sub.company_name },
        ]}
      />

      <div data-tour="subcontractor-detail-header" className="rounded-lg border p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">{sub.company_name}</h1>
            <div className="mt-2 flex flex-wrap gap-2">
              {sub.discipline ? (
                <span className="rounded bg-muted px-2 py-0.5 text-sm">{sub.discipline}</span>
              ) : null}
              <span className={`rounded px-2 py-0.5 text-sm ${STATUS_COLORS[sub.status] ?? ""}`}>
                {t(`pages.subcontractors.status${sub.status[0]?.toUpperCase()}${sub.status.slice(1)}`, sub.status)}
              </span>
              {sub.risk_flag ? <RiskBadge reasons={sub.risk_reasons} /> : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ProductTourButton onClick={startTour} />
            {canExport ? (
              <Button
                variant="secondary"
                data-testid="export-subcontractor-dossier"
                onClick={() => void exportSubcontractorDossier(projectId, subId).catch((error: Error) => toast.error(error.message || t("pages.subcontractors.dossierDownloadError")))}
              >
                {t("pages.subcontractors.exportDossier")}
              </Button>
            ) : null}
            {canEdit ? (
              <>
                <Button
                  variant="primary"
                  data-testid="edit-subcontractor-btn"
                  onClick={() => {
                    const currentContract =
                      sub.contract_state === "unavailable"
                        ? KEEP_CONTRACT
                        : sub.contract || NO_CONTRACT;
                    setInitialEditContract(currentContract);
                    setEditForm({
                      company_name: sub.company_name,
                      discipline: sub.discipline || "",
                      responsible_person: canContacts ? sub.responsible_person || "" : "",
                      phone: canContacts ? sub.phone || "" : "",
                      contract: currentContract,
                      status: sub.status,
                      change_reason: "",
                    });
                    saveEdit.reset();
                    setEditOpen(true);
                  }}
                >
                  {t("pages.subcontractors.edit")}
                </Button>
                <Button
                  variant="danger"
                  data-testid="delete-subcontractor-btn"
                  onClick={() => setDeleteDialogOpen(true)}
                >
                  <Trash2 className="me-1.5 size-4" aria-hidden="true" />
                  {t("pages.subcontractors.deleteRecord")}
                </Button>
              </>
            ) : null}
          </div>
        </div>
        <div className="mt-4 grid gap-4 text-sm md:grid-cols-2">
          <div className="space-y-1">
            {canContacts ? (
              <>
                <p>{t("pages.subcontractors.responsible")}: {sub.responsible_person || "—"}</p>
                <p>{t("pages.subcontractors.phone")}: {sub.phone || "—"}</p>
              </>
            ) : null}
          </div>
          <div className="space-y-1">
            {sub.contract_state === "unavailable" ? (
              <p className="text-warning-800">{t("pages.subcontractors.contractUnavailable")}</p>
            ) : sub.contract_summary ? (
              <>
                <p>
                  {t("pages.subcontractors.contract")}:{" "}
                  {sub.contract_summary.contract_number || sub.contract_summary.counterparty}
                </p>
                {canCosts ? <p>{formatFaAmount(sub.contract_summary.effective_amount, i18n.language)}</p> : null}
              </>
            ) : (
              <p className="text-muted-foreground">{t("pages.subcontractors.noContract")}</p>
            )}
          </div>
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="w-full" dir={i18n.dir()}>
        <TabsList className="mb-4" data-tour="subcontractor-detail-tabs">
          {tabs.map(([key, label]) => (
            <TabsTrigger key={key} value={key} data-testid={`subcontractor-tab-${key}`}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <div data-tour="subcontractor-detail-panel">
        <ShadcnTabsContent value="dossier" className="mt-0">
          <SubcontractorDossierPanel
            projectId={projectId}
            subId={subId}
            canEdit={canEdit}
            canCosts={canCosts}
          />
        </ShadcnTabsContent>

        <ShadcnTabsContent value="performance" className="space-y-6 mt-0">
          <div className="flex flex-wrap items-center justify-between gap-4">
            {canEval ? (
              <div className="flex items-center gap-3">
                <span className={`text-4xl font-bold ${scoreColor(latest?.overall_score)}`}>
                  {formatScore(latest?.overall_score)}
                </span>
                <span className="text-2xl text-muted-foreground">{trendIcon(sub.trend)}</span>
              </div>
            ) : (
              <EmptyState title={t("pages.subcontractors.evalAccessRestricted")} />
            )}
            {canEdit ? (
              <Button variant="primary" onClick={() => setScoreDrawer(true)}>
                {t("pages.subcontractors.addScore")}
              </Button>
            ) : null}
          </div>
          {canEval ? (
            <>
              <PerformanceRadarChart latest={latest} history={sub.performance_history} />
              {sub.performance_history.length === 0 ? (
                <EmptyState
                  title={t("pages.subcontractors.noScores")}
                  description={t("pages.subcontractors.noScoresHint")}
                  action={
                    canEdit ? (
                      <Button variant="primary" onClick={() => setScoreDrawer(true)}>
                        {t("pages.subcontractors.addScore")}
                      </Button>
                    ) : null
                  }
                />
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50">
                      <tr>
                        {(
                          [
                            "date",
                            "progress",
                            "quality",
                            "hse",
                            "payment",
                            "cooperation",
                            "overall",
                          ] as const
                        ).map((key) => (
                          <th key={key} className="px-3 py-2 text-start">
                            {t(`pages.subcontractors.scoreHistoryHeaders.${key}`)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {sub.performance_history.map((s) => (
                        <tr key={s.id} className="border-t">
                          <td className="px-3 py-2">
                            {i18n.language.startsWith("en") ? jalaliToIso(s.score_date) : s.score_date}
                          </td>
                          <td className="px-3 py-2">{s.progress_score ?? "—"}</td>
                          <td className="px-3 py-2">{s.quality_score ?? "—"}</td>
                          <td className="px-3 py-2">{s.hse_score ?? "—"}</td>
                          <td className="px-3 py-2">{s.payment_compliance_score ?? "—"}</td>
                          <td className="px-3 py-2">{s.cooperation_score ?? "—"}</td>
                          <td
                            className={`px-3 py-2 font-medium ${scoreBg(s.overall_score)} ${scoreColor(s.overall_score)}`}
                          >
                            {formatScore(s.overall_score)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : null}
        </ShadcnTabsContent>

        <ShadcnTabsContent value="financial" className="space-y-6 mt-0">
          {!canCosts ? (
            <EmptyState title={t("common.accessDenied")} />
          ) : sub.contract_state === "unavailable" ? (
            <EmptyState
              title={t("pages.subcontractors.contractUnavailable")}
              description={t("pages.subcontractors.noLinkedContractHint")}
            />
          ) : sub.contract_state !== "linked" || !fin ? (
            <EmptyState
              title={t("pages.subcontractors.noLinkedContract")}
              description={t("pages.subcontractors.noLinkedContractHint")}
            />
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-4">
                {[
                  [t("pages.subcontractors.totalBilled"), fin.total_billed],
                  [t("pages.subcontractors.totalPaid"), fin.total_paid],
                  [t("pages.subcontractors.outstanding"), fin.outstanding],
                  [t("pages.subcontractors.retentionHeld"), fin.retention_held],
                ].map(([label, val]) => (
                  <div key={String(label)} className="rounded-lg border p-4">
                    <p className="text-sm text-muted-foreground">{label}</p>
                    <p className="text-lg font-semibold">{formatFaAmount(val, i18n.language)}</p>
                  </div>
                ))}
              </div>
              <div className="rounded-lg border p-4">
                <p className="mb-2 text-sm">
                  {t("pages.subcontractors.advancePaid")}: {formatFaAmount(fin.advance_paid, i18n.language)} —{" "}
                  {t("pages.subcontractors.advanceRecovered")}:{" "}
                  {formatFaAmount(fin.advance_recovered, i18n.language)} — {t("pages.subcontractors.advanceRemaining")}:{" "}
                  {formatFaAmount(fin.advance_remaining, i18n.language)}
                </p>
                <div className="h-3 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-warning-500"
                    style={{
                      width: `${recoveredPercent}%`,
                    }}
                  />
                </div>
              </div>
              {!canIpcs ? (
                <EmptyState title={t("common.accessDenied")} />
              ) : (ipcs?.results?.length ?? 0) === 0 ? (
                <EmptyState title={t("pages.subcontractors.noIpcs")} />
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50">
                      <tr>
                        {(["number", "gross", "net", "status", "delay"] as const).map((key) => (
                          <th key={key} className="px-3 py-2 text-start">
                            {t(`pages.subcontractors.ipcHeaders.${key}`)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(ipcs?.results ?? []).map((ipc) => (
                        <tr key={ipc.id} className="border-t">
                          <td className="px-3 py-2">{ipc.ipc_number}</td>
                          <td className="px-3 py-2">{formatFaAmount(ipc.gross_amount, i18n.language)}</td>
                          <td className="px-3 py-2">{formatFaAmount(ipc.net_amount ?? 0, i18n.language)}</td>
                          <td className="px-3 py-2">
                            {t(`pages.subcontractors.ipcStatuses.${ipc.status}`, ipc.status)}
                          </td>
                          <td className={`px-3 py-2 ${ipc.days_overdue ? "text-danger-600" : ""}`}>
                            {ipc.days_overdue ? t("pages.subcontractors.daysOverdue", { count: ipc.days_overdue }) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </ShadcnTabsContent>

        <ShadcnTabsContent value="warnings" className="space-y-4 mt-0">
          <div className="flex justify-end">
            {canEdit ? (
              <Button variant="primary" onClick={() => setWarningDrawer(true)}>
                {t("pages.subcontractors.issueWarning")}
              </Button>
            ) : null}
          </div>
          {sub.warnings.length === 0 ? (
            <EmptyState
              title={t("pages.subcontractors.noWarnings")}
              action={
                canEdit ? (
                  <Button variant="primary" onClick={() => setWarningDrawer(true)}>
                    {t("pages.subcontractors.issueWarning")}
                  </Button>
                ) : null
              }
            />
          ) : (
            <WarningTimeline
              warnings={sub.warnings}
              canEdit={canEdit}
              onResolve={(w) => setResolveModal(w)}
            />
          )}
        </ShadcnTabsContent>

        <ShadcnTabsContent value="activities" className="space-y-4 mt-0">
          <div className="flex flex-wrap items-end gap-3">
            <JalaliDatePicker
              name="activity_from"
              label={t("pages.subcontractors.activityFrom")}
              value={activityFrom}
              onChange={setActivityFrom}
              fieldClassName="min-w-[10rem]"
            />
            <JalaliDatePicker
              name="activity_to"
              label={t("pages.subcontractors.activityTo")}
              value={activityTo}
              onChange={setActivityTo}
              fieldClassName="min-w-[10rem]"
            />
            {canExport ? (
              <Button
                variant="secondary"
                data-testid="export-subcontractor-activities"
                loading={exportingActivities}
                disabled={activityRangeInvalid || exportingActivities}
                onClick={() => void exportExcel()}
              >
                {t("pages.subcontractors.exportActivities")}
              </Button>
            ) : null}
          </div>
          {activityRangeInvalid ? (
            <Alert variant="destructive" data-testid="activity-date-range-error">
              <AlertTriangle className="size-4" aria-hidden="true" />
              <AlertDescription>
                {t("pages.subcontractors.activityDateRangeError")}
              </AlertDescription>
            </Alert>
          ) : null}
          {filteredActivities.length === 0 ? (
            <EmptyState title={t("pages.subcontractors.noActivities")} />
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    {(["date", "shift", "description", "headcount", "quantity", "report"] as const).map((key) => (
                      <th key={key} className="px-3 py-2 text-start">
                        {t(`pages.subcontractors.activityHeaders.${key}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredActivities.map((a) => (
                    <tr key={a.id} className="border-t">
                      <td className="px-3 py-2 tabular-nums">
                        <bdi dir="ltr">
                          {isPersianLanguage(i18n.language)
                            ? formatDisplayDate(a.report_date)
                            : a.report_date}
                        </bdi>
                      </td>
                      <td className="px-3 py-2">{a.shift}</td>
                      <td className="px-3 py-2">{a.activity_description}</td>
                      <td className="px-3 py-2">{a.headcount ?? "—"}</td>
                      <td className="px-3 py-2">
                        {a.quantity != null ? `${a.quantity} ${a.unit ?? ""}` : "—"}
                      </td>
                      <td className="px-3 py-2">
                        <Link
                          to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_DAILY_REPORTS}/${a.report_id}/view`}
                          className="text-primary underline"
                        >
                          {t("pages.subcontractors.viewReport")}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ShadcnTabsContent>
        </div>
      </Tabs>

      <Drawer
        isOpen={scoreDrawer}
        onClose={() => setScoreDrawer(false)}
        title={t("pages.subcontractors.addScore")}
        footer={
          <Button
            variant="primary"
            loading={saveScore.isPending}
            onClick={() => saveScore.mutate()}
            disabled={saveScore.isPending}
          >
            {t("pages.subcontractors.saveScore")}
          </Button>
        }
      >
        <div className="space-y-4">
          <JalaliDatePicker
            name="score_date"
            label={t("pages.subcontractors.scoreDate")}
            value={scoreForm.score_date}
            onChange={(iso) => setScoreForm({ ...scoreForm, score_date: iso })}
            required
          />
          <ScoreSlider
            label={t("pages.subcontractors.progressScore")}
            value={scoreForm.progress_score}
            onChange={(v) => setScoreForm({ ...scoreForm, progress_score: v })}
          />
          <ScoreSlider
            label={t("pages.subcontractors.qualityScore")}
            value={scoreForm.quality_score}
            onChange={(v) => setScoreForm({ ...scoreForm, quality_score: v })}
          />
          <ScoreSlider
            label={t("pages.subcontractors.hseScore")}
            value={scoreForm.hse_score}
            onChange={(v) => setScoreForm({ ...scoreForm, hse_score: v })}
          />
          <ScoreSlider
            label={t("pages.subcontractors.paymentScore")}
            value={scoreForm.payment_compliance_score}
            onChange={(v) =>
              setScoreForm({ ...scoreForm, payment_compliance_score: v })
            }
          />
          <ScoreSlider
            label={t("pages.subcontractors.cooperationScore")}
            value={scoreForm.cooperation_score}
            onChange={(v) => setScoreForm({ ...scoreForm, cooperation_score: v })}
          />
          {liveOverall != null ? (
            <div className={`rounded-lg border border-border/70 p-4 text-center ${scoreBg(liveOverall)}`}>
              <p className="text-sm text-muted-foreground">{t("pages.subcontractors.computedOverall")}</p>
              <p className={`text-2xl font-bold tabular-nums ${scoreColor(liveOverall)}`}>
                <bdi dir="ltr">{formatScore(liveOverall)}</bdi>
              </p>
            </div>
          ) : null}
          <TextArea
            name="score_notes"
            label={t("pages.subcontractors.scoreNotes")}
            rows={3}
            value={scoreForm.notes}
            onChange={(e) => setScoreForm({ ...scoreForm, notes: e.target.value })}
          />
        </div>
      </Drawer>

      <Drawer
        isOpen={warningDrawer}
        onClose={() => setWarningDrawer(false)}
        title={t("pages.subcontractors.issueWarning")}
        footer={
          <Button
            variant="primary"
            loading={saveWarning.isPending}
            onClick={() => saveWarning.mutate()}
            disabled={saveWarning.isPending || warningForm.reason.length < 20}
          >
            {t("pages.subcontractors.submitWarning")}
          </Button>
        }
      >
        <div className="space-y-4">
          <JalaliDatePicker
            name="warning_date"
            label={t("pages.subcontractors.warningDate")}
            value={warningForm.warning_date}
            onChange={(iso) => setWarningForm({ ...warningForm, warning_date: iso })}
            required
          />
          <Select
            name="warning_type"
            label={t("pages.subcontractors.warningType")}
            value={warningForm.warning_type}
            onChange={(e) =>
              setWarningForm({ ...warningForm, warning_type: e.target.value })
            }
            options={(["verbal", "written", "final", "contract_suspension"] as const).map((k) => ({
              value: k,
              label: t(`pages.subcontractors.warningTypes.${k}`),
            }))}
          />
          <TextArea
            name="warning_reason"
            label={t("pages.subcontractors.warningReason")}
            helpText={t("pages.subcontractors.warningReasonHelp")}
            rows={4}
            value={warningForm.reason}
            onChange={(e) => setWarningForm({ ...warningForm, reason: e.target.value })}
            error={
              warningForm.reason.length > 0 && warningForm.reason.length < 20
                ? t("pages.subcontractors.warningReasonMin")
                : undefined
            }
          />
        </div>
      </Drawer>

      <Drawer
        isOpen={Boolean(resolveModal)}
        onClose={() => setResolveModal(null)}
        title={t("pages.subcontractors.resolveTitle")}
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setResolveModal(null)}>
              {t("pages.subcontractors.cancel")}
            </Button>
            <Button
              variant="primary"
              loading={saveResolve.isPending}
              onClick={() => saveResolve.mutate()}
              disabled={saveResolve.isPending || !resolveForm.resolved_date}
            >
              {t("pages.subcontractors.submitResolve")}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <JalaliDatePicker
            name="resolved_date"
            label={t("pages.subcontractors.resolvedDate")}
            value={resolveForm.resolved_date}
            onChange={(iso) => setResolveForm({ ...resolveForm, resolved_date: iso })}
            required
          />
          <TextArea
            name="resolution_notes"
            label={t("pages.subcontractors.resolutionNotes")}
            rows={3}
            value={resolveForm.resolution_notes}
            onChange={(e) =>
              setResolveForm({ ...resolveForm, resolution_notes: e.target.value })
            }
          />
        </div>
      </Drawer>
      <Drawer
        isOpen={editOpen}
        onClose={() => {
          saveEdit.reset();
          setEditOpen(false);
        }}
        title={t("pages.subcontractors.edit")}
        footer={
          <Button
            variant="primary"
            data-testid="subcontractor-edit-save"
            loading={saveEdit.isPending}
            disabled={
              saveEdit.isPending ||
              contractRejected ||
              !editForm.company_name.trim() ||
              editForm.company_name.length > 120
            }
            onClick={() => saveEdit.mutate()}
          >
            {t("pages.subcontractors.save")}
          </Button>
        }
      >
        <SubcontractorForm
          projectId={projectId}
          value={editForm}
          onChange={(next) => {
            if (contractRejected && next.contract !== editForm.contract) saveEdit.reset();
            setEditForm(next);
          }}
          contractRejected={contractRejected}
          contractState={sub.contract_state}
          mode="edit"
          excludeId={sub.id}
          initialContract={initialEditContract}
          showContacts={canContacts}
          idPrefix="sub-edit"
        />
      </Drawer>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent tone="danger" data-testid="delete-subcontractor-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("pages.subcontractors.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("pages.subcontractors.deleteConfirmDesc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deleteCheckQuery.data?.has_open_dependencies ? (
            <Alert variant="warning" data-testid="delete-dependencies-warning">
              <AlertTriangle className="size-4" aria-hidden="true" />
              <AlertDescription>
                <p className="font-semibold">
                  {t("pages.subcontractors.deleteDependenciesWarning")}
                </p>
                <ul className="mt-1.5 list-disc space-y-1 ps-4 text-xs">
                  {deleteCheckQuery.data.has_linked_contract ? (
                    <li>{t("pages.subcontractors.deleteDepContract")}</li>
                  ) : null}
                  {deleteCheckQuery.data.open_warnings_count > 0 ? (
                    <li>
                      {t("pages.subcontractors.deleteDepWarnings", {
                        count: deleteCheckQuery.data.open_warnings_count,
                      })}
                    </li>
                  ) : null}
                  {deleteCheckQuery.data.scores_count > 0 ? (
                    <li>
                      {t("pages.subcontractors.deleteDepScores", {
                        count: deleteCheckQuery.data.scores_count,
                      })}
                    </li>
                  ) : null}
                  {deleteCheckQuery.data.dossier_items_count > 0 ? (
                    <li>
                      {t("pages.subcontractors.deleteDepDossier", {
                        count: deleteCheckQuery.data.dossier_items_count,
                      })}
                    </li>
                  ) : null}
                </ul>
              </AlertDescription>
            </Alert>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>{t("pages.subcontractors.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              data-testid="confirm-delete-subcontractor"
              disabled={deleteMut.isPending}
              onClick={(e) => {
                e.preventDefault();
                deleteMut.mutate();
              }}
            >
              {t("pages.subcontractors.deleteRecord")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function ProjectSubcontractorDetailPage() {
  const { projectId = "" } = useParams();
  return (
    <ProjectProvider projectId={projectId}>
      <SubcontractorDetailContent />
    </ProjectProvider>
  );
}
