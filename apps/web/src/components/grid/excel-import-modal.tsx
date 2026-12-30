import { useDialogFocus } from "@/components/overlay/use-dialog-focus";
import { useTranslation } from "react-i18next";
import { useMemo, useState } from "react";
import { z } from "zod";

import { Button } from "@/components/form";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { readExcelFile } from "@/app/lib/excel/excel-read";
import {
  type ExcelColumnMapping,
  type ExcelValidationResult,
  validateExcelRows,
} from "@/app/lib/excel/excel-validate";
import { downloadExcel } from "@/app/lib/excel/excel-write";

export interface ExcelImportModalProps<T extends Record<string, unknown>> {
  name: string;
  title: string;
  open: boolean;
  onClose: () => void;
  mapping: ExcelColumnMapping<T>;
  schema: z.ZodType<T>;
  onSubmitValidRows: (rows: T[], file: File) => Promise<void> | void;
}

export function ExcelImportModal<T extends Record<string, unknown>>({
  name,
  title,
  open,
  onClose,
  mapping,
  schema,
  onSubmitValidRows,
}: ExcelImportModalProps<T>) {
  const { t } = useTranslation();
  const focus = useDialogFocus();
  const [file, setFile] = useState<File | null>(null);
  const [reading, setReading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const loading = reading || submitting;
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExcelValidationResult<T> | null>(null);

  const invalidCount = result?.invalidRows.length ?? 0;
  const validCount = result?.validRows.length ?? 0;

  const errorRowsForExport = useMemo(() => {
    if (!result) return [];
    return result.invalidRows.map((r) => ({
      excelRow: r.excelRow,
      errors: r.errors.map((e) => `${e.field ?? "row"}: ${e.message}`).join(" | "),
      ...r.raw,
    }));
  }, [result]);

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && !loading && onClose()}>
      <DialogContent
        {...focus}
        aria-describedby={undefined}
        id={`container-excelImportCard-${name}`}
        className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-3xl"
        showCloseButton={false}
      >
        <DialogHeader className="flex shrink-0 flex-row items-center justify-between gap-3 border-b border-border px-4 py-3">
          <DialogTitle id={`text-excelImportTitle-${name}`} className="text-base font-semibold text-start">{title}</DialogTitle>
          <Button
            id={`button-closeExcelImport-${name}`}
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              if (loading) return;
              onClose();
            }}
          >
            {t("common.close")}
          </Button>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4">
          <div id={`container-excelImportFile-${name}`} className="space-y-2">
            <label htmlFor={`input-excelFile-${name}`} id={`text-excelImportFileLabel-${name}`} className="text-sm font-medium">
              {t("grid.file")}
            </label>
            <input
              id={`input-excelFile-${name}`}
              type="file"
              accept=".xlsx"
              className="block w-full min-w-0 rounded-md border border-input p-2 text-sm file:me-3 file:rounded file:bg-muted file:px-3 file:py-2"
              disabled={loading}
              onChange={async (e) => {
                setError(null);
                setResult(null);
                const f = e.target.files?.[0] ?? null;
                setFile(f);
                if (!f) return;
                setReading(true);
                try {
                  const parsed = await readExcelFile(f);
                  const validated = validateExcelRows<T>({
                    rows: parsed.rows,
                    mapping,
                    schema,
                    firstDataRowNumber: 2,
                  });
                  setResult(validated);
                } catch (err) {
                  setError(err instanceof Error ? err.message : t("grid.readError"));
                } finally {
                  setReading(false);
                }
              }}
            />
            {loading ? (
              <p role="status" id={`text-excelImportLoading-${name}`} className="text-muted-foreground text-sm">
                {reading ? t("grid.reading") : t("grid.submitting")}
              </p>
            ) : null}
            {error ? (
              <p role="alert" id={`text-excelImportError-${name}`} className="text-destructive text-sm">
                {error}
              </p>
            ) : null}
          </div>

          {result ? (
            <div id={`container-excelImportSummary-${name}`} className="rounded-md border p-3">
              <p id={`text-excelImportSummary-${name}`} className="text-sm">
                {t("grid.total")} <span id={`text-excelImportTotal-${name}`}>{result.totalRows}</span> · {t("grid.valid")}{" "}
                <span id={`text-excelImportValid-${name}`}>{validCount}</span> · {t("grid.invalid")}{" "}
                <span id={`text-excelImportInvalid-${name}`}>{invalidCount}</span>
              </p>

              {invalidCount > 0 ? (
                <div id={`container-excelImportInvalidList-${name}`} className="mt-3 space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      id={`button-exportExcelImportErrors-${name}`}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        downloadExcel({
                          filename: `${name}-import-errors.xlsx`,
                          sheetName: "Errors",
                          headers: Object.keys(errorRowsForExport[0] ?? { excelRow: "", errors: "" }),
                          rows: errorRowsForExport,
                        });
                      }}
                    >
                      {t("grid.exportErrors")}
                    </Button>
                  </div>

                  <div className="max-h-56 overflow-auto rounded border p-2">
                    {result.invalidRows.slice(0, 50).map((r, idx) => (
                      <div
                        key={`${r.excelRow}-${idx}`}
                        id={`item-excelImportInvalidRow-${name}-${idx}`}
                        className="border-b py-2 last:border-b-0"
                      >
                        <p
                          id={`text-excelImportInvalidRowTitle-${name}-${idx}`}
                          className="text-sm font-medium"
                        >
                          {t("grid.row", { number: r.excelRow })}
                        </p>
                        <ul
                          id={`list-excelImportInvalidRowErrors-${name}-${idx}`}
                          className="list-disc ps-5 text-sm text-destructive"
                        >
                          {r.errors.map((e, eidx) => (
                            <li
                              key={`${eidx}-${e.message}`}
                              id={`text-excelImportInvalidRowError-${name}-${idx}-${eidx}`}
                            >
                              {e.field ? `${e.field}: ` : ""}{e.message}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                    {result.invalidRows.length > 50 ? (
                      <p
                        id={`text-excelImportInvalidMore-${name}`}
                        className="pt-2 text-muted-foreground text-sm"
                      >
                        {t("grid.more")}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <div id={`container-excelImportActions-${name}`} className="flex items-center justify-end gap-2">
            <Button
              id={`button-cancelExcelImport-${name}`}
              type="button"
              variant="outline"
              onClick={() => {
                if (loading) return;
                onClose();
              }}
            >
              {t("common.cancel")}
            </Button>
            <Button
              id={`button-submitExcelImport-${name}`}
              type="button"
              loading={submitting}
              disabled={!file || !result || invalidCount > 0 || validCount === 0 || loading}
              onClick={async () => {
                if (!file || !result) return;
                setError(null);
                setSubmitting(true);
                try {
                  await onSubmitValidRows(result.validRows, file);
                  onClose();
                } catch (err) {
                  setError(err instanceof Error ? err.message : t("grid.fail"));
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              {t("grid.submit")} {validCount ? `(${validCount})` : ""}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

