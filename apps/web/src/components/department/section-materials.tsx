import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Plus, Trash2, X } from "lucide-react";

import {
  useCreateUnitReportMaterial,
  useDeleteUnitReportMaterial,
  useUnitReportMaterialsQuery,
  useUpdateUnitReportMaterial,
} from "@/app/hooks/queries";
import { useSubmitIdempotencyKey } from "@/app/hooks/useSubmitIdempotencyKey";
import {
  extractSectionErrors,
  type CanonicalUnit,
  type SectionFieldError,
  type UnitMaterialTransactionType,
  type UnitReport,
  type UnitReportMaterialPayload,
  type UnitReportMaterialRow,
} from "@/app/lib/api/unit-reports";
import { Button, Field, Input, Select } from "@/components/form";
import { UnsetQuantityBadge } from "@/components/daily_reports/UnsetQuantityBadge";
import { RowSyncStatusBadge } from "./row-sync-status-badge";
import { UnitRowRetryButton } from "./unit-row-retry-button";
import type { SelectOption } from "@/components/form/Select";

export interface SectionMaterialsProps {
  businessId: string;
  unit: CanonicalUnit;
  report: UnitReport;
}

interface MaterialFormState {
  transaction_type: UnitMaterialTransactionType;
  material_ref: string;
  material_description: string;
  quantity: string;
  unit: string;
  supplier: string;
  warehouse_document_reference: string;
  consumption_location: string;
}

const EMPTY_MATERIAL_FORM: MaterialFormState = {
  transaction_type: "receipt",
  material_ref: "",
  material_description: "",
  quantity: "",
  unit: "",
  supplier: "",
  warehouse_document_reference: "",
  consumption_location: "",
};

const MECHANICAL_MATERIAL_TEMPLATES = [
  { description: "لوله ۵ لایه", unit: "متر طول" },
  { description: "لوله پلیکا / فاضلابی", unit: "شاخه" },
  { description: "اتصالات جوشی گاز", unit: "عدد" },
  { description: "عایق الاستومری حرارتی/برودتی", unit: "متر" },
  { description: "لوله گالوانیزه", unit: "شاخه" },
] as const;

function parseQuantityField(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return null;
  return num;
}

