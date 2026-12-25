import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/app/contexts/auth-context";
import { ROLES } from "@/config/roles";
import {
  asList,
  createContractType,
  createMeasurementUnit,
  createOrganizationUnit,
  fetchContractTypes,
  fetchMeasurementUnits,
  fetchOrganizationUnits,
  updateMeasurementUnitAvailability,
} from "@/app/lib/api/central-data";
import { measurementUnitLabel } from "@/app/lib/measurement-units";
import { Breadcrumb, PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/sprint-button";
import { Input } from "@/components/form";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildSettingsOrgRefsTour } from "@/components/tour/completed-tours";

export default function SettingsOrgRefsPage() {
  const { t, i18n } = useTranslation();
  const tourSteps = useMemo(() => buildSettingsOrgRefsTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "settings-org-refs",
    steps: tourSteps,
    autoStart: false,
  });
  const { user, hasRole } = useAuth();
  const canManage =
    Boolean(user?.is_superuser) ||
    hasRole(ROLES.ADMIN) ||
    hasRole(ROLES.HR) ||
    hasRole(ROLES.BUSINESS_SETUP);
  const toast = useToast();
  const qc = useQueryClient();

  const [unitCode, setUnitCode] = useState("");
  const [unitName, setUnitName] = useState("");
  const [typeCode, setTypeCode] = useState("");
  const [typeNameFa, setTypeNameFa] = useState("");
  const [typeNameEn, setTypeNameEn] = useState("");
  const [measureName, setMeasureName] = useState("");
  const [measureSymbol, setMeasureSymbol] = useState("");

  const { data: unitsRaw, isLoading: unitsLoading } = useQuery({
    queryKey: ["organization-units"],
    queryFn: fetchOrganizationUnits,
  });
  const units = asList(unitsRaw ?? []);

  const { data: typesRaw, isLoading: typesLoading } = useQuery({
    queryKey: ["contract-types"],
    queryFn: fetchContractTypes,
  });
  const types = asList(typesRaw ?? []);

  const { data: measuresRaw, isLoading: measuresLoading } = useQuery({
    queryKey: ["measurement-units"],
    queryFn: fetchMeasurementUnits,
  });
  const measures = asList(measuresRaw ?? []);

  const createUnit = useMutation({
    mutationFn: () =>
      createOrganizationUnit({ code: unitCode.trim(), name: unitName.trim() }),
    onSuccess: () => {
      toast.success(t("centralData.unitCreated", "واحد سازمانی ایجاد شد"));
      setUnitCode("");
      setUnitName("");
      void qc.invalidateQueries({ queryKey: ["organization-units"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createType = useMutation({
    mutationFn: () =>
      createContractType({
        code: typeCode.trim(),
        name_fa: typeNameFa.trim(),
        name_en: typeNameEn.trim() || typeNameFa.trim(),
        is_active: true,
      }),
    onSuccess: () => {
      toast.success(t("centralData.typeCreated", "نوع قرارداد ایجاد شد"));
      setTypeCode("");
      setTypeNameFa("");
      setTypeNameEn("");
      void qc.invalidateQueries({ queryKey: ["contract-types"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createMeasure = useMutation({
    mutationFn: () =>
      createMeasurementUnit({
        unit_name: measureName.trim(),
        unit_symbol: measureSymbol.trim(),
      }),
    onSuccess: () => {
      toast.success(t("centralData.measureCreated", "واحد اندازه‌گیری ایجاد شد"));
      setMeasureName("");
      setMeasureSymbol("");
      void qc.invalidateQueries({ queryKey: ["measurement-units"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const setMeasureAvailability = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      updateMeasurementUnitAvailability(id, isActive),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["measurement-units"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <main
      className="page-main page-shell mx-auto max-w-4xl px-4 py-8"
      data-testid="org-refs-page"
    >
      <Breadcrumb
        items={[
          { label: t("nav.settings", "تنظیمات") },
          { label: t("centralData.orgRefs", "مراجع سازمانی") },
        ]}
      />
      <PageHeader
        title={t("centralData.orgRefs", "مراجع سازمانی")}
        actions={<ProductTourButton onClick={startTour} />}
        subtitle={
          canManage
            ? t(
                "centralData.orgRefsSubtitle",
                "واحدهای سازمانی، انواع قرارداد و واحدهای اندازه‌گیری",
              )
            : `${t(
                "centralData.orgRefsSubtitle",
                "واحدهای سازمانی، انواع قرارداد و واحدهای اندازه‌گیری",
              )} — ${t("common.readOnly")}`
        }
      />

      <section className="mb-10 space-y-4" data-tour="org-refs-units">
        <h2 className="text-base font-semibold">
          {t("centralData.organizationUnits", "واحدهای سازمانی")}
        </h2>
        {canManage ? (
        <form
          className="grid gap-3 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!unitCode.trim() || !unitName.trim()) return;
            createUnit.mutate();
          }}
        >
          <div>
            <Label htmlFor="org-unit-code">{t("centralData.code", "کد")}</Label>
            <Input
              id="org-unit-code"
              data-testid="org-unit-code"
              value={unitCode}
              onChange={(e) => setUnitCode(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="org-unit-name">{t("centralData.name", "نام")}</Label>
            <Input
              id="org-unit-name"
              data-testid="org-unit-name"
              value={unitName}
              onChange={(e) => setUnitName(e.target.value)}
              required
            />
          </div>
          <div className="flex items-end">
            <Button
              type="submit"
              data-testid="org-unit-create-btn"
              loading={createUnit.isPending}
            >
              {t("common.create", "ایجاد")}
            </Button>
          </div>
        </form>
        ) : null}
        {unitsLoading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
        ) : (
          <ul
            className="divide-y divide-border rounded-lg border border-border"
            data-testid="org-unit-list"
          >
            {units.map((u) => (
              <li key={u.id} className="px-4 py-2 text-sm">
                {u.code} — {u.name}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4" data-tour="org-refs-contract-types">
        <h2 className="text-base font-semibold">
          {t("centralData.contractTypes", "انواع قرارداد")}
        </h2>
        {canManage ? (
        <form
          className="grid gap-3 sm:grid-cols-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!typeCode.trim() || !typeNameFa.trim()) return;
            createType.mutate();
          }}
        >
          <div>
            <Label htmlFor="contract-type-code">{t("centralData.code", "کد")}</Label>
            <Input
              id="contract-type-code"
              data-testid="contract-type-code"
              value={typeCode}
              onChange={(e) => setTypeCode(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="contract-type-name-fa">
              {t("centralData.nameFa", "نام فارسی")}
            </Label>
            <Input
              id="contract-type-name-fa"
              data-testid="contract-type-name-fa"
              value={typeNameFa}
              onChange={(e) => setTypeNameFa(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="contract-type-name-en">
              {t("centralData.nameEn", "نام انگلیسی")}
            </Label>
            <Input
              id="contract-type-name-en"
              data-testid="contract-type-name-en"
              value={typeNameEn}
              onChange={(e) => setTypeNameEn(e.target.value)}
            />
          </div>
          <div className="flex items-end">
            <Button
              type="submit"
              data-testid="contract-type-create-btn"
              loading={createType.isPending}
            >
              {t("common.create", "ایجاد")}
            </Button>
          </div>
        </form>
        ) : null}
        {typesLoading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
        ) : (
          <ul
            className="divide-y divide-border rounded-lg border border-border"
            data-testid="contract-type-list"
          >
            {types.map((ct) => (
              <li key={ct.id} className="px-4 py-2 text-sm">
                {ct.code} — {i18n.language === "en" ? ct.name_en || ct.name_fa : ct.name_fa || ct.name_en}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="measurement-units" data-tour="org-refs-measures" className="mt-10 space-y-4">
        <h2 className="text-base font-semibold">
          {t("centralData.measurementUnits", "واحدهای اندازه‌گیری")}
        </h2>
        {canManage ? (
        <form
          className="grid gap-3 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!measureName.trim()) return;
            createMeasure.mutate();
          }}
        >
          <div>
            <Label htmlFor="measure-name">{t("centralData.name", "نام")}</Label>
            <Input
              id="measure-name"
              data-testid="measure-name"
              value={measureName}
              onChange={(e) => setMeasureName(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="measure-symbol">{t("centralData.symbol", "نماد")}</Label>
            <Input
              id="measure-symbol"
              data-testid="measure-symbol"
              value={measureSymbol}
              onChange={(e) => setMeasureSymbol(e.target.value)}
            />
          </div>
          <div className="flex items-end">
            <Button
              type="submit"
              data-testid="measure-create-btn"
              loading={createMeasure.isPending}
            >
              {t("common.create", "ایجاد")}
            </Button>
          </div>
        </form>
        ) : null}
        {measuresLoading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
        ) : (
          <ul
            className="divide-y divide-border rounded-lg border border-border"
            data-testid="measure-list"
          >
            {measures.map((unit) => (
              <li key={unit.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <span>
                  {measurementUnitLabel(unit, t)}
                  {unit.is_active === false ? (
                    <span className="ms-2 text-muted-foreground">{t("centralData.measurementUnitInactive")}</span>
                  ) : null}
                </span>
                {canManage ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="min-h-10 shrink-0 sm:min-h-8"
                    disabled={setMeasureAvailability.isPending}
                    onClick={() => setMeasureAvailability.mutate({
                      id: unit.id,
                      isActive: unit.is_active === false,
                    })}
                  >
                    {t(unit.is_active === false
                      ? "centralData.enableMeasurementUnit"
                      : "centralData.disableMeasurementUnit")}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
