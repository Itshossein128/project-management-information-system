import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Field, Input, Select } from "@/components/form";
import { ApiRequestError } from "@/app/lib/api-client";
import { fetchContractOptions } from "@/app/lib/api/subcontractors";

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
}

interface Props {
  projectId: string;
  value: SubcontractorFormValue;
  onChange: (next: SubcontractorFormValue) => void;
  contractState?: "linked" | "unlinked" | "unavailable";
  contractRejected?: boolean;
  mode: "create" | "edit";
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
  showContacts,
  idPrefix,
}: Props) {
  const { t } = useTranslation();
  const options = useQuery({
    queryKey: contractOptionsKey(projectId),
    queryFn: () => fetchContractOptions(projectId),
  });
  const contractChoices = [
    { value: NO_CONTRACT, label: t("pages.subcontractors.noContract") },
    ...(mode === "edit" && contractState === "unavailable"
      ? [{ value: KEEP_CONTRACT, label: t("pages.subcontractors.keepUnavailableContract") }]
      : []),
    ...(options.data?.results ?? [])
      .filter((row) => !contractRejected || row.id !== value.contract)
      .map((row) => ({
        value: row.id,
        label: row.contract_number || row.counterparty || row.id,
      })),
  ];

  return (
    <div className="space-y-4">
      <Field name="company_name" label={t("pages.subcontractors.companyName")} htmlFor={`${idPrefix}-company`}>
        {() => (
          <Input
            id={`${idPrefix}-company`}
            name="company_name"
            value={value.company_name}
            onChange={(e) => onChange({ ...value, company_name: e.target.value })}
            required
          />
        )}
      </Field>
      <Field name="discipline" label={t("pages.subcontractors.discipline")} htmlFor={`${idPrefix}-discipline`}>
        {() => (
          <Input
            id={`${idPrefix}-discipline`}
            name="discipline"
            value={value.discipline}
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
                value={value.phone}
                onChange={(e) => onChange({ ...value, phone: e.target.value })}
              />
            )}
          </Field>
        </>
      ) : null}
      {contractState === "unavailable" ? (
        <p className="text-sm text-warning-800">{t("pages.subcontractors.contractUnavailable")}</p>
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
