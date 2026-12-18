import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useAuth } from "@/app/contexts/auth-context";
import { ProjectProvider, usePermission, useProject } from "@/app/contexts/project-context";
import {
  createSubcontractor,
  exportSubcontractorList,
  fetchSubcontractors,
  formatFaAmount,
  formatScore,
  scoreColor,
} from "@/app/lib/api/subcontractors";
import { PATHS } from "@/app/routeVars";
import { Checkbox, Field, Input, Select } from "@/components/form";
import { EmptyState } from "@/components/layout/empty-state";
import { LoadingSkeleton, PageHeader } from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { RiskBadgeTooltip } from "@/components/subcontractors/RiskBadgeTooltip";
import {
  NO_CONTRACT,
  SubcontractorForm,
  contractOptionsKey,
  contractPayload,
  isInvalidSubcontractorContract,
  type SubcontractorFormValue,
} from "@/components/subcontractors/SubcontractorForm";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/sprint-button";
import { useToast } from "@/components/ui/toast";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildProjectSubcontractorsTour } from "@/components/tour/completed-tours";

const emptyForm = (): SubcontractorFormValue => ({
  company_name: "",
  discipline: "",
  responsible_person: "",
  phone: "",
  contract: NO_CONTRACT,
  status: "active",
});

function SubcontractorsContent() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { projectId, project, isLoading } = useProject();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const tourSteps = useMemo(() => buildProjectSubcontractorsTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "project-subcontractors",
    steps: tourSteps,
    autoStart: false,
  });
  const { has, effective } = usePermission(projectId);
  const canView = has("view_contracts");
  const canEdit = effective.edit_contracts === true;
  const canContacts = effective.view_sensitive_contacts === true;
  const canCosts = effective.view_costs === true;
  const canEval = effective.view_subcontractor_evaluations === true;
  const canExport = effective.view_contracts === true && effective.export_subcontractors === true;

  const [statusFilter, setStatusFilter] = useState("");
  const [riskOnly, setRiskOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [downloading, setDownloading] = useState(false);

  const params: Record<string, string> = {};
  if (statusFilter) params.status = statusFilter;
  if (riskOnly) params.risk_only = "true";
  if (query.trim()) params.q = query.trim();

  const {
    data,
    isLoading: loading,
    isFetching,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["subcontractors", projectId, user?.id, canContacts, canCosts, canEval, params],
    queryFn: ({ signal }) => fetchSubcontractors(projectId, params, signal),
    enabled: canView,
  });

  const createMut = useMutation({
    mutationFn: () => {
      const contract = contractPayload(form.contract);
      const body: Record<string, unknown> = {
        company_name: form.company_name,
        discipline: form.discipline,
        status: form.status,
        contract,
      };
      if (canContacts) {
        body.responsible_person = form.responsible_person;
        body.phone = form.phone;
      }
      return createSubcontractor(projectId, body);
    },
    onSuccess: (row) => {
      toast.success(t("pages.subcontractors.saved"));
      setDrawerOpen(false);
      setForm(emptyForm());
      void qc.invalidateQueries({ queryKey: ["subcontractors", projectId] });
      navigate(`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_SUBCONTRACTORS}/${row.id}`);
    },
    onError: (error: Error) => {
      if (isInvalidSubcontractorContract(error)) {
        void qc.invalidateQueries({ queryKey: contractOptionsKey(projectId) });
      } else {
        toast.error(error.message);
      }
    },
  });

  const contractRejected = isInvalidSubcontractorContract(createMut.error);

  const download = async () => {
    if (!canExport || isFetching || isError || !data) return;
    setDownloading(true);
    try {
      await exportSubcontractorList(projectId, params);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("pages.subcontractors.downloadError"));
    } finally {
      setDownloading(false);
    }
  };

  if (isLoading) return <LoadingSkeleton rows={8} />;
  if (!project) {
    return <EmptyState title={t("common.projectNotFound")} />;
  }
  if (!canView) {
    return <EmptyState title={t("common.accessDenied")} description={t("pages.subcontractors.loadError")} />;
  }

  const rows = data?.results ?? [];
  const count = data?.count ?? rows.length;
  const atRisk = rows.filter((r) => r.risk_flag).length;
  const active = rows.filter((r) => r.status === "active").length;
  const suspended = rows.filter((r) => r.status === "suspended").length;
  const filtersActive = Boolean(statusFilter || riskOnly || query.trim());

  return (
    <div className="space-y-6">
      <div data-tour="subcontractors-header">
        <PageHeader
          title={t("pages.subcontractors.title")}
          subtitle={project.project_name}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <ProductTourButton onClick={startTour} />
              {canExport ? (
                <Button
                  variant="secondary"
                  data-testid="export-subcontractor-list"
                  disabled={isFetching || isError || downloading || !data}
                  onClick={() => void download()}
                >
                  {t("pages.subcontractors.exportList")}
                </Button>
              ) : null}
              {canEdit ? (
                <Button
                  variant="primary"
                  onClick={() => {
                    createMut.reset();
                    setForm(emptyForm());
                    setDrawerOpen(true);
                  }}
                >
                  {t("pages.subcontractors.add")}
                </Button>
              ) : null}
            </div>
          }
        />
      </div>

      {atRisk > 0 ? (
        <div className="rounded-lg border border-warning-300 bg-warning-50 p-4 text-warning-900">
          <button type="button" className="underline" onClick={() => setRiskOnly(true)}>
            {t("pages.subcontractors.atRisk")} ({atRisk})
          </button>
        </div>
      ) : null}

      <div data-tour="subcontractors-kpi" className="grid gap-4 md:grid-cols-4">
        <div className="rounded-lg border p-4"><p className="text-sm text-muted-foreground">{t("pages.subcontractors.resultCount", { count })}</p><p className="text-xl font-semibold" data-testid="subcontractor-count">{data ? count : "—"}</p></div>
        <div className="rounded-lg border p-4"><p className="text-sm text-muted-foreground">{t("pages.subcontractors.statusActive")}</p><p className="text-xl font-semibold text-success-600">{active}</p></div>
        <div className="rounded-lg border p-4"><p className="text-sm text-muted-foreground">{t("pages.subcontractors.atRisk")}</p><p className="text-xl font-semibold text-danger-600">{atRisk}</p></div>
        <div className="rounded-lg border p-4"><p className="text-sm text-muted-foreground">{t("pages.subcontractors.statusSuspended")}</p><p className="text-xl font-semibold text-warning-600">{suspended}</p></div>
      </div>

      <div data-tour="subcontractors-filters" className="flex flex-wrap items-end gap-3">
        <Field name="q" label={t("pages.subcontractors.search")} htmlFor="subcontractor-search" helpText={canContacts ? t("pages.subcontractors.searchCompanyOrContact") : t("pages.subcontractors.searchCompany")}>
          {() => (
            <Input
              id="subcontractor-search"
              name="q"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
        </Field>
        <Select
          name="status_filter"
          label={t("pages.subcontractors.status")}
          value={statusFilter || "all"}
          onChange={(e) => setStatusFilter(e.target.value === "all" ? "" : e.target.value)}
          options={[
            { value: "all", label: t("pages.subcontractors.statusAll") },
            { value: "active", label: t("pages.subcontractors.statusActive") },
            { value: "suspended", label: t("pages.subcontractors.statusSuspended") },
            { value: "completed", label: t("pages.subcontractors.statusCompleted") },
            { value: "terminated", label: t("pages.subcontractors.statusTerminated") },
          ]}
          fieldClassName="min-w-[10rem]"
        />
        <Checkbox
          name="risk_only"
          label={t("pages.subcontractors.riskOnly")}
          checked={riskOnly}
          onChange={(e) => setRiskOnly(e.target.checked)}
        />
        {filtersActive ? (
          <Button
            variant="secondary"
            onClick={() => {
              setQuery("");
              setStatusFilter("");
              setRiskOnly(false);
            }}
          >
            {t("pages.subcontractors.clearFilters")}
          </Button>
        ) : null}
      </div>

      <div data-tour="subcontractors-table">
      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : isError ? (
        <QueryErrorState onRetry={() => void refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={filtersActive ? t("pages.subcontractors.noResults") : t("pages.subcontractors.empty")}
          action={
            canEdit && !filtersActive ? (
              <Button
                variant="primary"
                onClick={() => {
                  createMut.reset();
                  setForm(emptyForm());
                  setDrawerOpen(true);
                }}
              >
                {t("pages.subcontractors.add")}
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm" data-testid="subcontractor-table">
            <thead className="bg-muted/50">
              <tr>
                <th className="px-3 py-2 text-start">{t("pages.subcontractors.companyName")}</th>
                <th className="px-3 py-2 text-start">{t("pages.subcontractors.discipline")}</th>
                <th className="px-3 py-2 text-start">{t("pages.subcontractors.status")}</th>
                {canEval ? <th className="px-3 py-2 text-start">{t("pages.subcontractors.latestScore")}</th> : null}
                {canCosts ? <th className="px-3 py-2 text-start">{t("pages.subcontractors.outstanding")}</th> : null}
                <th className="px-3 py-2 text-start">{t("pages.subcontractors.atRisk")}</th>
                <th className="px-3 py-2 text-start">{t("pages.subcontractors.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.id}
                  data-testid={`subcontractor-row-${row.id}`}
                  className="cursor-pointer border-t hover:bg-muted/30"
                  onClick={() => navigate(`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_SUBCONTRACTORS}/${row.id}`)}
                >
                  <td className="px-3 py-2 font-medium">{row.company_name}</td>
                  <td className="px-3 py-2">{row.discipline || "—"}</td>
                  <td className="px-3 py-2">{t(`pages.subcontractors.status${row.status[0]?.toUpperCase()}${row.status.slice(1)}`, row.status)}</td>
                  {canEval ? (
                    <td className={`px-3 py-2 font-medium ${scoreColor(row.latest_score)}`}>
                      {formatScore(row.latest_score)}
                    </td>
                  ) : null}
                  {canCosts ? (
                    <td className="px-3 py-2">{formatFaAmount(row.financial_summary?.outstanding, i18n.language)}</td>
                  ) : null}
                  <td className="px-3 py-2">
                    <RiskBadgeTooltip riskFlag={row.risk_flag} reasons={row.risk_reasons} />
                  </td>
                  <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                    <Link
                      to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_SUBCONTRACTORS}/${row.id}`}
                      className="text-primary underline"
                    >
                      {canEdit ? t("pages.subcontractors.edit") : t("pages.subcontractors.viewRecord")}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </div>

      <Drawer
        isOpen={drawerOpen}
        onClose={() => {
          createMut.reset();
          setDrawerOpen(false);
        }}
        title={t("pages.subcontractors.add")}
        footer={
          <Button
            variant="primary"
            loading={createMut.isPending}
            onClick={() => createMut.mutate()}
            disabled={createMut.isPending || contractRejected || !form.company_name.trim()}
          >
            {t("pages.subcontractors.save")}
          </Button>
        }
      >
        <SubcontractorForm
          projectId={projectId}
          value={form}
          onChange={(next) => {
            if (contractRejected && next.contract !== form.contract) createMut.reset();
            setForm(next);
          }}
          contractRejected={contractRejected}
          mode="create"
          showContacts={canContacts}
          idPrefix="sub-create"
        />
      </Drawer>
    </div>
  );
}

export default function ProjectSubcontractorsPage() {
  const { projectId = "" } = useParams();
  return (
    <ProjectProvider projectId={projectId}>
      <SubcontractorsContent />
    </ProjectProvider>
  );
}
