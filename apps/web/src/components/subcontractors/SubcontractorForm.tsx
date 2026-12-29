import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Field, Input, Select } from "@/components/form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ApiRequestError } from "@/app/lib/api-client";
import {
  fetchContractOptions,
  fetchSubcontractorHomonyms,
} from "@/app/lib/api/subcontractors";

export const NO_CONTRACT = "__none__";
export const KEEP_CONTRACT = "__keep__";
export const contractOptionsKey = (projectId: string) => ["subcontractor-contract-options", projectId];

export function isInvalidSubcontractorContract(error: Error | null) {
  return error instanceof ApiRequestError && error.code === "invalid_subcontractor_contract";
}

export interface SubcontractorFormValue {
  company_name: string;
  discipline: string;
  responsible_person: string;
  phone: string;
  contract: string;
  status: string;
  change_reason?: string;
}

interface Props {
  projectId: string;
  value: SubcontractorFormValue;
  onChange: (next: SubcontractorFormValue) => void;
  contractState?: "linked" | "unlinked" | "unavailable";
  contractRejected?: boolean;
  mode: "create" | "edit";
  /** Current record ID in edit mode (excluded from same-project homonym check). */
  excludeId?: string;
  /** Original contract selection in edit mode to reveal change_reason when changed. */
  initialContract?: string;
  showContacts: boolean;
  idPrefix: string;
}

