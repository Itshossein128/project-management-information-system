import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { useAuth } from "@/app/contexts/auth-context";
import {
  ProjectProvider,
  usePermission,
  useProject,
} from "@/app/contexts/project-context";
import {
  asList,
  createCommunicationPlan,
  createStakeholder,
  deleteStakeholder,
  restoreStakeholder,
  type DeletedStakeholderHistoryNotice,
  fetchCommunicationPlans,
  fetchStakeholderMatrix,
  fetchStakeholders,
  updateStakeholder,
  type StakeholderRow,
} from "@/app/lib/api/central-data";
import { ApiRequestError } from "@/app/lib/api-client";
import { PATHS } from "@/app/routeVars";
import { Input, Label, Select } from "@/components/form";
import { AccessDenied, NotFoundState } from "@/components/layout/empty-state";
import {
  Breadcrumb,
  LoadingSkeleton,
  PageHeader,
} from "@/components/layout/page-header";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/sprint-button";
import { useToast } from "@/components/ui/toast";

const ROLE_OPTIONS = (t: (k: string, d: string) => string) => [
  {
    value: "contractor",
    label: t("centralData.roleContractor", "پیمانکار"),
  },
  {
    value: "owner",
    label: t("centralData.roleOwner", "کارفرما"),
  },
  {
    value: "consultant",
    label: t("centralData.roleConsultant", "مشاور"),
  },
];

const STATUS_OPTIONS = (t: (k: string, d: string) => string) => [
  {
    value: "active",
    label: t("centralData.statusActive", "فعال"),
  },
  {
    value: "inactive",
    label: t("centralData.statusInactive", "غیرفعال"),
  },
];

