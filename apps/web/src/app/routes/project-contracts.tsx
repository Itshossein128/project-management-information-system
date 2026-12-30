import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Building2, Clock3, FileText, HardHat, Plus, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import {
  ProjectProvider,
  usePermission,
  useProject,
} from "@/app/contexts/project-context";
import {
  CONTRACT_TYPE_LABELS,
  fetchContracts,
  fetchIPCs,
  formatFaAmount,
  IPC_STATUS_LABELS,
} from "@/app/lib/api/contracts";
import { PATHS } from "@/app/routeVars";
import { ReceivablesPanel } from "@/components/contracts/ReceivablesPanel";
import { EmptyState } from "@/components/layout/empty-state";
import {
  Breadcrumb,
  LoadingSkeleton,
  PageHeader,
} from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { KPICard } from "@/components/progress/KPICard";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { Badge } from "@/components/ui/badge";
import { CodeBadge } from "@/components/ui/code-badge";
import { Button } from "@/components/ui/sprint-button";

type Tab = "contracts" | "ipcs" | "receivables";

function ContractsContent() {
  const { t } = useTranslation();

  const { projectId, project, isLoading } = useProject();
  const { has } = usePermission(projectId);
  const canView = has("view_contracts");
  const canEdit = has("edit_contracts");
  const canViewIpcs = has("view_ipcs");
  const [tab, setTab] = useState<Tab>("contracts");

  const {
    data: contracts,
    isLoading: cloading,
    isError: cError,
    refetch: refetchContracts,
  } = useQuery({
    queryKey: ["contracts", projectId],
    queryFn: () => fetchContracts(projectId),
    enabled: canView,
  });

  const {
    data: ipcs,
    isLoading: iloading,
    isError: iError,
    refetch: refetchIpcs,
  } = useQuery({
    queryKey: ["ipcs", projectId],
    queryFn: () => fetchIPCs(projectId),
    enabled: canViewIpcs && tab === "ipcs",
  });

  const { startTour } = useProductTour({
    tourId: "project-contracts",
    steps: [
      {
        element: '[data-tour="contracts-kpi-grid"]',
        popover: {
          title: t("tour.projectContracts.kpiTitle", {
            defaultValue: "خلاصه مالی قراردادها",
          }),
          description: t("tour.projectContracts.kpiDesc", {
            defaultValue:
              "مجموع مبالغ قراردادهای اصلی، پیمانکاران فرعی، تعداد IPCهای معوق و ضمانت‌نامه‌های در شرف انقضا را مشاهده کنید.",
          }),
          side: "bottom",
        },
      },
      {
        element: '[data-tour="contracts-tabs"]',
        popover: {
          title: t("tour.projectContracts.tabsTitle", {
            defaultValue: "تب‌های مدیریت پیمان",
          }),
          description: t("tour.projectContracts.tabsDesc", {
            defaultValue:
              "بین فهرست قراردادها، صورت‌وضعیت‌های کارکرد (IPC) و مطالبات/دریافتی‌های معوق جابه‌جا شوید.",
          }),
          side: "bottom",
        },
      },
      {
        element: '[data-tour="contracts-table"]',
        popover: {
          title: t("tour.projectContracts.tableTitle", {
            defaultValue: "فهرست قراردادها و صورت‌وضعیت‌ها",
          }),
          description: t("tour.projectContracts.tableDesc", {
            defaultValue:
              "مشخصات طرف مقابل، نوع قرارداد، مبالغ و وضعیت تایید صورت‌وضعیت‌ها را پیگیری نموده و وارد جزئیات شوید.",
          }),
          side: "top",
        },
      },
      {
        element: '[data-tour="contracts-receivables"]',
        popover: {
          title: t("tour.projectContracts.receivablesTitle", {
            defaultValue: "مطالبات و دریافتی‌ها",
          }),
          description: t("tour.projectContracts.receivablesDesc", {
            defaultValue:
              "وضعیت مطالبات سررسیدشده و در شرف سررسید را مشاهده نموده و وصولی‌های مربوطه را ثبت کنید.",
          }),
          side: "top",
        },
      },
    ],
  });

  if (isLoading) return <LoadingSkeleton rows={8} />;
  if (!project) {
    return <EmptyState title={t("common.projectNotFound")} />;
  }
  if (!canView) {
    return (
      <EmptyState
        title={t("common.accessDenied")}
        description='برای مشاهده قراردادها به مجوز مربوطه نیاز است.'
      />
    );
  }

  const rows = contracts?.results ?? [];
  const ipcRows = ipcs?.results ?? [];
  const overdueIpcs = ipcRows.filter((i) => i.days_overdue != null).length;
  const mainTotal = rows
    .filter((c) => c.contract_type === "main")
    .reduce((s, c) => s + c.effective_amount, 0);
  const subTotal = rows
    .filter((c) => c.contract_type === "subcontract")
    .reduce((s, c) => s + c.effective_amount, 0);

  const newContractHref = `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_CONTRACTS}/${PATHS.PROJECT_NEW}`;

  return (
    <div className='space-y-6'>
      <PageHeader
        accent="brand"
        icon={<FileText />}
        title={t("pages.contracts.title")}
        subtitle={project.project_name}
        actions={
          <div className='flex items-center gap-2'>
            <ProductTourButton onClick={startTour} />
            {canEdit ? (
              <Link to={newContractHref}>
                <Button variant='primary'>
                  <Plus className='size-4' aria-hidden='true' />
                  قرارداد جدید
                </Button>
              </Link>
            ) : null}
          </div>
        }
      />

      <div
        className='grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4'
        data-testid='contracts-kpi-grid'
        data-tour='contracts-kpi-grid'
      >
        <KPICard
          tone='brand'
          icon={<Building2 />}
          title='قرارداد اصلی'
          value={formatFaAmount(mainTotal)}
        />
        <KPICard
          tone='info'
          icon={<HardHat />}
          title='پیمانکاران فرعی'
          value={formatFaAmount(subTotal)}
        />
        <KPICard
          tone={overdueIpcs > 0 ? "danger" : "success"}
          icon={<Clock3 />}
          title='IPC معوق'
          value={String(overdueIpcs)}
          trend={
            overdueIpcs > 0
              ? { label: "نیازمند پیگیری", positive: false }
              : { label: "بدون معوقه", positive: true }
          }
        />
        <KPICard
          tone={rows.some((c) => c.guarantee_expiry_alert) ? "warning" : "brand"}
          icon={<ShieldAlert />}
          title='ضمانت‌نامه در شرف انقضا'
          value={String(rows.filter((c) => c.guarantee_expiry_alert).length)}
        />
      </div>

      <div
        className='inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-border/70 bg-muted/75 p-1 shadow-[var(--shadow-inset)]'
        role='tablist'
        aria-label='بخش‌های قرارداد'
        data-testid='contracts-tabs'
        data-tour='contracts-tabs'
      >
        <Button
          role='tab'
          size='sm'
          aria-selected={tab === "contracts"}
          variant={tab === "contracts" ? "primary" : "ghost"}
          onClick={() => setTab("contracts")}
        >
          قراردادها
        </Button>
        <Button
          role='tab'
          size='sm'
          aria-selected={tab === "ipcs"}
          variant={tab === "ipcs" ? "primary" : "ghost"}
          onClick={() => setTab("ipcs")}
        >
          صدور موقت
        </Button>
        <Button
          role='tab'
          size='sm'
          aria-selected={tab === "receivables"}
          variant={tab === "receivables" ? "primary" : "ghost"}
          onClick={() => setTab("receivables")}
        >
          {t("pages.contracts.receivablesTab")}
        </Button>
      </div>

      {tab === "contracts" ? (
        cloading ? (
          <LoadingSkeleton rows={6} />
        ) : cError ? (
          <QueryErrorState onRetry={() => void refetchContracts()} />
        ) : rows.length === 0 ? (
          <EmptyState
            variant='blueprint'
            icon={<FileText />}
            title='قراردادی ثبت نشده'
            description='اولین قرارداد پروژه را ایجاد کنید.'
            action={
              canEdit ? (
                <Link to={newContractHref}>
                  <Button variant='primary'>قرارداد جدید</Button>
                </Link>
              ) : null
            }
          />
        ) : (
          <div
            className='velora-surface overflow-x-auto'
            role='tabpanel'
            data-testid='contracts-table'
            data-tour='contracts-table'
          >
            <table className='w-full text-sm tabular-nums'>
              <thead className='border-b border-border/80 bg-muted/60 text-xs font-semibold text-muted-foreground'>
                <tr>
                  {["شماره", "طرف مقابل", "نوع", "مبلغ", "وضعیت", "عملیات"].map(
                    (h) => (
                      <th key={h} className='px-4 py-3 text-start'>
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className='divide-y divide-border/60'>
                {rows.map((c) => (
                  <tr key={c.id} className='transition-colors hover:bg-muted/40'>
                    <td className='px-4 py-3'>
                      {c.contract_number ? (
                        <CodeBadge code={c.contract_number} variant='brand' size='xs' />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className='px-4 py-3 font-medium text-foreground'>{c.counterparty}</td>
                    <td className='px-4 py-3 text-muted-foreground'>
                      {CONTRACT_TYPE_LABELS[c.contract_type] ?? c.contract_type}
                    </td>
                    <td className='px-4 py-3 font-semibold'>
                      <bdi dir='ltr'>{formatFaAmount(c.effective_amount)}</bdi>
                    </td>
                    <td className='px-4 py-3'>
                      <Badge
                        size='sm'
                        variant={
                          c.status === "active"
                            ? "success"
                            : c.status === "terminated"
                              ? "danger"
                              : "neutral"
                        }
                        label={c.status}
                      />
                    </td>
                    <td className='px-4 py-3'>
                      <Link
                        className='font-medium text-primary underline-offset-4 hover:underline'
                        to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_CONTRACTS}/${c.id}`}
                      >
                        جزئیات
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {tab === "ipcs" ? (
        !canViewIpcs ? (
          <EmptyState
            title={t("common.accessDenied")}
            description='برای مشاهده صورت‌وضعیت‌ها به مجوز مربوطه نیاز است.'
          />
        ) : iloading ? (
          <LoadingSkeleton rows={6} />
        ) : iError ? (
          <QueryErrorState onRetry={() => void refetchIpcs()} />
        ) : ipcRows.length === 0 ? (
          <EmptyState
            icon={<FileText />}
            title='صورت‌وضعیتی ثبت نشده'
            description='صورت‌وضعیت‌ها پس از ثبت روی قراردادها اینجا نمایش داده می‌شوند.'
          />
        ) : (
          <div
            className='overflow-x-auto rounded-lg border'
            role='tabpanel'
            data-testid='contracts-table'
            data-tour='contracts-table'
          >
            <table className='w-full text-sm'>
              <thead className='bg-muted/50'>
                <tr>
                  {["شماره", "قرارداد", "ناخالص", "خالص", "وضعیت", "تأخیر"].map(
                    (h) => (
                      <th key={h} className='px-3 py-2 text-start'>
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {ipcRows.map((i) => (
                  <tr key={i.id} className='border-t'>
                    <td className='px-3 py-2'>
                      <Link
                        className='text-primary underline'
                        to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_IPCS}/${i.id}`}
                      >
                        {i.ipc_number}
                      </Link>
                    </td>
                    <td className='px-3 py-2'>{i.contract_number}</td>
                    <td className='px-3 py-2'>
                      {formatFaAmount(i.gross_amount)}
                    </td>
                    <td className='px-3 py-2'>
                      {formatFaAmount(i.net_amount ?? 0)}
                    </td>
                    <td className='px-3 py-2'>
                      {IPC_STATUS_LABELS[i.status] ?? i.status}
                    </td>
                    <td className='px-3 py-2'>
                      {i.days_overdue != null ? (
                        <span className='rounded bg-danger-100 px-2 py-0.5 text-danger-800'>
                          {i.days_overdue} روز
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {tab === "receivables" ? (
        canView ? (
          <div data-testid='contracts-receivables' data-tour='contracts-receivables'>
            <ReceivablesPanel projectId={projectId} />
          </div>
        ) : (
          <EmptyState title={t("common.accessDenied")} />
        )
      ) : null}
    </div>
  );
}

export default function ProjectContractsPage() {
  const { t, i18n } = useTranslation();
  const { projectId } = useParams();
  return (
    <ProjectProvider projectId={projectId!}>
      <main className='page-main page-shell mx-auto  px-4 py-8'>
        <Breadcrumb
          items={[
            { label: "پروژه‌ها", href: `/${PATHS.PROJECT}` },
            { label: "قراردادها" },
          ]}
        />
        <ContractsContent />
      </main>
    </ProjectProvider>
  );
}