export function SubcontractorForm({
  projectId,
  value,
  onChange,
  contractState,
  contractRejected,
  mode,
  excludeId,
  initialContract,
  showContacts,
  idPrefix,
}: Props) {
  const { t } = useTranslation();
  const [nameTouched, setNameTouched] = useState(false);

  const options = useQuery({
    queryKey: contractOptionsKey(projectId),
    queryFn: () => fetchContractOptions(projectId),
  });

  const trimmedName = value.company_name.trim();
  const homonyms = useQuery({
    queryKey: ["subcontractor-homonyms", projectId, trimmedName, excludeId],
    queryFn: () => fetchSubcontractorHomonyms(projectId, trimmedName, excludeId),
    enabled: Boolean(projectId && trimmedName.length >= 2),
    staleTime: 10_000,
  });

  const companyNameError =
    nameTouched && !trimmedName
      ? t("pages.subcontractors.companyNameRequired")
      : value.company_name.length > 120
        ? t("pages.subcontractors.companyNameMax")
        : undefined;

  const contractChoices = [
    { value: NO_CONTRACT, label: t("pages.subcontractors.noContract") },
    ...(mode === "edit" && contractState === "unavailable"
      ? [{ value: KEEP_CONTRACT, label: t("pages.subcontractors.keepUnavailableContract") }]
      : []),
    ...(options.data?.results ?? [])
      .filter((row) => !contractRejected || row.id !== value.contract)
      .map((row) => {
        const primary = row.contract_number || row.counterparty || row.id;
        const secondary = row.contract_number && row.counterparty ? ` — ${row.counterparty}` : "";
        const statusLabel = row.status
          ? t(
              `pages.subcontractors.status${row.status[0]?.toUpperCase()}${row.status.slice(1)}`,
              row.status,
            )
          : "";
        return {
          value: row.id,
          label: statusLabel ? `${primary}${secondary} (${statusLabel})` : `${primary}${secondary}`,
        };
      }),
  ];

  const contractChanged =
    mode === "edit" &&
    initialContract !== undefined &&
    value.contract !== initialContract &&
    value.contract !== KEEP_CONTRACT;

  return (
    <div className="space-y-4">
      <Field
        name="company_name"
        label={t("pages.subcontractors.companyName")}
        htmlFor={`${idPrefix}-company`}
        error={companyNameError}
        helpText={`${value.company_name.length} / 120`}
      >
        {() => (
          <Input
            id={`${idPrefix}-company`}
            name="company_name"
            value={value.company_name}
            maxLength={125}
            aria-invalid={Boolean(companyNameError) || undefined}
            onBlur={() => setNameTouched(true)}
            onChange={(e) => onChange({ ...value, company_name: e.target.value })}
            required
          />
        )}
      </Field>

      {(homonyms.data?.count ?? 0) > 0 ? (
        <Alert variant="warning" data-testid="subcontractor-homonym-warning">
          <AlertTriangle className="size-4" />
          <AlertTitle>{t("pages.subcontractors.homonymWarningTitle")}</AlertTitle>
          <AlertDescription>
            {t("pages.subcontractors.homonymWarningBody", { count: homonyms.data?.count ?? 0 })}
          </AlertDescription>
        </Alert>
      ) : null}

      <Field name="discipline" label={t("pages.subcontractors.discipline")} htmlFor={`${idPrefix}-discipline`}>
        {() => (
          <Input
            id={`${idPrefix}-discipline`}
            name="discipline"
            value={value.discipline}
            maxLength={60}
            onChange={(e) => onChange({ ...value, discipline: e.target.value })}
          />
        )}
      </Field>
      {showContacts ? (
        <>
          <Field name="responsible_person" label={t("pages.subcontractors.responsible")} htmlFor={`${idPrefix}-responsible`}>
            {() => (
              <Input
                id={`${idPrefix}-responsible`}
                name="responsible_person"
                value={value.responsible_person}
                maxLength={80}
                onChange={(e) => onChange({ ...value, responsible_person: e.target.value })}
              />
            )}
          </Field>
          <Field name="phone" label={t("pages.subcontractors.phone")} htmlFor={`${idPrefix}-phone`}>
            {() => (
              <Input
                id={`${idPrefix}-phone`}
                name="phone"
                type="tel"
                dir={value.phone ? "ltr" : undefined}
                maxLength={30}
                value={value.phone}
                onChange={(e) => onChange({ ...value, phone: e.target.value })}
              />
            )}
          </Field>
        </>
      ) : null}
      {contractState === "unavailable" ? (
        <Alert variant="warning">
          <AlertTriangle className="size-4" />
          <AlertDescription>{t("pages.subcontractors.contractUnavailable")}</AlertDescription>
        </Alert>
      ) : null}
      <Select
        name="contract"
        label={t("pages.subcontractors.contract")}
        value={contractRejected ? "" : value.contract}
        placeholder={t("pages.subcontractors.selectContract")}
        error={contractRejected ? t("pages.subcontractors.invalidContract") : undefined}
        onChange={(e) => onChange({ ...value, contract: e.target.value })}
        options={contractChoices}
      />
      {contractChanged ? (
        <Field
          name="change_reason"
          label={t("pages.subcontractors.contractChangeReason")}
          htmlFor={`${idPrefix}-change-reason`}
        >
          {() => (
            <Input
              id={`${idPrefix}-change-reason`}
              name="change_reason"
              maxLength={250}
              placeholder={t("pages.subcontractors.contractChangeReasonPlaceholder")}
              value={value.change_reason ?? ""}
              onChange={(e) => onChange({ ...value, change_reason: e.target.value })}
            />
          )}
        </Field>
      ) : null}
      <Select
        name="status"
        label={t("pages.subcontractors.status")}
        value={value.status}
        onChange={(e) => onChange({ ...value, status: e.target.value })}
        options={[
          { value: "active", label: t("pages.subcontractors.statusActive") },
          { value: "suspended", label: t("pages.subcontractors.statusSuspended") },
          { value: "completed", label: t("pages.subcontractors.statusCompleted") },
          { value: "terminated", label: t("pages.subcontractors.statusTerminated") },
        ]}
      />
    </div>
  );
}

export function contractPayload(value: string): string | null | undefined {
  if (value === KEEP_CONTRACT) return undefined;
  if (!value || value === NO_CONTRACT) return null;
  return value;
}