export function SectionMaterials({
  businessId,
  unit,
  report,
}: SectionMaterialsProps) {
  const { t } = useTranslation();

  const canEdit =
    report.capabilities.can_edit &&
    (report.status === "draft" || report.status === "rejected");

  const materialsQuery = useUnitReportMaterialsQuery(
    businessId,
    unit,
    report.id,
  );
  const rows = materialsQuery.data ?? [];

  const createMutation = useCreateUnitReportMaterial(
    businessId,
    unit,
    report.id,
    report.report_date,
  );
  const { getKeyForPayload, resetKey } = useSubmitIdempotencyKey();
  const updateMutation = useUpdateUnitReportMaterial(
    businessId,
    unit,
    report.id,
  );
  const deleteMutation = useDeleteUnitReportMaterial(
    businessId,
    unit,
    report.id,
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [formState, setFormState] = useState<MaterialFormState>(
    EMPTY_MATERIAL_FORM,
  );
  const [fieldErrors, setFieldErrors] = useState<
    Record<string, SectionFieldError[]>
  >({});
  const [bannerError, setBannerError] = useState<{
    code: string | null;
    message: string;
  } | null>(null);

  const transactionOptions: SelectOption[] = useMemo(
    () => [
      {
        value: "receipt",
        label: t(
          "businessDepartment.unitReport.sections.materials.transactionTypes.receipt",
        ),
      },
      {
        value: "consumption",
        label: t(
          "businessDepartment.unitReport.sections.materials.transactionTypes.consumption",
        ),
      },
      {
        value: "return",
        label: t(
          "businessDepartment.unitReport.sections.materials.transactionTypes.return",
        ),
      },
      {
        value: "waste",
        label: t(
          "businessDepartment.unitReport.sections.materials.transactionTypes.waste",
        ),
      },
    ],
    [t],
  );

  const counts = useMemo(() => {
    let receipts = 0;
    let consumptions = 0;
    let returns = 0;
    let wastes = 0;
    for (const r of rows) {
      if (r.transaction_type === "receipt") receipts += 1;
      else if (r.transaction_type === "return") returns += 1;
      else if (r.transaction_type === "waste") wastes += 1;
      else consumptions += 1;
    }
    return { receipts, consumptions, returns, wastes };
  }, [rows]);

  function clearErrorsForField(field: string) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function localizeError(err: SectionFieldError): string {
    const sectionKey = `businessDepartment.unitReport.sections.materials.errors.${err.code}`;
    const sectionTranslated = t(sectionKey, { defaultValue: "" });
    if (sectionTranslated && sectionTranslated !== sectionKey) {
      return sectionTranslated;
    }
    const globalKey = `errors.${err.code}`;
    const globalTranslated = t(globalKey, { defaultValue: "" });
    if (globalTranslated && globalTranslated !== globalKey) {
      return globalTranslated;
    }
    return err.message || err.code;
  }

  function renderErrorChip(field: string) {
    const list = fieldErrors[field];
    if (!list || list.length === 0) return null;
    const first = list[0]!;
    return (
      <div
        id={`chip-unitMaterialsError-${field}`}
        data-testid={`materials-error-chip-${field}`}
        data-error-code={first.code}
        role="alert"
        className="mt-1 inline-flex items-center gap-1.5 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive"
      >
        <span>{localizeError(first)}</span>
      </div>
    );
  }

  function handleOpenNew() {
    setEditingRowId(null);
    setFormState(EMPTY_MATERIAL_FORM);
    setFieldErrors({});
    setBannerError(null);
    setFormOpen(true);
  }

  function rowIdentity(row: UnitReportMaterialRow & { client_id?: string }): string {
    return row.client_id || row.id;
  }

  function handleStartEdit(row: UnitReportMaterialRow) {
    setEditingRowId(rowIdentity(row));
    setFormState({
      transaction_type: row.transaction_type ?? "receipt",
      material_ref: row.material_ref ?? "",
      material_description: row.material_description ?? "",
      quantity: row.quantity != null ? String(row.quantity) : "",
      unit: row.unit ?? "",
      supplier: row.supplier ?? "",
      warehouse_document_reference: row.warehouse_document_reference ?? "",
      consumption_location: row.consumption_location ?? "",
    });
    setFieldErrors({});
    setBannerError(null);
    setFormOpen(true);
  }

  function handleCancelForm() {
    setFormOpen(false);
    setEditingRowId(null);
    setFieldErrors({});
    setBannerError(null);
    resetKey();
  }

  async function handleSaveRow(e: React.FormEvent) {
    e.preventDefault();
    setFieldErrors({});
    setBannerError(null);

    const txType = formState.transaction_type;
    const qty = parseQuantityField(formState.quantity);
    const docRef = formState.warehouse_document_reference.trim();
    const location = formState.consumption_location.trim();

    const localErrors: Record<string, SectionFieldError[]> = {};
    if (!txType) {
      localErrors.transaction_type = [
        {
          field: "transaction_type",
          code: "transaction_type_required",
          message: t(
            "businessDepartment.unitReport.sections.materials.errors.transaction_type_required",
          ),
        },
      ];
    }
    if (qty !== null && qty < 0) {
      localErrors.quantity = [
        {
          field: "quantity",
          code: "quantity_must_be_positive",
          message: t(
            "businessDepartment.unitReport.sections.materials.errors.quantity_must_be_positive",
          ),
        },
      ];
    }
    if (txType === "receipt" && !docRef) {
      localErrors.warehouse_document_reference = [
        {
          field: "warehouse_document_reference",
          code: "receipt_requires_document_reference",
          message: t(
            "businessDepartment.unitReport.sections.materials.errors.receipt_requires_document_reference",
          ),
        },
      ];
    }
    if (txType === "consumption" && !location) {
      localErrors.consumption_location = [
        {
          field: "consumption_location",
          code: "consumption_location_required_for_consumption",
          message: t(
            "businessDepartment.unitReport.sections.materials.errors.consumption_location_required_for_consumption",
          ),
        },
      ];
    }

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors);
    }

    const rawQuantity = formState.quantity.trim();
    const payload: UnitReportMaterialPayload = {
      transaction_type: txType,
      material_ref: formState.material_ref.trim() || null,
      material_description: formState.material_description.trim(),
      quantity: rawQuantity !== "" ? rawQuantity : null,
      unit: formState.unit.trim(),
      supplier: formState.supplier.trim(),
      warehouse_document_reference: docRef,
      consumption_location: txType === "receipt" ? "" : location,
    };

    try {
      if (editingRowId) {
        await updateMutation.mutateAsync({
          rowId: editingRowId,
          patch: payload,
        });
      } else {
        await createMutation.mutateAsync({
          payload,
          idempotencyKey: getKeyForPayload(payload),
        });
      }
      resetKey();
      setFormOpen(false);
      setEditingRowId(null);
      setFormState(EMPTY_MATERIAL_FORM);
    } catch (err) {
      const parsed = extractSectionErrors(err);
      setFieldErrors((prev) => ({ ...prev, ...parsed.fieldErrors }));
      const firstUnbound = parsed.allErrors.find(
        (item) => !item.field || !(item.field in parsed.fieldErrors),
      );
      if (firstUnbound) {
        setBannerError({
          code: firstUnbound.code,
          message: localizeError(firstUnbound),
        });
      } else if (parsed.allErrors.length === 0) {
        setBannerError({
          code: parsed.topCode,
          message: parsed.topMessage,
        });
      }
    }
  }

  async function handleDeleteRow(rowId: string) {
    setBannerError(null);
    try {
      await deleteMutation.mutateAsync(rowId);
      if (editingRowId === rowId) {
        handleCancelForm();
      }
    } catch (err) {
      const parsed = extractSectionErrors(err);
      setBannerError({
        code: parsed.topCode,
        message: parsed.topMessage,
      });
    }
  }

  const isMutating =
    createMutation.isPending ||
    updateMutation.isPending ||
    deleteMutation.isPending;

  return (
    <div
      id="section-unitReportMaterials"
      data-testid="unit-section-materials"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3
            id="text-unitMaterialsTitle"
            className="text-base font-semibold tracking-tight"
          >
            {t("businessDepartment.unitReport.sections.materials.title")}
          </h3>
          <p className="text-xs text-muted-foreground">
            {t("businessDepartment.unitReport.sections.materials.subtitle")}
          </p>
        </div>

        {canEdit && !formOpen ? (
          <Button
            id="button-addUnitMaterialRow"
            data-testid="add-unit-material-row"
            type="button"
            size="sm"
            onClick={handleOpenNew}
          >
            <Plus className="me-1.5 h-4 w-4" />
            {t("businessDepartment.unitReport.sections.materials.addRow")}
          </Button>
        ) : null}
      </div>

      {bannerError ? (
        <div
          id="alert-unitMaterialsSectionError"
          data-testid="materials-section-banner-error"
          data-error-code={bannerError.code || undefined}
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <span>{bannerError.message}</span>
          {bannerError.code ? (
            <span className="ms-1.5 font-mono opacity-75">
              ({bannerError.code})
            </span>
          ) : null}
        </div>
      ) : null}

      {canEdit && formOpen ? (
        <form
          id="form-unitMaterialRow"
          data-testid="unit-material-row-form"
          onSubmit={(e) => void handleSaveRow(e)}
          className="space-y-4 rounded-lg border border-border bg-muted/20 p-4"
          noValidate
        >
          <div className="flex items-center justify-between border-b border-border/60 pb-2">
            <h4 className="text-sm font-semibold">
              {editingRowId
                ? t("businessDepartment.unitReport.sections.materials.editRow")
                : t("businessDepartment.unitReport.sections.materials.addRow")}
            </h4>
            <Button
              id="button-closeUnitMaterialForm"
              type="button"
              size="sm"
              variant="ghost"
              onClick={handleCancelForm}
              aria-label={t("common.cancel")}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {unit === "mechanical" ? (
              <div
                data-testid="mechanical-materials-quick-picks"
                className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-1.5 rounded-md border border-border/60 bg-muted/30 p-2.5"
              >
                <span className="text-xs font-medium text-muted-foreground">
                  {t(
                    "businessDepartment.unitReport.sections.materials.mechanicalTemplates",
                    "اقلام پرتکرار مکانیک:",
                  )}
                </span>
                {MECHANICAL_MATERIAL_TEMPLATES.map((tmpl) => (
                  <Button
                    key={tmpl.description}
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      clearErrorsForField("material_description");
                      clearErrorsForField("unit");
                      setFormState((prev) => ({
                        ...prev,
                        material_description: tmpl.description,
                        unit: tmpl.unit,
                      }));
                    }}
                    className="h-auto rounded border-border bg-background px-2 py-0.5 text-xs font-normal text-foreground shadow-none hover:border-primary/50 hover:bg-primary/10 hover:text-foreground"
                  >
                    {tmpl.description} ({tmpl.unit})
                  </Button>
                ))}
              </div>
            ) : null}

            <div>
              <Select
                id="select-unitMaterialTransactionType"
                name="transaction_type"
                label={`${t("businessDepartment.unitReport.sections.materials.fields.transactionType")} *`}
                value={formState.transaction_type}
                options={transactionOptions}
                onChange={(e) => {
                  clearErrorsForField("transaction_type");
                  clearErrorsForField("warehouse_document_reference");
                  clearErrorsForField("consumption_location");
                  setFormState((prev) => ({
                    ...prev,
                    transaction_type: e.target
                      .value as UnitMaterialTransactionType,
                  }));
                }}
              />
              {renderErrorChip("transaction_type")}
            </div>

            <div className="sm:col-span-2">
              <Field
                name="unitMaterialDescription"
                label={`${t("businessDepartment.unitReport.sections.materials.fields.materialDescription")} *`}
                htmlFor="input-unitMaterialDescription"
              >
                {() => (
                  <Input
                    id="input-unitMaterialDescription"
                    name="material_description"
                    dir="auto"
                    value={formState.material_description}
                    onChange={(e) => {
                      clearErrorsForField("material_description");
                      setFormState((prev) => ({
                        ...prev,
                        material_description: e.target.value,
                      }));
                    }}
                    placeholder={t(
                      "businessDepartment.unitReport.sections.materials.fields.materialDescriptionPlaceholder",
                    )}
                  />
                )}
              </Field>
              {renderErrorChip("material_description")}
            </div>

            <div>
              <Field
                name="unitMaterialRef"
                label={t(
                  "businessDepartment.unitReport.sections.materials.fields.materialRef",
                )}
                htmlFor="input-unitMaterialRef"
              >
                {() => (
                  <Input
                    id="input-unitMaterialRef"
                    name="material_ref"
                    dir="ltr"
                    value={formState.material_ref}
                    onChange={(e) => {
                      clearErrorsForField("material_ref");
                      setFormState((prev) => ({
                        ...prev,
                        material_ref: e.target.value,
                      }));
                    }}
                    placeholder={t(
                      "businessDepartment.unitReport.sections.materials.fields.materialRefPlaceholder",
                    )}
                  />
                )}
              </Field>
              {renderErrorChip("material_ref")}
            </div>

            <div>
              <Field
                name="unitMaterialQuantity"
                label={t("businessDepartment.unitReport.sections.materials.fields.quantity")}
                htmlFor="input-unitMaterialQuantity"
              >
                {() => (
                  <Input
                    id="input-unitMaterialQuantity"
                    name="quantity"
                    type="number"
                    min={0}
                    step="any"
                    value={formState.quantity}
                    onChange={(e) => {
                      clearErrorsForField("quantity");
                      setFormState((prev) => ({
                        ...prev,
                        quantity: e.target.value,
                      }));
                    }}
                  />
                )}
              </Field>
              {renderErrorChip("quantity")}
            </div>

            <div>
              <Field
                name="unitMaterialUnit"
                label={`${t("businessDepartment.unitReport.sections.materials.fields.unit")} *`}
                htmlFor="input-unitMaterialUnit"
              >
                {() => (
                  <Input
                    id="input-unitMaterialUnit"
                    name="unit"
                    dir="auto"
                    value={formState.unit}
                    onChange={(e) => {
                      clearErrorsForField("unit");
                      setFormState((prev) => ({
                        ...prev,
                        unit: e.target.value,
                      }));
                    }}
                    placeholder={t(
                      "businessDepartment.unitReport.sections.materials.fields.unitPlaceholder",
                    )}
                  />
                )}
              </Field>
              {renderErrorChip("unit")}
            </div>

            {formState.transaction_type === "receipt" ? (
              <div>
                <Field
                  name="unitMaterialSupplier"
                  label={t(
                    "businessDepartment.unitReport.sections.materials.fields.supplier",
                  )}
                  htmlFor="input-unitMaterialSupplier"
                >
                  {() => (
                    <Input
                      id="input-unitMaterialSupplier"
                      name="supplier"
                      dir="auto"
                      value={formState.supplier}
                      onChange={(e) => {
                        clearErrorsForField("supplier");
                        setFormState((prev) => ({
                          ...prev,
                          supplier: e.target.value,
                        }));
                      }}
                      placeholder={t(
                        "businessDepartment.unitReport.sections.materials.fields.supplierPlaceholder",
                      )}
                    />
                  )}
                </Field>
                {renderErrorChip("supplier")}
              </div>
            ) : null}

            <div>
              <Field
                name="unitMaterialWarehouseDocumentReference"
                label={
                  formState.transaction_type === "receipt"
                    ? `${t("businessDepartment.unitReport.sections.materials.fields.warehouseDocumentReference")} *`
                    : t(
                        "businessDepartment.unitReport.sections.materials.fields.warehouseDocumentReference",
                      )
                }
                htmlFor="input-unitMaterialWarehouseDocumentReference"
              >
                {() => (
                  <Input
                    id="input-unitMaterialWarehouseDocumentReference"
                    name="warehouse_document_reference"
                    dir="ltr"
                    value={formState.warehouse_document_reference}
                    onChange={(e) => {
                      clearErrorsForField("warehouse_document_reference");
                      setFormState((prev) => ({
                        ...prev,
                        warehouse_document_reference: e.target.value,
                      }));
                    }}
                    placeholder={t(
                      "businessDepartment.unitReport.sections.materials.fields.warehouseDocumentReferencePlaceholder",
                    )}
                  />
                )}
              </Field>
              {renderErrorChip("warehouse_document_reference")}
            </div>

            {formState.transaction_type !== "receipt" ? (
              <div className="sm:col-span-2">
                <Field
                  name="unitMaterialConsumptionLocation"
                  label={
                    formState.transaction_type === "consumption"
                      ? `${t("businessDepartment.unitReport.sections.materials.fields.consumptionLocation")} *`
                      : t("businessDepartment.unitReport.sections.materials.fields.consumptionLocation")
                  }
                  htmlFor="input-unitMaterialConsumptionLocation"
                >
                  {() => (
                    <Input
                      id="input-unitMaterialConsumptionLocation"
                      name="consumption_location"
                      dir="auto"
                      value={formState.consumption_location}
                      onChange={(e) => {
                        clearErrorsForField("consumption_location");
                        setFormState((prev) => ({
                          ...prev,
                          consumption_location: e.target.value,
                        }));
                      }}
                      placeholder={t(
                        "businessDepartment.unitReport.sections.materials.fields.consumptionLocationPlaceholder",
                      )}
                    />
                  )}
                </Field>
                {renderErrorChip("consumption_location")}
              </div>
            ) : null}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              id="button-cancelUnitMaterialRow"
              type="button"
              size="sm"
              variant="ghost"
              onClick={handleCancelForm}
            >
              {t("common.cancel")}
            </Button>
            <Button
              id="button-saveUnitMaterialRow"
              data-testid="save-unit-material-row"
              type="submit"
              size="sm"
              disabled={isMutating}
            >
              {isMutating ? t("common.loading") : t("common.save")}
            </Button>
          </div>
        </form>
      ) : null}

      {materialsQuery.isLoading ? (
        <p className="text-xs text-muted-foreground">{t("common.loading")}</p>
      ) : rows.length === 0 ? (
        <p
          id="text-unitMaterialsEmpty"
          data-testid="unit-materials-empty"
          className="py-4 text-center text-sm text-muted-foreground"
        >
          {t("businessDepartment.unitReport.sections.materials.empty")}
        </p>
      ) : (
        <div className="mobile-card-table-shell">
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="text-unitMaterialsTitle"
          className="mobile-card-table-region rounded-md border border-border"
        >
          <table
            id="table-unitReportMaterials"
            data-testid="unit-materials-table"
            style={
              {
                "--col-label-1": `"${t("businessDepartment.unitReport.sections.materials.fields.transactionType")}"`,
                "--col-label-2": `"${t("businessDepartment.unitReport.sections.materials.fields.materialDescription")}"`,
                "--col-label-3": `"${t("businessDepartment.unitReport.sections.materials.fields.quantity")}"`,
                "--col-label-4": `"${t("businessDepartment.unitReport.sections.materials.fields.unit")}"`,
                "--col-label-5": `"${t("businessDepartment.unitReport.sections.materials.fields.supplier")}"`,
                "--col-label-6": `"${t("businessDepartment.unitReport.sections.materials.fields.warehouseDocumentReference")}"`,
                "--col-label-7": `"${t("businessDepartment.unitReport.sections.materials.fields.consumptionLocation")}"`,
                "--col-label-8": `"${t("businessDepartment.unitReport.sections.materials.fields.receiptEvidence")}"`,
                "--col-label-9": `"${t("common.actions")}"`,
              } as React.CSSProperties
            }
            className="w-full min-w-[840px] border-separate border-spacing-0 text-start text-xs"
          >
            <caption className="sr-only">
              {t("businessDepartment.unitReport.sections.materials.title")}
            </caption>
            <thead className="sticky inset-block-start-0 z-10">
              <tr className="border-b bg-muted/40 text-muted-foreground">
                <th className="p-2 text-start font-medium">
                  {t(
                    "businessDepartment.unitReport.sections.materials.fields.transactionType",
                  )}
                </th>
                <th className="p-2 text-start font-medium">
                  {t(
                    "businessDepartment.unitReport.sections.materials.fields.materialDescription",
                  )}
                </th>
                <th className="p-2 text-start font-medium">
                  {t(
                    "businessDepartment.unitReport.sections.materials.fields.quantity",
                  )}
                </th>
                <th className="p-2 text-start font-medium">
                  {t(
                    "businessDepartment.unitReport.sections.materials.fields.unit",
                  )}
                </th>
                <th className="p-2 text-start font-medium">
                  {t(
                    "businessDepartment.unitReport.sections.materials.fields.supplier",
                  )}
                </th>
                <th className="p-2 text-start font-medium">
                  {t(
                    "businessDepartment.unitReport.sections.materials.fields.warehouseDocumentReference",
                  )}
                </th>
                <th className="p-2 text-start font-medium">
                  {t(
                    "businessDepartment.unitReport.sections.materials.fields.consumptionLocation",
                  )}
                </th>
                <th className="p-2 text-start font-medium">
                  {t(
                    "businessDepartment.unitReport.sections.materials.fields.receiptEvidence",
                  )}
                </th>
                {canEdit ? (
                  <th className="p-2 text-end font-medium">
                    {t("common.actions")}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const matLabel = row.material_code
                  ? `${row.material_code} — ${row.material_description}`
                  : row.material_description;
                const isReceipt = row.transaction_type === "receipt";
                const evidenceCode =
                  row.receipt_evidence ??
                  (isReceipt
                    ? row.receipt_resolved
                      ? "resolved"
                      : "unresolved_reference"
                    : null);

                const rowKey = rowIdentity(row as UnitReportMaterialRow & { client_id?: string });
                return (
                  <tr
                    key={rowKey || row.id}
                    data-testid={`unit-material-row-${rowKey || row.id}`}
                    data-row-id={rowKey}
                    className="border-b last:border-b-0 hover:bg-muted/20"
                  >
                    <td className="p-2">
                      <div className="flex flex-col items-start gap-1">
                      <RowSyncStatusBadge
                        status={(row as UnitReportMaterialRow & { sync_status?: string }).sync_status ?? "synced"}
                      />
                      {(row as UnitReportMaterialRow & { field_error?: { field: string; code: string } }).field_error ? (
                        <p role="alert" data-testid="row-field-error" className="mt-1 text-xs text-destructive">
                          {t("offline.fieldError", (row as unknown as { field_error: { field: string; code: string } }).field_error)}
                        </p>
                      ) : null}
                      <span
                        data-testid={`unit-material-tx-badge-${row.id}`}
                        className={
                          isReceipt
                            ? "inline-flex items-center rounded-md border border-success-500/30 bg-success-500/10 px-2 py-0.5 text-[11px] font-medium text-success-700 dark:text-success-300"
                            : "inline-flex items-center rounded-md border border-info-500/30 bg-info-500/10 px-2 py-0.5 text-[11px] font-medium text-info-700 dark:text-info-300"
                        }
                      >
                        {t(
                          `businessDepartment.unitReport.sections.materials.transactionTypes.${row.transaction_type}`,
                        )}
                      </span>
                      </div>
                    </td>
                    <td className="p-2 font-medium" dir="auto">
                      {matLabel}
                    </td>
                    <td className="p-2 font-mono">
                      <UnsetQuantityBadge
                        quantity={row.quantity}
                        quantityMeasured={undefined}
                      />
                    </td>
                    <td className="p-2" dir="auto">
                      {row.unit}
                    </td>
                    <td className="p-2" dir="auto">
                      {row.supplier || "—"}
                    </td>
                    <td className="p-2 font-mono" dir="ltr">
                      {row.warehouse_document_reference || "—"}
                    </td>
                    <td className="p-2" dir="auto">
                      {row.consumption_location || "—"}
                    </td>
                    <td className="p-2">
                      {evidenceCode === "resolved" ? (
                        <span
                          data-testid={`unit-material-evidence-${row.id}`}
                          data-evidence="resolved"
                          className="inline-flex items-center rounded-md border border-success-500/30 bg-success-500/10 px-2 py-0.5 text-[11px] font-medium text-success-700 dark:text-success-300"
                        >
                          {t(
                            "businessDepartment.unitReport.sections.materials.evidence.resolved",
                          )}
                        </span>
                      ) : evidenceCode === "unresolved_reference" ? (
                        <span
                          data-testid={`unit-material-evidence-${row.id}`}
                          data-evidence="unresolved_reference"
                          className="inline-flex items-center rounded-md border border-warning-500/30 bg-warning-500/10 px-2 py-0.5 text-[11px] font-medium text-warning-700 dark:text-warning-300"
                        >
                          {t(
                            "businessDepartment.unitReport.sections.materials.evidence.unresolved_reference",
                          )}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    {canEdit ? (
                      <td className="p-2 text-end">
                        <div className="inline-flex items-center gap-1">
                          {(row as UnitReportMaterialRow & { sync_status?: string; field_error?: unknown; client_id?: string }).sync_status === "failed"
                            || (row as UnitReportMaterialRow & { field_error?: unknown }).field_error ? (
                            <UnitRowRetryButton
                              localReportId={report.id}
                              clientId={
                                (row as UnitReportMaterialRow & { client_id?: string }).client_id
                                ?? row.id
                              }
                              correctedPayload={{
                                transaction_type: row.transaction_type,
                                material_ref: row.material_ref ?? null,
                                material_description: row.material_description,
                                quantity:
                                  row.quantity != null ? String(row.quantity) : null,
                                unit: row.unit ?? "",
                                supplier: row.supplier ?? "",
                                warehouse_document_reference:
                                  row.warehouse_document_reference ?? "",
                                consumption_location: row.consumption_location ?? "",
                              }}
                            />
                          ) : null}
                          <Button
                            id={`button-editUnitMaterialRow-${rowKey}`}
                            data-testid={`edit-unit-material-row-${rowKey}`}
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="size-10 p-0 sm:size-8"
                            aria-label={t("common.edit")}
                            onClick={() => handleStartEdit(row)}
                          >
                            <Pencil className="size-4 sm:size-3.5" />
                          </Button>
                          <Button
                            id={`button-deleteUnitMaterialRow-${rowKey}`}
                            data-testid={`delete-unit-material-row-${rowKey}`}
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="size-10 p-0 sm:size-8"
                            aria-label={t("common.delete")}
                            disabled={deleteMutation.isPending}
                            onClick={() => void handleDeleteRow(rowKey)}
                          >
                            <Trash2 className="size-4 text-destructive sm:size-3.5" />
                          </Button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr
                data-testid="unit-materials-totals-row"
                className="border-t bg-muted/40 font-semibold text-foreground"
              >
                <td className="p-2" colSpan={canEdit ? 9 : 8}>
                  {t(
                    "businessDepartment.unitReport.sections.materials.totalsSummary",
                    {
                      receipts: counts.receipts,
                      consumptions: counts.consumptions,
                      returns: counts.returns,
                      wastes: counts.wastes,
                    },
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        </div>
      )}
    </div>
  );
}
