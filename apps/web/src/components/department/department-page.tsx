import {
  useDepartmentActivityRecordsQuery,
  isUnitReportEditable,
} from "@/app/hooks/queries";
import type {
  DepartmentActivityRecord,
  DepartmentSlug,
} from "@/app/lib/api-types";
import { departmentUsesUnit, isWarehouseDepartment } from "@/app/lib/api-types";
import { apiBlob, apiUploadFile } from "@/app/lib/api-client";
import type { CanonicalUnit, UnitReport } from "@/app/lib/api/unit-reports";
import {
  Button,
  ContractorSelect,
  Input,
} from "@/components/form";
import { JalaliDatePicker } from "@/components/form/JalaliDatePicker";
import {
  JalaliDateRangePicker,
  type DateRangeValue,
} from "@/components/form/JalaliDateRangePicker";
import { Modal } from "@/components/overlay/modal";
import { DataTable, useGridState } from "@/components/grid";
import { DepartmentActivityRecordModal } from "@/components/department/department-activity-record-modal";
import { UnitDailyReportPanel } from "@/components/department/unit-daily-report-panel";
import {
  DEPT_VISUAL_META,
  SpecialtyUnitsQuickBar,
} from "@/components/department/specialty-units-quick-bar";
import { getDepartmentTourSteps } from "@/components/department/tours";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { BUSINESS_DEPARTMENTS, findDepartmentBySlug } from "@/config/business-departments.config";
import { usePermission } from "@/app/contexts/project-context";
import { ArrowRight, Filter } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { useAuth } from "~/contexts/auth-context";
import { apiJson } from "~/lib/api-client";
import { queryKeys } from "~/lib/react-query-keys";
import { PATHS } from "~/routeVars";

const DEPARTMENT_ACTIVITY_RECORDS_PATH = "department-activity-records";

interface BusinessDetail {
  id: number;
  name: string;
  slug: string;
}

export interface DepartmentPageProps {
  /** Route slug segment, e.g. `PATHS.BUSINESS_DEPT.BUILDINGS`. */
  slug: string;
}

