import { Fragment, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronUp, Lock, Pencil, Trash2 } from "lucide-react";
import type { StakeholderIssueCode, StakeholderRow } from "@/app/lib/api/central-data";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  formatIssueLabel,
  formatRoleLabel,
  getRoleBadgeVariant,
} from "./stakeholder-roles";

function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 768px)").matches : true,
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const listener = (e: MediaQueryListEvent) => setDesktop(e.matches);
    setDesktop(mq.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);
  return desktop;
}

export interface StakeholderRegisterListProps {
  rows: StakeholderRow[];
  canEdit: boolean;
  canViewSensitive: boolean;
  busy: boolean;
  onEdit: (row: StakeholderRow, invoker?: HTMLElement | null) => void;
  onDeleteRequest: (row: StakeholderRow, invoker?: HTMLElement | null) => void;
}

export function StakeholderRegisterList({
  rows,
  canEdit,
  canViewSensitive,
  busy,
  onEdit,
  onDeleteRequest,
}: StakeholderRegisterListProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language?.startsWith("en") ? "en-US" : "fa-IR";
  const fmt = (n: number) => new Intl.NumberFormat(locale).format(n);
  const isDesktop = useIsDesktop();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string) =>
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  const entityLabel = (et: string) => {
    if (et === "person") return t("stakeholderIdentity.person", "شخص حقیقی");
    if (et === "organization") return t("stakeholderIdentity.organization", "شخص حقوقی / سازمان");
    return "—";
  };

  const renderContact = (s: StakeholderRow) => {
    if (!canViewSensitive || s.contacts_redacted) {
      return (
        <Badge
          variant="neutral"
          size="sm"
          icon={<Lock className="size-3" />}
          label={t("collab.contactsRedacted", "تماس محرمانه")}
          data-testid={`stakeholder-redacted-${s.id}`}
        />
      );
    }
    const hasAny = Boolean(s.phone || s.email || s.identity_number);
    if (!hasAny) {
      return <span className="text-xs text-muted-foreground">—</span>;
    }
    return (
      <div className="space-y-0.5 text-xs">
        {s.phone ? (
          <div dir="ltr" className="text-start font-mono text-[11px]">
            <bdi>{s.phone}</bdi>
          </div>
        ) : null}
        {s.email ? (
          <div dir="ltr" className="text-start text-muted-foreground">
            <bdi>{s.email}</bdi>
          </div>
        ) : null}
        {s.identity_number ? (
          <div dir="ltr" className="text-start font-mono text-[11px] text-muted-foreground">
            <bdi>{s.identity_number}</bdi>
          </div>
        ) : null}
      </div>
    );
  };

  const renderOwner = (s: StakeholderRow) => {
    if (!s.relationship_owner) {
      return (
        <span className="text-xs text-muted-foreground">
          {t("stakeholderRegister.unassigned", "تعیین نشده")}
        </span>
      );
    }
    return (
      <div className="space-y-1">
        <div className="text-xs font-medium text-foreground">
          {s.relationship_owner_name || t("stakeholderRegister.unassigned", "تعیین نشده")}
        </div>
        {s.relationship_owner_active === false ? (
          <Badge
            variant="warning"
            size="sm"
            label={t("stakeholderRegister.ownerNeedsReview", "عضویت غیرفعال")}
          />
        ) : null}
      </div>
    );
  };

  const visibleIssues = (s: StakeholderRow): StakeholderIssueCode[] =>
    (s.quality_issues ?? []).filter(
      (code) => canViewSensitive || (code !== "no_contact" && code !== "invalid_contact"),
    );

  if (isDesktop) {
    return (
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="stakeholder-table-caption"
        className="velora-surface overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <table className="w-full text-sm tabular-nums" data-testid="stakeholder-table">
          <caption id="stakeholder-table-caption" className="sr-only">
            {t("stakeholderRegister.tableCaption", "فهرست ذی‌نفعان پروژه")}
          </caption>
          <thead className="border-b border-border/80 bg-muted/60 text-xs font-semibold text-muted-foreground">
            <tr>
              <th scope="col" className="px-3.5 py-3 text-start">
                {t("stakeholderRegister.colName", "نام و سازمان")}
              </th>
              <th scope="col" className="px-3.5 py-3 text-start">
                {t("stakeholderRegister.colType", "نوع")}
              </th>
              <th scope="col" className="px-3.5 py-3 text-start">
                {t("stakeholderRegister.colRole", "نقش")}
              </th>
              <th scope="col" className="px-3.5 py-3 text-start">
                {t("stakeholderRegister.colStatus", "وضعیت")}
              </th>
              <th scope="col" className="px-3.5 py-3 text-start">
                {t("stakeholderRegister.colOwner", "مسئول رابطه")}
              </th>
              <th scope="col" className="px-3.5 py-3 text-center">
                {t("stakeholderRegister.colScores", "نفوذ / علاقه")}
              </th>
              <th scope="col" className="px-3.5 py-3 text-start">
                {t("stakeholderRegister.colContact", "اطلاعات تماس")}
              </th>
              <th scope="col" className="px-3.5 py-3 text-start">
                {t("stakeholderRegister.colQuality", "کیفیت داده")}
              </th>
              <th scope="col" className="px-3.5 py-3 text-end">
                {t("stakeholderRegister.colActions", "عملیات")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {rows.map((s) => {
              const issues = visibleIssues(s);
              const isOpen = Boolean(expanded[s.id]);
              return (
                <Fragment key={s.id}>
                  <tr
                    data-testid={`stakeholder-row-${s.id}`}
                    className="align-top transition-colors duration-150 hover:bg-muted/40 dark:hover:bg-muted/25"
                  >
                    <th scope="row" className="px-3.5 py-3 text-start font-normal">
                      <div className="font-semibold text-foreground">{s.name}</div>
                      {s.organization_name ? (
                        <div className="text-xs text-muted-foreground">{s.organization_name}</div>
                      ) : null}
                      {s.communication_need ? (
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => toggleExpand(s.id)}
                          className="mt-1 inline-flex items-center gap-1 rounded-sm text-[11px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {isOpen ? (
                            <ChevronUp className="size-3" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="size-3" aria-hidden="true" />
                          )}
                          {t("stakeholderRegister.detailsToggle", "جزئیات")}
                        </button>
                      ) : null}
                    </th>
                    <td className="px-3.5 py-3 text-xs text-muted-foreground">
                      {entityLabel(s.entity_type)}
                    </td>
                    <td className="px-3.5 py-3">
                      <Badge
                        variant={getRoleBadgeVariant(s.role)}
                        size="sm"
                        dot={false}
                        label={formatRoleLabel(s.role, t)}
                      />
                    </td>
                    <td className="px-3.5 py-3">
                      <Badge
                        variant={s.status === "active" ? "success" : "neutral"}
                        size="sm"
                        label={
                          s.status === "active"
                            ? t("centralData.statusActive", "فعال")
                            : t("centralData.statusInactive", "غیرفعال")
                        }
                      />
                    </td>
                    <td className="px-3.5 py-3">{renderOwner(s)}</td>
                    <td className="px-3.5 py-3 text-center text-xs font-medium">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <span>{s.influence != null ? fmt(s.influence) : "—"}</span>
                        <span className="text-muted-foreground" aria-hidden="true">/</span>
                        <span>{s.interest != null ? fmt(s.interest) : "—"}</span>
                      </span>
                    </td>
                    <td className="px-3.5 py-3">{renderContact(s)}</td>
                    <td className="px-3.5 py-3">
                      {issues.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {issues.map((issue) => (
                            <Badge
                              key={issue}
                              variant={issue === "invalid_contact" ? "danger" : "warning"}
                              size="sm"
                              dot={false}
                              label={formatIssueLabel(issue, t)}
                            />
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3.5 py-3">
                      {canEdit ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            data-testid={`stakeholder-edit-${s.id}`}
                            disabled={busy}
                            onClick={(e) => onEdit(s, e.currentTarget)}
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                            <span>{t("stakeholderIdentity.edit", "ویرایش")}</span>
                          </Button>
                          <Button
                            type="button"
                            variant="subtle-destructive"
                            size="sm"
                            data-testid={`stakeholder-delete-${s.id}`}
                            disabled={busy}
                            onClick={(e) => onDeleteRequest(s, e.currentTarget)}
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                            <span>{t("stakeholderIdentity.delete", "حذف")}</span>
                          </Button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                  {isOpen && s.communication_need ? (
                    <tr className="bg-muted/20">
                      <td colSpan={9} className="px-4 py-2.5 text-xs">
                        <span className="font-semibold text-foreground">
                          {t("stakeholderRegister.communicationNeed", "نیاز ارتباطی")}:{" "}
                        </span>
                        <span className="text-muted-foreground">{s.communication_need}</span>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  // Mobile card layout (<768px)
  return (
    <ul className="space-y-3" data-testid="stakeholder-card-list">
      {rows.map((s) => {
        const issues = visibleIssues(s);
        const isOpen = Boolean(expanded[s.id]);
        return (
          <li
            key={s.id}
            data-testid={`stakeholder-row-${s.id}`}
            className="velora-surface space-y-3 p-4 text-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-foreground [overflow-wrap:anywhere]">{s.name}</div>
                {s.organization_name ? (
                  <div className="text-xs text-muted-foreground">{s.organization_name}</div>
                ) : null}
              </div>
              <Badge
                variant={s.status === "active" ? "success" : "neutral"}
                size="sm"
                label={
                  s.status === "active"
                    ? t("centralData.statusActive", "فعال")
                    : t("centralData.statusInactive", "غیرفعال")
                }
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                variant={getRoleBadgeVariant(s.role)}
                size="sm"
                dot={false}
                label={formatRoleLabel(s.role, t)}
              />
              {s.entity_type ? (
                <Badge variant="outline" size="sm" dot={false} label={entityLabel(s.entity_type)} />
              ) : null}
              <Badge
                variant="neutral"
                size="sm"
                dot={false}
                className="tabular-nums"
                label={`${t("stakeholderRegister.colScores", "نفوذ / علاقه")}: ${s.influence != null ? fmt(s.influence) : "—"} / ${s.interest != null ? fmt(s.interest) : "—"}`}
              />
            </div>

            <div className="grid grid-cols-1 gap-2 border-t border-border/70 pt-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">
                  {t("stakeholderRegister.colOwner", "مسئول رابطه")}:
                </span>
                <div>{renderOwner(s)}</div>
              </div>
              <div className="flex items-start justify-between gap-2">
                <span className="text-muted-foreground">
                  {t("stakeholderRegister.colContact", "اطلاعات تماس")}:
                </span>
                <div>{renderContact(s)}</div>
              </div>
            </div>

            {issues.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {issues.map((issue) => (
                  <Badge
                    key={issue}
                    variant={issue === "invalid_contact" ? "danger" : "warning"}
                    size="sm"
                    dot={false}
                    label={formatIssueLabel(issue, t)}
                  />
                ))}
              </div>
            ) : null}

            {s.communication_need ? (
              <div>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => toggleExpand(s.id)}
                  className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-primary"
                >
                  {isOpen ? (
                    <ChevronUp className="size-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="size-3.5" aria-hidden="true" />
                  )}
                  {t("stakeholderRegister.detailsToggle", "جزئیات")}
                </button>
                {isOpen ? (
                  <p className="mt-1 rounded-md bg-muted/40 p-2 text-xs text-muted-foreground">
                    <strong className="text-foreground">
                      {t("stakeholderRegister.communicationNeed", "نیاز ارتباطی")}:{" "}
                    </strong>
                    {s.communication_need}
                  </p>
                ) : null}
              </div>
            ) : null}

            {canEdit ? (
              <div className="flex items-center gap-2 border-t border-border/70 pt-2.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11 flex-1"
                  data-testid={`stakeholder-edit-${s.id}`}
                  disabled={busy}
                  onClick={(e) => onEdit(s, e.currentTarget)}
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                  <span>{t("stakeholderIdentity.edit", "ویرایش")}</span>
                </Button>
                <Button
                  type="button"
                  variant="subtle-destructive"
                  size="sm"
                  className="min-h-11 flex-1"
                  data-testid={`stakeholder-delete-${s.id}`}
                  disabled={busy}
                  onClick={(e) => onDeleteRequest(s, e.currentTarget)}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  <span>{t("stakeholderIdentity.delete", "حذف")}</span>
                </Button>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
