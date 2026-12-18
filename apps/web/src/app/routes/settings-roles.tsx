import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  createProjectRole,
  deleteProjectRole,
  fetchPermissionCatalog,
  fetchProjectRoles,
  fetchRoleImpact,
  groupPermissionsByModule,
  PERMISSION_MODULE_ORDER,
  setProjectRolePermissions,
  type ProjectRole,
} from "@/app/lib/api/roles";
import {
  AVAILABLE_PROJECT_ROLE_CODES,
  formatRoleDescription,
  formatRoleLabel,
} from "@/app/lib/role-labels";
import { Breadcrumb, PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/sprint-button";
import { Input, Select } from "@/components/form";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/overlay/modal";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/app/contexts/auth-context";
import { ROLES } from "@/config/roles";
import { formatPermissionLabel } from "@/app/lib/permission-labels";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildSettingsRolesTour } from "@/components/tour/completed-tours";

export default function SettingsRolesPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const { hasRole } = useAuth();
  const canManage = hasRole(ROLES.ADMIN) || hasRole(ROLES.HR);
  const tourSteps = useMemo(() => buildSettingsRolesTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "settings-roles",
    steps: tourSteps,
    autoStart: false,
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftPermissions, setDraftPermissions] = useState<Set<string>>(
    new Set(),
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [roleName, setRoleName] = useState("");
  const [description, setDescription] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ProjectRole | null>(null);

  const { data: roles = [], isLoading: rolesLoading } = useQuery({
    queryKey: ["project-roles"],
    queryFn: fetchProjectRoles,
  });

  const { data: catalog = [] } = useQuery({
    queryKey: ["permission-catalog"],
    queryFn: fetchPermissionCatalog,
  });

  const selectedRole = roles.find((r) => r.id === selectedId) ?? null;
  const grouped = useMemo(() => groupPermissionsByModule(catalog), [catalog]);
  const existingRoleNames = useMemo(
    () => new Set(roles.map((r) => r.role_name)),
    [roles],
  );
  const roleOptions = useMemo(
    () =>
      AVAILABLE_PROJECT_ROLE_CODES.map((code) => ({
        value: code,
        label: formatRoleLabel(code, t),
        disabled: existingRoleNames.has(code),
      })),
    [existingRoleNames, t],
  );

  const handleRoleSelect = (code: string) => {
    setRoleName(code);
    setDescription(formatRoleDescription(code, "", t));
  };

  const selectRole = (role: ProjectRole) => {
    setSelectedId(role.id);
    setDraftPermissions(new Set(role.permissions));
  };

  const togglePermission = (codename: string) => {

    if (selectedRole?.is_system) return;
    setDraftPermissions((prev) => {
      const next = new Set(prev);
      if (next.has(codename)) next.delete(codename);
      else next.add(codename);
      return next;
    });
  };

  const allPermissionCodenames = useMemo(
    () => catalog.map((p) => p.codename),
    [catalog],
  );
  const allPermissionsSelected =
    allPermissionCodenames.length > 0 &&
    allPermissionCodenames.every((c) => draftPermissions.has(c));

  const toggleAllPermissions = () => {
    if (selectedRole?.is_system) return;
    setDraftPermissions(
      allPermissionsSelected ? new Set() : new Set(allPermissionCodenames),
    );
  };

  const createMutation = useMutation({
    mutationFn: () =>
      createProjectRole({
        role_name: roleName.trim(),
        description: description.trim(),
        permissions: [],
      }),
    onSuccess: (role) => {
      toast.success(t("roles.createSuccess"));
      setCreateOpen(false);
      setRoleName("");
      setDescription("");
      void qc.invalidateQueries({ queryKey: ["project-roles"] });
      selectRole(role);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const savePermissionsMutation = useMutation({
    mutationFn: async () => {
      const impact = await fetchRoleImpact(selectedId!);
      if (impact.assignment_count > 0) {
        const proceed = window.confirm(
          t("roles.impactConfirm", { count: impact.assignment_count }),
        );
        if (!proceed) {
          throw new Error("cancelled");
        }
      }
      return setProjectRolePermissions(selectedId!, [...draftPermissions]);
    },
    onSuccess: () => {
      toast.success(t("roles.updateSuccess"));
      void qc.invalidateQueries({ queryKey: ["project-roles"] });
    },
    onError: (e: Error) => {
      if (e.message !== "cancelled") toast.error(e.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteProjectRole(id),
    onSuccess: () => {
      toast.success(t("roles.deleteSuccess"));
      setDeleteTarget(null);
      setSelectedId(null);
      void qc.invalidateQueries({ queryKey: ["project-roles"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!canManage) {
    return (
      <main className='page-main page-shell mx-auto max-w-4xl px-4 py-8'>
        <p className='text-muted-foreground'>{t("hrUsers.forbiddenBody")}</p>
      </main>
    );
  }

  return (
    <main className='page-main page-shell mx-auto  px-4 py-8'>
      <Breadcrumb
        items={[
          { label: t("settings.title") },
          { label: t("roles.breadcrumb") },
        ]}
      />
      <div data-tour="settings-roles-header">
        <PageHeader
          title={t("roles.title")}
          subtitle={t("roles.subtitle")}
          actions={
            <div className='flex flex-wrap items-center gap-2'>
              <ProductTourButton onClick={startTour} />
              <Button variant='primary' onClick={() => setCreateOpen(true)}>
                {t("roles.create")}
              </Button>
            </div>
          }
        />
      </div>

      <div className='grid gap-6 lg:grid-cols-[280px_1fr]'>
        <aside className='rounded-lg border border-border' data-tour="settings-roles-list">
          {rolesLoading ? (
            <p className='p-4 text-sm text-muted-foreground'>
              {t("templates.loading")}
            </p>
          ) : (
            <ul className='divide-y divide-border'>
              {roles.map((role) => {
                const description = formatRoleDescription(
                  role.role_name,
                  role.description,
                  t,
                );
                return (
                <li key={role.id}>
                  <button
                    type='button'
                    onClick={() => selectRole(role)}
                    className={`flex w-full items-start gap-2 px-4 py-3 text-start text-sm transition-colors hover:bg-muted/50 ${
                      selectedId === role.id ? "bg-primary/5" : ""
                    }`}
                  >
                    {role.is_system ? (
                      <Lock className='mt-0.5 size-4 shrink-0 text-muted-foreground' />
                    ) : null}
                    <span className='min-w-0 flex-1'>
                      <span className='font-medium'>
                        {formatRoleLabel(role.role_name, t)}
                      </span>
                      {description ? (
                        <span className='mt-0.5 block text-xs text-muted-foreground line-clamp-2'>
                          {description}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
                );
              })}
            </ul>
          )}
        </aside>

        <section className='rounded-lg border border-border p-4' data-tour="settings-roles-matrix">
          {!selectedRole ? (
            <p className='text-sm text-muted-foreground'>
              {t("roles.selectRole")}
            </p>
          ) : (
            <div className='space-y-4'>
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <div>
                  <h2 className='text-lg font-semibold'>
                    {formatRoleLabel(selectedRole.role_name, t)}
                  </h2>
                  <Badge
                    variant={selectedRole.is_system ? "neutral" : "info"}
                    label={
                      selectedRole.is_system
                        ? t("roles.systemRole")
                        : t("roles.customRole")
                    }
                  />
                </div>
                {!selectedRole.is_system ? (
                  <Button
                    variant='ghost'
                    size='sm'
                    onClick={async () => {
                      const impact = await fetchRoleImpact(selectedRole.id);
                      if (impact.assignment_count > 0) {
                        toast.error(
                          t("roles.deleteBlocked", { count: impact.assignment_count }),
                        );
                        return;
                      }
                      setDeleteTarget(selectedRole);
                    }}
                  >
                    <Trash2 className='size-4 text-destructive' />
                    {t("roles.delete")}
                  </Button>
                ) : null}
              </div>

              {selectedRole.is_system ? (
                <p className='text-sm text-muted-foreground'>
                  {t("roles.systemReadOnly")}
                </p>
              ) : null}

              <div className='flex items-center justify-between gap-2'>
                <h3 className='font-medium'>{t("roles.permissions")}</h3>
                {!selectedRole.is_system ? (
                  <Button
                    type='button'
                    variant='ghost'
                    size='sm'
                    onClick={toggleAllPermissions}
                  >
                    {allPermissionsSelected
                      ? t("roles.deselectAll")
                      : t("roles.selectAll")}
                  </Button>
                ) : null}
              </div>
              <div className='space-y-4'>
                {PERMISSION_MODULE_ORDER.map((mod) => {
                  const items = grouped[mod];
                  if (!items?.length) return null;
                  return (
                    <div key={mod}>
                      <p className='mb-2 text-sm font-medium text-muted-foreground'>
                        {t(`roles.modules.${mod}`)}
                      </p>
                      <div className='grid gap-2 sm:grid-cols-2'>
                        {items.map((p) => (
                          <label
                            key={p.codename}
                            className={`flex items-center gap-2 rounded border border-border px-3 py-2 text-sm ${
                              selectedRole.is_system
                                ? "opacity-60"
                                : "cursor-pointer"
                            }`}
                          >
                            <input
                              type='checkbox'
                              checked={draftPermissions.has(p.codename)}
                              disabled={selectedRole.is_system}
                              onChange={() => togglePermission(p.codename)}
                            />
                            <span>{formatPermissionLabel(p.codename, p.label, t)}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {!selectedRole.is_system ? (
                <div className='flex justify-end pt-2'>
                  <Button
                    variant='primary'
                    loading={savePermissionsMutation.isPending}
                    onClick={() => savePermissionsMutation.mutate()}
                  >
                    {t("roles.savePermissions")}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </section>
      </div>

      <Modal
        open={createOpen}
        onOpenChange={setCreateOpen}
        title={t("roles.createTitle")}
        idBase='createRole'
        className='max-w-lg'
      >
        <div className='space-y-4'>
          <Select
            name='roleName'
            label={`${t("roles.roleName")} *`}
            value={roleName || undefined}
            placeholder={t("roles.roleNamePlaceholder")}
            options={roleOptions}
            onChange={(e) => handleRoleSelect(e.target.value)}
          />
          <div>
            <Label>{t("roles.description")}</Label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className='flex justify-end gap-2'>
            <Button variant='ghost' onClick={() => setCreateOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant='primary'
              loading={createMutation.isPending}
              disabled={!roleName.trim()}
              onClick={() => createMutation.mutate()}
            >
              {t("common.create")}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={t("roles.deleteTitle")}
        idBase='deleteRole'
      >
        <p className='mb-4 text-sm'>
          {t("roles.deleteConfirm", {
            name: deleteTarget
              ? formatRoleLabel(deleteTarget.role_name, t)
              : "",
          })}
        </p>
        <div className='flex justify-end gap-2'>
          <Button variant='ghost' onClick={() => setDeleteTarget(null)}>
            {t("common.cancel")}
          </Button>
          <Button
            variant='danger'
            loading={deleteMutation.isPending}
            onClick={() =>
              deleteTarget && deleteMutation.mutate(deleteTarget.id)
            }
          >
            {t("roles.delete")}
          </Button>
        </div>
      </Modal>
    </main>
  );
}