function formatQuantityNumber(val: string | number | null | undefined): string {
  if (val === null || val === undefined || val === "") return "—";
  const num = Number(val);
  if (isNaN(num)) return String(val);
  return num.toLocaleString("fa-IR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  });
}

export function DepartmentPage({ slug }: DepartmentPageProps) {
  const { t, i18n } = useTranslation();
  const { businessId } = useParams();
  const [searchParams] = useSearchParams();
  const reportVersion = searchParams.get("reportVersion");
  const navigate = useNavigate();
  const { isAuthenticated, isLoading } = useAuth();
  const { has, isReady: permissionsReady } = usePermission(businessId ?? "");
  const [business, setBusiness] = useState<BusinessDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [currentReport, setCurrentReport] = useState<UnitReport | null>(null);

  const dept = findDepartmentBySlug(slug);
  const department = slug as DepartmentSlug;
  const showsUnit = departmentUsesUnit(department);
  const isWarehouse = isWarehouseDepartment(department);
  const canViewDailyReports = has("view_reports");
  const canViewCurrentUnit =
    canViewDailyReports ||
    has(`view_unit_${department}`) ||
    has(`edit_unit_${department}`);
  const canEditCurrentUnit =
    has("edit_reports") || has(`edit_unit_${department}`);
  const visibleUnitSlugs = useMemo(
    () =>
      BUSINESS_DEPARTMENTS.filter(
        (item) =>
          has("view_reports") ||
          has(`view_unit_${item.slug}`) ||
          has(`edit_unit_${item.slug}`),
      ).map((item) => item.slug),
    [has],
  );

  const isFa = (i18n.language || "fa").startsWith("fa");
  const departmentTourSteps = useMemo(
    () => getDepartmentTourSteps(department, { isFa, t }),
    [department, isFa, t],
  );
  const { startTour: startDepartmentTour } = useProductTour({
    tourId: `department-${department}`,
    steps: departmentTourSteps,
    autoStart: true,
  });

  const grid = useGridState({ initialPageIndex: 0, initialPageSize: 20 });

  const urlDate = searchParams.get("date") ?? "";
  const [dateRange, setDateRange] = useState<DateRangeValue>({
    from: urlDate,
    to: urlDate,
  });

  useEffect(() => {
    if (urlDate) {
      setDateRange({ from: urlDate, to: urlDate });
    }
  }, [urlDate]);

  const canMutateRows = canEditCurrentUnit && isUnitReportEditable(currentReport);
  const [locationFilter, setLocationFilter] = useState("");
  const [activityFilter, setActivityFilter] = useState("");
  const [contractorFilter, setContractorFilter] = useState("");
  const [unitFilter, setUnitFilter] = useState("");
  const [materialTypeFilter, setMaterialTypeFilter] = useState("");
  const [consumptionLocationFilter, setConsumptionLocationFilter] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const activeLogFilterCount = [
    dateRange.from || dateRange.to,
    !isWarehouse && locationFilter.trim(),
    !isWarehouse && activityFilter.trim(),
    !isWarehouse && contractorFilter.trim(),
    showsUnit && unitFilter.trim(),
    isWarehouse && materialTypeFilter.trim(),
    isWarehouse && consumptionLocationFilter.trim(),
    isWarehouse && supplierFilter.trim(),
  ].filter(Boolean).length;

  const ordering = grid.query.sorting[0]
    ? `${grid.query.sorting[0].desc ? "-" : ""}${grid.query.sorting[0].id}`
    : undefined;

  const activityQuery = useDepartmentActivityRecordsQuery(
    businessId ?? "",
    {
      department,
      page: grid.query.pagination.pageIndex + 1,
      page_size: grid.query.pagination.pageSize,
      search: grid.debouncedSearch?.trim() ? grid.debouncedSearch.trim() : undefined,
      ordering,
      date_from: dateRange.from || undefined,
      date_to: dateRange.to || undefined,
      location:
        !isWarehouse && locationFilter.trim() ? locationFilter.trim() : undefined,
      activity_description:
        !isWarehouse && activityFilter.trim() ? activityFilter.trim() : undefined,
      contractor_ref:
        !isWarehouse && contractorFilter.trim()
          ? contractorFilter.trim()
          : undefined,
      unit: showsUnit && unitFilter.trim() ? unitFilter.trim() : undefined,
      material_type:
        isWarehouse && materialTypeFilter.trim()
          ? materialTypeFilter.trim()
          : undefined,
      consumption_location:
        isWarehouse && consumptionLocationFilter.trim()
          ? consumptionLocationFilter.trim()
          : undefined,
      supplier:
        isWarehouse && supplierFilter.trim() ? supplierFilter.trim() : undefined,
    },
    isAuthenticated && Boolean(businessId) && !reportVersion,
  );

  const rows = activityQuery.data?.results ?? [];
  const count = activityQuery.data?.count ?? 0;
  const listError =
    activityQuery.error instanceof Error ? activityQuery.error.message : null;

  const [createOpen, setCreateOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [reporting, setReporting] = useState<"daily" | "weekly" | null>(null);
  const [dailyModalOpen, setDailyModalOpen] = useState(false);
  const [dailyDate, setDailyDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [weeklyModalOpen, setWeeklyModalOpen] = useState(false);
  const [weeklyStart, setWeeklyStart] = useState(() => {
    const d = new Date();
    const day = d.getDay();
    const diff = (day + 1) % 7;
    d.setDate(d.getDate() - diff);
    return d.toISOString().slice(0, 10);
  });
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  const activityExportParams = useMemo(() => {
    const sp = new URLSearchParams();
    sp.set("department", department);
    if (dateRange.from) sp.set("date_from", dateRange.from);
    if (dateRange.to) sp.set("date_to", dateRange.to);
    if (!isWarehouse && locationFilter.trim()) sp.set("location", locationFilter.trim());
    if (!isWarehouse && activityFilter.trim())
      sp.set("activity_description", activityFilter.trim());
    if (!isWarehouse && contractorFilter.trim())
      sp.set("contractor_ref", contractorFilter.trim());
    if (showsUnit && unitFilter.trim()) sp.set("unit", unitFilter.trim());
    if (isWarehouse && materialTypeFilter.trim())
      sp.set("material_type", materialTypeFilter.trim());
    if (isWarehouse && consumptionLocationFilter.trim())
      sp.set("consumption_location", consumptionLocationFilter.trim());
    if (isWarehouse && supplierFilter.trim())
      sp.set("supplier", supplierFilter.trim());
    if (grid.debouncedSearch?.trim()) sp.set("search", grid.debouncedSearch.trim());
    if (ordering) sp.set("ordering", ordering);
    return sp;
  }, [
    department,
    dateRange.from,
    dateRange.to,
    isWarehouse,
    locationFilter,
    activityFilter,
    contractorFilter,
    showsUnit,
    unitFilter,
    materialTypeFilter,
    consumptionLocationFilter,
    supplierFilter,
    grid.debouncedSearch,
    ordering,
  ]);

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleExportExcel = async () => {
    if (!businessId) return;
    setExporting(true);
    setActionMessage(null);
    try {
      const blob = await apiBlob(
        `/${PATHS.API_PROJECTS}/${businessId}/${DEPARTMENT_ACTIVITY_RECORDS_PATH}/export/?${activityExportParams.toString()}`,
      );
      downloadBlob(blob, `${department}_activity_export.xlsx`);
    } catch (e) {
      setActionMessage(
        e instanceof Error ? e.message : t("businessDepartment.activityLog.exportFailed"),
      );
    } finally {
      setExporting(false);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !businessId) return;
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      setActionMessage(t("businessDepartment.activityLog.importFailed"));
      return;
    }
    setImporting(true);
    setActionMessage(null);
    try {
      const result = await apiUploadFile<{
        created: number;
        detail?: string;
        errors?: { row: number; errors: Record<string, string> }[];
      }>(
        `/${PATHS.API_PROJECTS}/${businessId}/${DEPARTMENT_ACTIVITY_RECORDS_PATH}/import/?department=${department}`,
        file,
      );
      setActionMessage(
        result.detail ||
          t("businessDepartment.activityLog.importSuccess", {
            count: result.created,
          }),
      );
      if (result.created > 0) {
        grid.resetPage();
        void queryClient.invalidateQueries({
          queryKey: queryKeys.departmentActivityRecords(businessId, department),
        });
      }
    } catch (err: unknown) {
      let message = t("businessDepartment.activityLog.importFailed");
      if (typeof err === "object" && err !== null) {
        const errorObj = err as {
          response?: { data?: { detail?: string; error?: string } };
          message?: string;
        };
        message =
          errorObj.response?.data?.detail ||
          errorObj.response?.data?.error ||
          errorObj.message ||
          message;
      }
      setActionMessage(message);
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadDailyReport = async () => {
    if (!businessId) return;
    setReporting("daily");
    setActionMessage(null);
    try {
      const blob = await apiBlob(
        `/${PATHS.API_PROJECTS}/${businessId}/${DEPARTMENT_ACTIVITY_RECORDS_PATH}/reports/daily/?department=${department}&date=${dailyDate}`,
      );
      downloadBlob(blob, `${department}_daily_report_${dailyDate}.xlsx`);
      setDailyModalOpen(false);
    } catch (e) {
      setActionMessage(
        e instanceof Error ? e.message : t("businessDepartment.activityLog.reportFailed"),
      );
    } finally {
      setReporting(null);
    }
  };

  const handleDownloadWeeklyReport = async () => {
    if (!businessId) return;
    setReporting("weekly");
    setActionMessage(null);
    try {
      const blob = await apiBlob(
        `/${PATHS.API_PROJECTS}/${businessId}/${DEPARTMENT_ACTIVITY_RECORDS_PATH}/reports/weekly/?department=${department}&week_start=${weeklyStart}`,
      );
      downloadBlob(blob, `${department}_weekly_report_${weeklyStart}.xlsx`);
      setWeeklyModalOpen(false);
    } catch (e) {
      setActionMessage(
        e instanceof Error ? e.message : t("businessDepartment.activityLog.reportFailed"),
      );
    } finally {
      setReporting(null);
    }
  };

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      navigate("/login", { replace: true });
    }
  }, [isLoading, isAuthenticated, navigate]);

  useEffect(() => {
    if (!isAuthenticated || !businessId) return;
    apiJson<BusinessDetail>(`/${PATHS.API_PROJECTS}/${businessId}/`)
      .then((b) => {
        setBusiness(b);
        setError(null);
      })
      .catch((e) =>
        setError(e instanceof Error ? e.message : "Failed to load"),
      );
  }, [isAuthenticated, businessId]);

  if (isLoading || !isAuthenticated) return null;

  const deptTitle = dept?.labelI18nKey
    ? t(dept.labelI18nKey)
    : slug;

  const columns = useMemo<ColumnDef<DepartmentActivityRecord>[]>(() => {
    if (isWarehouse) {
      return [
        {
          id: "date",
          header: t("businessDepartment.activityLog.columns.date"),
          accessorKey: "date",
          cell: ({ row }) => (
            <span id={`text-departmentActivityDate-${row.index}`}>
              {row.original.date || "—"}
            </span>
          ),
        },
        {
          id: "material_type",
          header: t("businessDepartment.activityLog.columns.materialType"),
          accessorKey: "material_type",
          cell: ({ row }) => (
            <span id={`text-departmentActivityMaterialType-${row.index}`}>
              {row.original.material_type || "—"}
            </span>
          ),
        },
        {
          id: "quantity_in",
          header: t("businessDepartment.activityLog.columns.quantityIn"),
          accessorKey: "quantity_in",
          cell: ({ row }) => (
            <span id={`text-departmentActivityQuantityIn-${row.index}`}>
              {formatQuantityNumber(row.original.quantity_in)}
            </span>
          ),
        },
        {
          id: "unit",
          header: t("businessDepartment.activityLog.columns.unit"),
          accessorKey: "unit",
          cell: ({ row }) => (
            <span id={`text-departmentActivityUnit-${row.index}`}>
              {row.original.unit || "—"}
            </span>
          ),
        },
        {
          id: "quantity_out",
          header: t("businessDepartment.activityLog.columns.quantityOut"),
          accessorKey: "quantity_out",
          cell: ({ row }) => (
            <span id={`text-departmentActivityQuantityOut-${row.index}`}>
              {formatQuantityNumber(row.original.quantity_out)}
            </span>
          ),
        },
        {
          id: "consumption_location",
          header: t("businessDepartment.activityLog.columns.consumptionLocation"),
          accessorKey: "consumption_location",
          cell: ({ row }) => (
            <span id={`text-departmentActivityConsumptionLocation-${row.index}`}>
              {row.original.consumption_location || "—"}
            </span>
          ),
        },
        {
          id: "supplier",
          header: t("businessDepartment.activityLog.columns.supplier"),
          accessorKey: "supplier",
          cell: ({ row }) => (
            <span id={`text-departmentActivitySupplier-${row.index}`}>
              {row.original.supplier || "—"}
            </span>
          ),
        },
        {
          id: "description",
          header: t("businessDepartment.activityLog.columns.description"),
          accessorKey: "description",
          enableSorting: false,
          cell: ({ row }) => (
            <span id={`text-departmentActivityDescription-${row.index}`}>
              {row.original.description?.trim() ? row.original.description : "—"}
            </span>
          ),
        },
      ];
    }

    const cols: ColumnDef<DepartmentActivityRecord>[] = [
      {
        id: "date",
        header: t("businessDepartment.activityLog.columns.date"),
        accessorKey: "date",
        cell: ({ row }) => (
          <span id={`text-departmentActivityDate-${row.index}`}>
            {row.original.date || "—"}
          </span>
        ),
      },
      {
        id: "location",
        header: t("businessDepartment.activityLog.columns.location"),
        accessorKey: "location",
        cell: ({ row }) => (
          <span id={`text-departmentActivityLocation-${row.index}`}>
            {row.original.location || "—"}
          </span>
        ),
      },
      {
        id: "activity_description",
        header: t("businessDepartment.activityLog.columns.activityDescription"),
        accessorKey: "activity_description",
        enableSorting: false,
        cell: ({ row }) => (
          <span id={`text-departmentActivityActivityDescription-${row.index}`}>
            {row.original.activity_description || "—"}
          </span>
        ),
      },
      {
        id: "contractor",
        header: t("businessDepartment.activityLog.columns.contractor"),
        accessorKey: "contractor",
        cell: ({ row }) => (
          <span id={`text-departmentActivityContractor-${row.index}`}>
            {row.original.contractor || "—"}
          </span>
        ),
      },
      {
        id: "executed_quantity",
        header: "مقدار اجرا",
        accessorKey: "executed_quantity",
        cell: ({ row }) => (
          <span id={`text-departmentActivityExecutedQuantity-${row.index}`}>
            {row.original.executed_quantity ?? "—"}
          </span>
        ),
      },
    ];

    if (showsUnit) {
      cols.push({
        id: "unit",
        header: t("businessDepartment.activityLog.columns.unit"),
        accessorKey: "unit",
        cell: ({ row }) => (
          <span id={`text-departmentActivityUnit-${row.index}`}>
            {row.original.unit || "—"}
          </span>
        ),
      });
    }

    cols.push({
      id: "description",
      header: t("businessDepartment.activityLog.columns.description"),
      accessorKey: "description",
      enableSorting: false,
      cell: ({ row }) => (
        <span id={`text-departmentActivityDescription-${row.index}`}>
          {row.original.description?.trim() ? row.original.description : "—"}
        </span>
      ),
    });

    return cols;
  }, [isWarehouse, showsUnit, t]);

  return (
    <div className="page-shell" id="container-businessDepartment">
      <DepartmentActivityRecordModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        businessId={businessId ?? ""}
        department={department}
        defaultDate={urlDate || undefined}
      />
      <main
        className="w-full min-w-0 space-y-4 px-3 py-4 sm:space-y-5 sm:px-6 sm:py-5"
        id="container-businessDepartmentMain"
      >
        {(() => {
          const meta = DEPT_VISUAL_META[department] ?? DEPT_VISUAL_META.buildings;
          const DeptIcon = meta.Icon;
          return (
            <header
              data-tour="department-header"
              className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm"
            >
              <div className={`h-1 w-full bg-gradient-to-l ${meta.topBarClass}`} aria-hidden="true" />
              <div className="space-y-3.5 p-3.5 sm:px-6 sm:py-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className={`flex size-10 shrink-0 items-center justify-center rounded-xl border shadow-2xs sm:size-11 sm:rounded-2xl ${meta.accentClass}`}
                      aria-hidden="true"
                    >
                      <DeptIcon className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <Button
                          id="button-backFromDepartmentToBusiness"
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() =>
                            navigate(
                              `/${PATHS.BUSINESS}/${businessId ?? ""}`.replace(/\/+$/, ""),
                            )
                          }
                          className="h-auto gap-1 px-0 py-0 text-xs font-normal text-muted-foreground hover:bg-transparent hover:text-foreground dark:hover:bg-transparent"
                        >
                          <ArrowRight className="size-3.5 rtl:rotate-0 ltr:rotate-180" aria-hidden="true" />
                          <span id="text-departmentBusinessName">
                            {business?.name || t("businessDepartment.back")}
                          </span>
                        </Button>
                        <span aria-hidden="true">/</span>
                        <span>{isFa ? "واحدهای تخصصی" : "Specialty Units"}</span>
                      </div>
                      <h1
                        id="text-departmentTitle"
                        className="mt-0.5 truncate text-lg font-bold tracking-tight text-foreground sm:text-xl"
                      >
                        {deptTitle}
                      </h1>
                    </div>
                  </div>
                  {departmentTourSteps.length > 0 && (
                    <div className="flex shrink-0 items-center gap-2" data-tour="department-tour-trigger">
                      <ProductTourButton onClick={startDepartmentTour} />
                    </div>
                  )}
                </div>

                <SpecialtyUnitsQuickBar
                  projectId={businessId ?? ""}
                  activeSlug={department}
                  date={dateRange.from || urlDate || undefined}
                  showDailyReports={canViewDailyReports}
                  visibleSlugs={visibleUnitSlugs}
                />
              </div>
            </header>
          );
        })()}

        {permissionsReady && !canViewCurrentUnit ? (
          <div
            role="alert"
            data-testid="department-access-denied"
            className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive shadow-xs"
          >
            <p className="font-semibold">
              {isFa
                ? "شما اجازه دسترسی به گزارش این واحد تخصصی را ندارید."
                : "You do not have permission to access this specialty unit's reports."}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {isFa
                ? "هر کاربر فقط می‌تواند گزارش واحد تخصصی تخصیص‌داده‌شده به خود را مشاهده یا ثبت کند."
                : "Each member can only view or record reports for their assigned specialty unit."}
            </p>
          </div>
        ) : (
        <div data-tour="department-unit-report">
          <UnitDailyReportPanel
            businessId={businessId ?? ""}
            unit={department as CanonicalUnit}
            reportVersion={reportVersion}
            onReportChange={setCurrentReport}
            onDateChange={(d) => {
              setDateRange({ from: d, to: d });
              grid.resetPage();
            }}
          />
        </div>
        )}

        {error && (
          <p
            id="text-departmentError"
            className="mb-4 text-destructive text-sm"
          >
            {error}
          </p>
        )}
        {listError ? (
          <p
            id="text-departmentActivityListError"
            className="mb-4 text-destructive text-sm"
          >
            {listError}
          </p>
        ) : null}
        {actionMessage ? (
          <p
            id="text-departmentActivityActionMessage"
            className={
              actionMessage.includes("خطا") || actionMessage.includes("نامعتبر")
                ? "mb-4 text-destructive bg-destructive/10 border border-destructive/20 p-3 rounded-md text-sm font-medium"
                : "mb-4 text-success-700 bg-success-50 border border-success-200 dark:text-success-300 dark:bg-success-950/40 dark:border-success-500/40 p-3 rounded-md text-sm font-medium"
            }
          >
            {actionMessage}
          </p>
        ) : null}

        {!reportVersion && <section
          id="container-departmentActivityLog"
          data-tour="department-activity-log"
          className="space-y-4 rounded-2xl border border-border bg-card p-3.5 shadow-sm sm:p-6"
          aria-labelledby="text-departmentActivityLogTitle"
        >
          <div
            id="container-departmentActivityLogHeader"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3"
          >
            <div className="flex items-center gap-2.5">
              <h2 id="text-departmentActivityLogTitle" className="text-base font-semibold tracking-tight sm:text-lg">
                {t("businessDepartment.activityLog.title")}
              </h2>
              <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                {count.toLocaleString(isFa ? "fa-IR" : "en-US")}
              </span>
            </div>
            {activityQuery.isFetching ? (
              <span
                id="text-departmentActivityLogLoading"
                className="text-muted-foreground text-xs"
              >
                {t("common.loading")}
              </span>
            ) : null}
          </div>

          <DataTable
            name="departmentActivityRecords"
            columns={columns}
            data={rows}
            emptyMessage={t("businessDepartment.activityLog.empty")}
            manual
            sorting={grid.query.sorting}
            onSortingChange={(next) => grid.setSorting(next)}
            globalFilter={grid.query.search}
            onGlobalFilterChange={(value) => grid.setSearch(value)}
            pagination={grid.query.pagination}
            onPaginationChange={(next) => grid.setPagination(next)}
            totalCount={count}
            isLoading={activityQuery.isFetching}
            searchPlaceholder={t("businessDepartment.activityLog.searchPlaceholder")}
            toolbarLeftSlot={
              <div className="space-y-2.5">
                <div className="flex items-center justify-between sm:hidden">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-10 gap-2 text-xs"
                    aria-expanded={mobileFiltersOpen}
                    onClick={() => setMobileFiltersOpen((v) => !v)}
                  >
                    <Filter className="size-3.5" aria-hidden="true" />
                    <span>{isFa ? "فیلترهای پیشرفته" : "Filters"}</span>
                    {activeLogFilterCount > 0 ? (
                      <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
                        {activeLogFilterCount.toLocaleString(isFa ? "fa-IR" : "en-US")}
                      </span>
                    ) : null}
                  </Button>
                </div>
                <div
                  id="container-departmentActivityFilters"
                  className={`${
                    mobileFiltersOpen ? "grid" : "hidden sm:grid"
                  } min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] items-start gap-3 [&_input]:h-10 [&_input]:rounded-lg`}
                >
                <div
                  id="container-departmentActivityDateRange"
                  className="min-w-0"
                >
                  <JalaliDateRangePicker
                    name="departmentActivityDateRange"
                    id="input-departmentActivityDateRange"
                    value={dateRange}
                    onChange={(next) => {
                      setDateRange(next);
                      grid.resetPage();
                    }}
                    placeholder={t("businessDepartment.activityLog.filters.dateRange")}
                  />
                </div>

                {isWarehouse ? (
                  <>
                    <Input
                      id="input-departmentActivityFilterMaterialType"
                      name="departmentActivityFilterMaterialType"
                      value={materialTypeFilter}
                      onChange={(e) => {
                        setMaterialTypeFilter(e.target.value);
                        grid.resetPage();
                      }}
                      placeholder={t(
                        "businessDepartment.activityLog.filters.materialType",
                      )}
                    />
                    <Input
                      id="input-departmentActivityFilterConsumptionLocation"
                      name="departmentActivityFilterConsumptionLocation"
                      value={consumptionLocationFilter}
                      onChange={(e) => {
                        setConsumptionLocationFilter(e.target.value);
                        grid.resetPage();
                      }}
                      placeholder={t(
                        "businessDepartment.activityLog.filters.consumptionLocation",
                      )}
                    />
                    <Input
                      id="input-departmentActivityFilterSupplier"
                      name="departmentActivityFilterSupplier"
                      value={supplierFilter}
                      onChange={(e) => {
                        setSupplierFilter(e.target.value);
                        grid.resetPage();
                      }}
                      placeholder={t(
                        "businessDepartment.activityLog.filters.supplier",
                      )}
                    />
                  </>
                ) : (
                  <>
                    <Input
                      id="input-departmentActivityFilterLocation"
                      name="departmentActivityFilterLocation"
                      value={locationFilter}
                      onChange={(e) => {
                        setLocationFilter(e.target.value);
                        grid.resetPage();
                      }}
                      placeholder={t(
                        "businessDepartment.activityLog.filters.location",
                      )}
                    />
                    <Input
                      id="input-departmentActivityFilterActivityDescription"
                      name="departmentActivityFilterActivityDescription"
                      value={activityFilter}
                      onChange={(e) => {
                        setActivityFilter(e.target.value);
                        grid.resetPage();
                      }}
                      placeholder={t(
                        "businessDepartment.activityLog.filters.activityDescription",
                      )}
                    />
                    <ContractorSelect
                      variant="filter"
                      fieldClassName="min-w-0 gap-0"
                      projectId={String(businessId ?? "")}
                      id="input-departmentActivityFilterContractor"
                      name="departmentActivityFilterContractor"
                      label={t(
                        "businessDepartment.activityLog.filters.contractor",
                      )}
                      value={contractorFilter}
                      onChange={(next) => {
                        setContractorFilter(next);
                        grid.resetPage();
                      }}
                      placeholder={t(
                        "businessDepartment.activityLog.filters.contractor",
                      )}
                    />
                  </>
                )}
                {showsUnit ? (
                  <Input
                    id="input-departmentActivityFilterUnit"
                    name="departmentActivityFilterUnit"
                    value={unitFilter}
                    onChange={(e) => {
                      setUnitFilter(e.target.value);
                      grid.resetPage();
                    }}
                    placeholder={t("businessDepartment.activityLog.filters.unit")}
                  />
                ) : null}
                </div>
              </div>
            }
            toolbarRightSlot={
              <div
                id="container-departmentActivityActions"
                className="flex min-w-0 max-w-full flex-wrap items-center justify-start gap-2 sm:justify-end [&_button]:h-auto [&_button]:min-h-10 [&_button]:max-w-full [&_button]:whitespace-normal [&_button]:py-2 [&_button]:text-center [&_button]:leading-snug sm:[&_button]:min-h-8 sm:[&_button]:py-1.5"
              >
                <Button
                  id="button-exportDepartmentActivityExcel"
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={exporting}
                  onClick={() => void handleExportExcel()}
                >
                  {exporting
                    ? t("businessDepartment.activityLog.exporting")
                    : t("businessDepartment.activityLog.exportExcel")}
                </Button>
                <input
                  ref={importInputRef}
                  id="input-departmentActivityImportExcel"
                  name="departmentActivityImportExcel"
                  type="file"
                  accept=".xlsx"
                  className="hidden"
                  onChange={(e) => void handleImportExcel(e)}
                />
                <Button
                  id="button-importDepartmentActivityExcel"
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={importing || !canMutateRows}
                  onClick={() => importInputRef.current?.click()}
                >
                  {importing
                    ? t("businessDepartment.activityLog.importing")
                    : t("businessDepartment.activityLog.importExcel")}
                </Button>
                <Button
                  id="button-departmentActivityDailyReport"
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={reporting !== null}
                  onClick={() => setDailyModalOpen(true)}
                >
                  {reporting === "daily"
                    ? t("businessDepartment.activityLog.generatingReport")
                    : isWarehouse
                      ? "دانلود گزارش روزانه انبار (شیراز)"
                      : t("businessDepartment.unitReport.activityLogExport")}
                </Button>
                <Button
                  id="button-departmentActivityWeeklyReport"
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={reporting !== null}
                  onClick={() => setWeeklyModalOpen(true)}
                >
                  {reporting === "weekly"
                    ? t("businessDepartment.activityLog.generatingReport")
                    : isWarehouse
                      ? "دانلود گزارش هفتگی و بالانس تجمعی مصالح (۸ شیت)"
                      : t("businessDepartment.activityLog.weeklyReport")}
                </Button>
                <Button
                  id="button-openDepartmentActivityCreateModal"
                  type="button"
                  size="sm"
                  disabled={!canMutateRows}
                  onClick={() => setCreateOpen(true)}
                >
                  {t("businessDepartment.activityLog.add")}
                </Button>
              </div>
            }
          />
        </section>}

        <Modal
          open={dailyModalOpen}
          onOpenChange={setDailyModalOpen}
          title={isWarehouse ? "دانلود گزارش روزانه انبار (شیراز)" : "دانلود گزارش روزانه دپارتمان"}
          idBase="dailyReportModal"
        >
          <div className="space-y-4">
            <JalaliDatePicker
              name="dailyReportDate"
              label="تاریخ گزارش"
              value={dailyDate}
              onChange={setDailyDate}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDailyModalOpen(false)}
              >
                انصراف
              </Button>
              <Button
                type="button"
                disabled={reporting === "daily" || !dailyDate}
                onClick={() => void handleDownloadDailyReport()}
              >
                {reporting === "daily" ? "در حال دریافت..." : "دانلود فایل اکسل (.xlsx)"}
              </Button>
            </div>
          </div>
        </Modal>

        <Modal
          open={weeklyModalOpen}
          onOpenChange={setWeeklyModalOpen}
          title={isWarehouse ? "دانلود گزارش هفتگی و بالانس تجمعی مصالح (۸ شیت)" : "دانلود گزارش هفتگی دپارتمان (۸ شیت)"}
          idBase="weeklyReportModal"
        >
          <div className="space-y-4">
            <JalaliDatePicker
              name="weeklyReportStart"
              label="تاریخ شروع هفته (شنبه)"
              value={weeklyStart}
              onChange={setWeeklyStart}
            />
            <p className="text-xs text-muted-foreground">
              این فایل اکسل شامل ۷ شیت روزانه از شنبه تا جمعه همراه با ۱ شیت جمع‌بندی با فرمول‌های بومی محاسباتی (=SUM) می‌باشد.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setWeeklyModalOpen(false)}
              >
                انصراف
              </Button>
              <Button
                type="button"
                disabled={reporting === "weekly" || !weeklyStart}
                onClick={() => void handleDownloadWeeklyReport()}
              >
                {reporting === "weekly" ? "در حال تولید..." : "دانلود ورک‌بوک اکسل (.xlsx)"}
              </Button>
            </div>
          </div>
        </Modal>
      </main>
    </div>
  );
}