function StakeholderForm({
  row,
  pending,
  error,
  submit,
}: {
  row?: StakeholderRow;
  pending: boolean;
  error: string;
  submit: (body: Record<string, unknown>) => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [entityType, setEntityType] = useState<string>(row?.entity_type ?? "");
  const [identity, setIdentity] = useState<string>(
    row?.contacts_redacted ? "" : (row?.identity_number ?? ""),
  );
  const label = (key: string) => t(`stakeholderIdentity.${key}`);
  const [name, setName] = useState<string>(row?.name ?? "");
  const [org, setOrg] = useState<string>(row?.organization_name ?? "");
  const [role, setRole] = useState<string>(row?.role ?? "");
  const [status, setStatus] = useState<string>(row?.status ?? "active");
  const [influence, setInfluence] = useState<string>(
    row?.influence?.toString() ?? "",
  );
  const [interest, setInterest] = useState<string>(
    row?.interest?.toString() ?? "",
  );
  const [email, setEmail] = useState<string>(
    row?.contacts_redacted ? "" : (row?.email ?? ""),
  );
  const [phone, setPhone] = useState<string>(
    row?.contacts_redacted ? "" : (row?.phone ?? ""),
  );
  const [relationshipOwner, setRelationshipOwner] = useState<string>(
    row?.relationship_owner ?? (row ? "" : (user?.id ?? "")),
  );
  const formBody = () => ({
    name,
    organization_name: org,
    entity_type: entityType,
    ...(!row?.contacts_redacted || identity.trim()
      ? { identity_number: identity }
      : {}),
    role: role || "",
    status,
    influence: influence ? Number(influence) : null,
    interest: interest ? Number(interest) : null,
    ...(!row?.contacts_redacted || email.trim() ? { email: email } : {}),
    ...(!row?.contacts_redacted || phone.trim() ? { phone: phone } : {}),
    relationship_owner: relationshipOwner || null,
  });
  const roleOptions = ROLE_OPTIONS(t);
  if (role && !roleOptions.some((o) => o.value === role))
    roleOptions.push({ value: role, label: role });
  const statusOptions = STATUS_OPTIONS(t);
  return (
    <div
      className="grid max-w-xl gap-2"
      data-testid={row ? "stakeholder-edit-form" : "stakeholder-create-form"}
    >
      {!row && (
        <h2 className="text-sm font-medium">
          {t("collab.addStakeholder", "Add stakeholder")}
        </h2>
      )}
      <Label>{t("centralData.name", "نام")}</Label>
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        data-testid="stakeholder-name"
      />
      <Label>{t("centralData.organization", "سازمان")}</Label>
      <Input value={org} onChange={(e) => setOrg(e.target.value)} />
      <Label htmlFor="entity-type">{label("entity_type")}</Label>
      <select
        className="h-10 rounded-md border bg-background px-3 text-sm"
        id="entity-type"
        data-testid="stakeholder-entity-type"
        value={entityType}
        onChange={(e) => setEntityType(e.target.value)}
      >
        <option value="">{label("entity_type")}</option>
        <option value="person">{label("person")}</option>
        <option value="organization">{label("organization")}</option>
      </select>
      <Label htmlFor="identity-number">
        {label(entityType ? entityType + "_id" : "identity_number")}
      </Label>
      <Input
        id="identity-number"
        data-testid="stakeholder-identity-number"
        inputMode="numeric"
        value={identity}
        onChange={(e) => setIdentity(e.target.value)}
      />
      <Select
        id="stakeholder-create-role"
        name="stakeholderRole"
        label={t("centralData.role", "نقش")}
        value={role}
        onChange={(e) => setRole(e.target.value)}
        placeholder={t("centralData.rolePlaceholder", "Select role")}
        options={roleOptions}
      />
      <Select
        id="stakeholder-create-status"
        name="stakeholderStatus"
        label={t("centralData.status", "وضعیت")}
        value={status}
        onChange={(e) => setStatus(e.target.value)}
        options={statusOptions}
      />
      <Label>{t("centralData.influence", "نفوذ (۱–۵)")}</Label>
      <Input
        value={influence}
        onChange={(e) => setInfluence(e.target.value)}
        inputMode="numeric"
      />
      <Label>{t("collab.interest", "Interest (1–5)")}</Label>
      <Input
        value={interest}
        onChange={(e) => setInterest(e.target.value)}
        inputMode="numeric"
      />
      <Label>{t("common.email", "Email")}</Label>
      <Input
        data-testid="stakeholder-email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Label>{t("common.phoneNumber", "Phone number")}</Label>
      <Input
        data-testid="stakeholder-phone"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
      />
      <Label>
        {t("collab.relationshipOwnerId", "Relationship owner (user ID)")}
      </Label>
      <Input
        value={relationshipOwner}
        onChange={(e) => setRelationshipOwner(e.target.value)}
      />
      {error && (
        <p
          role="alert"
          data-testid="stakeholder-duplicate-error"
          className="text-sm text-destructive"
        >
          {error}
        </p>
      )}
      <Button
        variant="primary"
        loading={pending}
        disabled={!name.trim() || pending}
        onClick={() => submit(formBody())}
        data-testid={
          row ? "stakeholder-edit-submit" : "stakeholder-create-submit"
        }
      >
        {row ? label("save") : t("common.add", "افزودن")}
      </Button>
    </div>
  );
}

function StakeholdersContent() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { projectId, project, isLoading } = useProject();
  const { has } = usePermission(projectId);
  const canView = has("view_project");
  const canEdit = has("edit_project");
  const toast = useToast();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<StakeholderRow | null>(null);
  const [notice, setNotice] = useState<DeletedStakeholderHistoryNotice | null>(
    null,
  );
  const [generation, setGeneration] = useState(0);
  const [error, setError] = useState("");
  const label = (key: string) => t(`stakeholderIdentity.${key}`);
  const [planAudience, setPlanAudience] = useState("");
  const [planMessage, setPlanMessage] = useState("");
  const [planFrequency, setPlanFrequency] = useState("");
  const [planChannel, setPlanChannel] = useState("");
  const [planStakeholderId, setPlanStakeholderId] = useState("");

  const { data, isLoading: listLoading } = useQuery({
    queryKey: ["stakeholders", projectId],
    queryFn: () => fetchStakeholders(projectId),
    enabled: canView && Boolean(projectId),
  });

  const { data: matrixData, isLoading: matrixLoading } = useQuery({
    queryKey: ["stakeholder-matrix", projectId],
    queryFn: () => fetchStakeholderMatrix(projectId),
    enabled: canView && Boolean(projectId),
  });

  const { data: plansData, isLoading: plansLoading } = useQuery({
    queryKey: ["communication-plans", projectId],
    queryFn: () => fetchCommunicationPlans(projectId),
    enabled: canView && Boolean(projectId),
  });

  const invalidateStakeholderQueries = () => {
    void qc.invalidateQueries({ queryKey: ["stakeholders", projectId] });
    void qc.invalidateQueries({ queryKey: ["project-contractors", projectId] });
    void qc.invalidateQueries({ queryKey: ["stakeholder-matrix", projectId] });
  };

  const [warning, setWarning] = useState(false);
  const lifecycle = useMutation({
    mutationFn: async ({ id, restore }: { id: string; restore: boolean }) => {
      if (restore) await restoreStakeholder(projectId, id);
      else await deleteStakeholder(projectId, id);
    },
    onSuccess: (_, { restore }) => {
      if (restore) setNotice(null);
      invalidateStakeholderQueries();
    },
    onError: (e: Error) =>
      toast.error(
        e instanceof ApiRequestError && e.code
          ? t(`stakeholderIdentity.${e.code}`, e.message)
          : e.message,
      ),
  });
  const write = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id?: string;
      body: Record<string, unknown>;
    }) =>
      id
        ? updateStakeholder(projectId, id, body)
        : createStakeholder(projectId, body),
    onMutate: () => setError(""),
    onSuccess: (result, { id }) => {
      setWarning(false);
      toast.success(
        id
          ? t("centralData.stakeholderUpdated")
          : t("centralData.stakeholderCreated"),
      );
      if (!id) {
        setGeneration((prev) => prev + 1);
        setNotice(result.deleted_history_notice ?? null);
      }
      setEditing(null);
      invalidateStakeholderQueries();
    },
    onError: (e: Error, { id }) => {
      const code = e instanceof ApiRequestError ? e.code : undefined;
      if (code === "stakeholder_possible_duplicate") {
        setWarning(true);
        return;
      }
      setWarning(false);
      const message = code
        ? t(`stakeholderIdentity.${code}`, e.message)
        : e.message;
      if (id && !editing) toast.error(message);
      else setError(message);
    },
  });

  const createPlan = useMutation({
    mutationFn: () =>
      createCommunicationPlan(projectId, {
        audience: planAudience,
        message: planMessage,
        frequency: planFrequency,
        channel_type: planChannel,
        owner: user?.id ?? null,
        stakeholder: planStakeholderId || null,
      }),
    onSuccess: () => {
      toast.success(
        t("collab.communicationPlanCreated", "Communication plan saved"),
      );
      setPlanAudience("");
      setPlanMessage("");
      setPlanFrequency("");
      setPlanChannel("");
      setPlanStakeholderId("");
      void qc.invalidateQueries({
        queryKey: ["communication-plans", projectId],
      });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading || listLoading || matrixLoading || plansLoading) {
    return <LoadingSkeleton rows={8} />;
  }
  if (!project) return <NotFoundState title={t("common.projectNotFound")} />;
  if (!canView) return <AccessDenied />;

  const rows = asList(data ?? []);
  const matrixCells = matrixData?.cells ?? [];
  const plans = plansData?.results ?? [];
  const roleOptions = ROLE_OPTIONS(t);
  const statusOptions = STATUS_OPTIONS(t);

  return (
    <div className="space-y-8" data-testid="stakeholders-page">
      <Dialog
        open={warning}
        onOpenChange={(open) => {
          if (!write.isPending) setWarning(open);
        }}
      >
        <DialogContent
          role="alertdialog"
          data-testid="stakeholder-duplicate-warning"
          aria-describedby={undefined}
        >
          <DialogTitle>{label("stakeholder_possible_duplicate")}</DialogTitle>
          <div className="flex flex-wrap gap-2">
            <Button
              data-testid="stakeholder-duplicate-cancel"
              disabled={write.isPending}
              onClick={() => setWarning(false)}
            >
              {label("cancel")}
            </Button>
            <Button
              data-testid="stakeholder-duplicate-confirm"
              variant="primary"
              loading={write.isPending}
              disabled={write.isPending}
              onClick={() => {
                const pending = write.variables;
                if (pending)
                  write.mutate({
                    ...pending,
                    body: { ...pending.body, confirm_duplicate: true },
                  });
              }}
            >
              {label("continue")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {notice && canEdit && has("view_deleted_stakeholders") && (
        <section
          role="status"
          data-testid="stakeholder-deleted-history-notice"
          className="space-y-2 rounded-md border p-4"
        >
          <p>{label("history")}</p>
          {notice.records.map((record) => (
            <div key={record.id} className="flex items-center gap-3">
              <span>
                {record.name} · {record.role}
              </span>
              <Button
                disabled={lifecycle.isPending}
                onClick={() => {
                  if (window.confirm(label("restoreConfirm")))
                    lifecycle.mutate({ id: record.id, restore: true });
                }}
              >
                {label("restore")}
              </Button>
            </div>
          ))}
          <Button variant="ghost" onClick={() => setNotice(null)}>
            {label("close")}
          </Button>
        </section>
      )}
      <PageHeader
        title={t("centralData.stakeholders", "ذینفعان")}
        subtitle={project.project_name}
        actions={
          canEdit ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="min-h-10 sm:min-h-9"
              onClick={() => {
                document
                  .getElementById("stakeholder-create-section")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              {t("centralData.addStakeholder", "افزودن ذینفع")}
            </Button>
          ) : undefined
        }
      />

      <ul className="divide-y rounded border">
        {rows.map((s) => (
          <li
            key={s.id}
            className="space-y-2 px-3 py-2 text-sm"
            data-testid={`stakeholder-row-${s.id}`}
          >
            <div className="flex flex-wrap justify-between gap-2">
              <span>
                {s.name}
                {s.organization_name ? ` — ${s.organization_name}` : ""}
              </span>
              <span className="text-muted-foreground">
                {s.influence != null ? `I=${s.influence}` : ""}
                {s.interest != null ? ` · Int=${s.interest}` : ""}
              </span>
            </div>
            <div className="text-xs text-muted-foreground">
              {s.relationship_owner
                ? `${t("collab.relationshipOwner", "Relationship owner")}: ${s.relationship_owner}`
                : null}
            </div>
            <div className="text-xs text-muted-foreground">
              {s.contacts_redacted ? (
                <span>
                  {t("collab.contactsRedacted", "Contact details hidden")}
                </span>
              ) : (
                <>
                  {s.identity_number && <bdi>{s.identity_number} · </bdi>}
                  {s.email ? `${t("common.email", "Email")}: ${s.email}` : ""}
                  {s.email && s.phone ? " · " : ""}
                  {s.phone
                    ? `${t("common.phoneNumber", "Phone")}: ${s.phone}`
                    : ""}
                </>
              )}
            </div>
            {canEdit ? (
              <div className="space-y-3 pt-2">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <Select
                    id={`stakeholder-role-${s.id}`}
                    name={`stakeholder-role-${s.id}`}
                    label={t("centralData.role", "نقش")}
                    value={s.role || ""}
                    onChange={(e) =>
                      write.mutate({ id: s.id, body: { role: e.target.value } })
                    }
                    options={
                      s.role && !roleOptions.some((o) => o.value === s.role)
                        ? [...roleOptions, { value: s.role, label: s.role }]
                        : roleOptions
                    }
                  />
                  <Select
                    id={`stakeholder-status-${s.id}`}
                    name={`stakeholder-status-${s.id}`}
                    label={t("centralData.status", "وضعیت")}
                    value={s.status || "active"}
                    onChange={(e) =>
                      write.mutate({ id: s.id, body: { status: e.target.value } })
                    }
                    options={statusOptions}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="min-h-10 flex-1 sm:min-h-8 sm:flex-none"
                    data-testid={`stakeholder-edit-${s.id}`}
                    disabled={write.isPending}
                    onClick={() => {
                      setError("");
                      setEditing(s);
                    }}
                  >
                    {label("edit")}
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    className="min-h-10 flex-1 sm:min-h-8 sm:flex-none"
                    data-testid={`stakeholder-delete-${s.id}`}
                    disabled={lifecycle.isPending}
                    onClick={() => {
                      if (window.confirm(label("deleteConfirm")))
                        lifecycle.mutate({ id: s.id, restore: false });
                    }}
                  >
                    {label("delete")}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="text-xs text-muted-foreground">
                {s.role ? `${t("centralData.role", "نقش")}: ${s.role}` : null}
                {s.role && s.status ? " · " : ""}
                {s.status
                  ? `${t("centralData.status", "وضعیت")}: ${s.status}`
                  : null}
              </div>
            )}
          </li>
        ))}
        {rows.length === 0 ? (
          <li className="px-3 py-4 text-sm text-muted-foreground">
            {t("centralData.noStakeholders", "ذینفعی ثبت نشده است.")}
          </li>
        ) : null}
      </ul>

      {matrixCells.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-medium">
            {t("collab.stakeholderMatrix", "Influence / interest matrix")}
          </h2>
          <div className="overflow-x-auto rounded border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-3 py-2 text-start">
                    {t("centralData.influence", "Influence")}
                  </th>
                  <th className="px-3 py-2 text-start">
                    {t("collab.interest", "Interest")}
                  </th>
                  <th className="px-3 py-2 text-start">
                    {t("centralData.stakeholders", "Stakeholders")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {matrixCells.map((cell) => (
                  <tr
                    key={`${cell.influence}-${cell.interest}`}
                    className="border-t"
                  >
                    <td className="px-3 py-2">{cell.influence}</td>
                    <td className="px-3 py-2">{cell.interest}</td>
                    <td className="px-3 py-2">
                      {cell.stakeholders.map((st) => st.name).join(", ") || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-sm font-medium">
          {t("collab.communicationPlans", "Communication plans")}
        </h2>
        <ul className="divide-y rounded border text-sm">
          {plans.map((p) => (
            <li key={p.id} className="space-y-1 px-3 py-2">
              <p className="font-medium">{p.audience}</p>
              <p className="text-muted-foreground">{p.message}</p>
              <p className="text-xs text-muted-foreground">
                {p.frequency}
                {p.channel_type ? ` · ${p.channel_type}` : ""}
              </p>
            </li>
          ))}
          {plans.length === 0 ? (
            <li className="px-3 py-4 text-muted-foreground">
              {t("collab.noCommunicationPlans", "No communication plans yet.")}
            </li>
          ) : null}
        </ul>
        {canEdit ? (
          <div className="grid max-w-xl gap-2">
            <Label>{t("collab.planAudience", "Audience")}</Label>
            <Input
              value={planAudience}
              onChange={(e) => setPlanAudience(e.target.value)}
            />
            <Label>{t("collab.planMessage", "Message")}</Label>
            <Input
              value={planMessage}
              onChange={(e) => setPlanMessage(e.target.value)}
            />
            <Label>{t("collab.planFrequency", "Frequency")}</Label>
            <Input
              value={planFrequency}
              onChange={(e) => setPlanFrequency(e.target.value)}
            />
            <Label>{t("collab.planChannel", "Channel")}</Label>
            <Input
              value={planChannel}
              onChange={(e) => setPlanChannel(e.target.value)}
            />
            <Label>
              {t("collab.planStakeholder", "Linked stakeholder (optional ID)")}
            </Label>
            <Input
              value={planStakeholderId}
              onChange={(e) => setPlanStakeholderId(e.target.value)}
            />
            <Button
              variant="primary"
              loading={createPlan.isPending}
              disabled={!planAudience || !planMessage || !planFrequency}
              onClick={() => createPlan.mutate()}
            >
              {t("common.add", "افزودن")}
            </Button>
          </div>
        ) : null}
      </section>

      {canEdit ? (
        <>
          {!editing && (
            <div id="stakeholder-create-section" className="scroll-mt-32">
            <StakeholderForm
              key={generation}
              pending={write.isPending}
              error={error}
              submit={(body) => write.mutate({ body })}
            />
            </div>
          )}
          {editing && (
            <Dialog
              open
              onOpenChange={(open) => {
                if (!open && !write.isPending) {
                  setEditing(null);
                  setError("");
                }
              }}
            >
              <DialogContent
                className="max-h-[90vh] overflow-y-auto"
                aria-describedby={undefined}
              >
                <DialogTitle>{label("edit")}</DialogTitle>
                {editing && (
                  <StakeholderForm
                    row={editing}
                    pending={write.isPending}
                    error={error}
                    submit={(body) => write.mutate({ id: editing.id, body })}
                  />
                )}
              </DialogContent>
            </Dialog>
          )}
        </>
      ) : null}
    </div>
  );
}

export default function ProjectStakeholdersPage() {
  const { t } = useTranslation();
  const { projectId } = useParams();
  return (
    <ProjectProvider projectId={projectId!}>
      <main className="page-main page-shell mx-auto px-4 py-8">
        <Breadcrumb
          items={[
            { label: t("project.title"), href: `/${PATHS.PROJECT}` },
            {
              label: t("centralData.stakeholders", "ذینفعان"),
            },
          ]}
        />
        <StakeholdersContent key={projectId} />
      </main>
    </ProjectProvider>
  );
}
