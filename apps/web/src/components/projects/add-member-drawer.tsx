import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Mail,
  Search,
  Shield,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  addMember,
  cancelInvitation,
  clearMemberPermissionOverride,
  connectInvitation,
  createOrganizationalUser,
  fetchMemberPermissions,
  fetchSelectablePositions,
  lookupUsers,
  setMemberPermissionOverride,
  updateMember,
  type ProjectMember,
  type Role,
  type UserLookupResult,
} from "@/app/lib/api/members";
import {
  groupPermissionsByModule,
  PERMISSION_MODULE_ORDER,
} from "@/app/lib/api/roles";
import {
  formatRoleDescription,
  formatRoleLabel,
} from "@/app/lib/role-labels";
import { formatPermissionLabel } from "@/app/lib/permission-labels";
import { cn } from "@/app/lib/utils";
import { useAuth } from "@/app/contexts/auth-context";
import { useActiveProjectPermission } from "@/app/contexts/project-context";
import { ROLES } from "@/config/roles";
import { Field, Input, PasswordInput, Select } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Drawer } from "@/components/ui/drawer";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";

interface AddMemberDrawerProps {
  projectId: string;
  isOpen: boolean;
  onClose: () => void;
  editMember: ProjectMember | null;
  roles: Role[];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "؟";
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`;
}

export function AddMemberDrawer({
  projectId,
  isOpen,
  onClose,
  editMember,
  roles,
}: AddMemberDrawerProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const idPrefix = useId();
  const { hasRole, user } = useAuth();
  const { has: activeHas } = useActiveProjectPermission(projectId);
  const canManageOrgAccounts =
    hasRole(ROLES.HR) || hasRole(ROLES.ADMIN) || Boolean(user?.is_superuser);
  const canCreateOrgPerson = activeHas("manage_members") && canManageOrgAccounts;

  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [results, setResults] = useState<UserLookupResult[]>([]);
  const [selectedUser, setSelectedUser] = useState<UserLookupResult | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteMobile, setInviteMobile] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [creatingPerson, setCreatingPerson] = useState(false);
  const [createError, setCreateError] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [username, setUsername] = useState("");
  const [accountStatus, setAccountStatus] = useState<"active" | "inactive" | "suspended">("active");
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [selectedPositions, setSelectedPositions] = useState<string[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => {
    if (!isOpen) setShowAdvanced(false);
  }, [isOpen]);

  useEffect(() => {
    if (!canCreateOrgPerson && showCreate) {
      setShowCreate(false);
      setCreateError("");
    }
  }, [canCreateOrgPerson, showCreate]);

  const { data: selectablePositions = [] } = useQuery({
    queryKey: ["selectable-positions", projectId],
    queryFn: async () => {
      const payload = await fetchSelectablePositions(projectId);
      return Array.isArray(payload) ? payload : payload.results;
    },
    enabled: isOpen,
  });

  const { data: permData } = useQuery({
    queryKey: ["member-permissions", projectId, editMember?.user_id],
    queryFn: () => fetchMemberPermissions(projectId, editMember!.user_id!),
    enabled: Boolean(editMember?.user_id && isOpen),
  });

  const groupedPermissions = useMemo(
    () =>
      groupPermissionsByModule(
        permData?.permissions.map((p) => ({ codename: p.codename, label: p.label })) ?? [],
      ),
    [permData?.permissions],
  );

  const grantedSummary = useMemo(() => {
    if (!permData?.permissions) return [];
    return permData.permissions.filter((p) => p.granted === true);
  }, [permData?.permissions]);

  const accountStatusOptions = useMemo(
    () => [
      { value: "active", label: t("projectMembers.statuses.active") },
      { value: "inactive", label: t("projectMembers.statuses.inactive") },
      { value: "suspended", label: t("projectMembers.statuses.suspended") },
    ],
    [t],
  );

  useEffect(() => {
    if (!isOpen) {
      setSelectedRoles([]);
      setSelectedPositions([]);
      setSelectedUser(null);
      setInviteEmail("");
      setInviteMobile("");
      setShowCreate(false);
      setCreatingPerson(false);
      setCreateError("");
      setSearch("");
      setSearching(false);
      setHasSearched(false);
      setSearchError("");
      setResults([]);
      setFirstName("");
      setLastName("");
      setPhone("");
      setEmail("");
      setPassword("");
      setPasswordConfirm("");
      setUsername("");
      setAccountStatus("active");
      return;
    }
    if (editMember) {
      const roleIds = roles
        .filter((r) => editMember.roles.includes(r.role_name))
        .map((r) => r.id);
      setSelectedRoles(roleIds);
      setSelectedPositions(editMember.position_ids ?? []);
      setSelectedUser(null);
      setSearch("");
      setHasSearched(false);
      setSearchError("");
      setResults([]);
    } else {
      setSelectedRoles([]);
      setSelectedPositions([]);
      setSelectedUser(null);
      setInviteEmail("");
      setInviteMobile("");
      setShowCreate(false);
      setCreateError("");
      setSearch("");
      setHasSearched(false);
      setSearchError("");
      setResults([]);
    }
  }, [isOpen, editMember, roles]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editMember?.user_id) {
        return updateMember(projectId, editMember.user_id, {
          role_ids: selectedRoles,
          position_ids: selectedPositions,
        });
      }
      if (editMember && !editMember.user_id && selectedUser) {
        return connectInvitation(projectId, editMember.id, selectedUser.user_id, {
          role_ids: selectedRoles,
          position_ids: selectedPositions,
        });
      }
      if (selectedUser) {
        return addMember(projectId, {
          user_id: selectedUser.user_id,
          role_ids: selectedRoles,
          position_ids: selectedPositions,
        });
      }
      return addMember(projectId, {
        email: inviteEmail.trim(),
        mobile: inviteMobile.trim(),
        role_ids: selectedRoles,
        position_ids: selectedPositions,
      });
    },
    onSuccess: () => {
      toast.success(t("projectMembers.saved"));
      void qc.invalidateQueries({ queryKey: ["members", projectId] });
      void qc.invalidateQueries({ queryKey: ["access-changes", projectId] });
      void qc.invalidateQueries({ queryKey: ["project", projectId] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const handleSearch = async () => {
    const query = search.trim();
    if (query.length < 2) return;
    setSearching(true);
    setSearchError("");
    try {
      const found = await lookupUsers(query, projectId);
      setResults(found);
      setHasSearched(true);
    } catch (error) {
      setResults([]);
      setHasSearched(false);
      setSearchError(error instanceof Error ? error.message : t("projectMembers.lookupForbidden"));
    } finally {
      setSearching(false);
    }
  };

  const handleCreatePerson = async () => {
    if (!canCreateOrgPerson) return;
    setCreateError("");
    if (password !== passwordConfirm) {
      setCreateError(t("common.passwordMismatch"));
      return;
    }
    setCreatingPerson(true);
    try {
      const created = await createOrganizationalUser({
        phone_number: phone.trim(),
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        username: username.trim() || undefined,
        email: email.trim() || undefined,
        password,
        password_confirm: passwordConfirm,
        status: accountStatus,
      });
      setSelectedUser({
        user_id: created.id,
        full_name: `${firstName} ${lastName}`.trim(),
        email: email.trim() || undefined,
        mobile: phone.trim() || undefined,
      });
      setShowCreate(false);
      setResults([]);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : t("common.error"));
    } finally {
      setCreatingPerson(false);
    }
  };

  const toggleRole = (roleId: string) => {
    setSelectedRoles((prev) =>
      prev.includes(roleId) ? prev.filter((id) => id !== roleId) : [...prev, roleId],
    );
  };

  const togglePosition = (positionId: string) => {
    setSelectedPositions((current) =>
      current.includes(positionId)
        ? current.filter((id) => id !== positionId)
        : [...current, positionId],
    );
  };

  const handleOverride = async (codename: string, state: "inherit" | "grant" | "deny") => {
    if (!editMember?.user_id) return;
    try {
      if (state === "inherit") {
        await clearMemberPermissionOverride(projectId, editMember.user_id, codename);
        toast.success(t("projectMembers.overrideReset"));
      } else {
        await setMemberPermissionOverride(projectId, editMember.user_id, {
          permission_codename: codename,
          is_granted: state === "grant",
        });
      }
      void qc.invalidateQueries({
        queryKey: ["member-permissions", projectId, editMember.user_id],
      });
      void qc.invalidateQueries({ queryKey: ["project", projectId] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("common.error"));
    }
  };

  const overrideState = (codename: string): "inherit" | "grant" | "deny" => {
    const entry = permData?.permissions.find((p) => p.codename === codename);
    if (!entry || entry.origin === "inherit" || entry.granted === null) return "inherit";
    if (entry.origin === "grant" || entry.origin === "deny") return entry.origin;
    return entry.granted ? "grant" : "deny";
  };

  const canSave = editMember
    ? editMember.user_id
      ? selectedRoles.length > 0
      : Boolean(selectedUser)
    : selectedRoles.length > 0 &&
      Boolean(selectedUser || inviteEmail.trim() || inviteMobile.trim());

  const searchInputId = `${idPrefix}-search`;

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title={editMember ? t("projectMembers.drawerEdit") : t("projectMembers.drawerAdd")}
      className="sm:max-w-lg"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={saveMutation.isPending}>
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            variant="default"
            loading={saveMutation.isPending}
            disabled={!canSave}
            onClick={() => saveMutation.mutate()}
          >
            {t("wbs.save")}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {editMember?.user_id ? (
          <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-muted/35 p-3.5">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/12 text-sm font-semibold text-primary">
              {getInitials(editMember.full_name)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">
                {editMember.full_name}
              </p>
              {editMember.email || editMember.mobile ? (
                <p className="truncate text-xs text-muted-foreground" dir="ltr">
                  {[editMember.email, editMember.mobile].filter(Boolean).join(" · ")}
                </p>
              ) : null}
            </div>
            <Badge
              variant={editMember.status === "active" ? "success" : "neutral"}
              label={t(`projectMembers.statuses.${editMember.status}`, {
                defaultValue: editMember.status,
              })}
            />
          </div>
        ) : null}

        {editMember && !editMember.user_id && !editMember.invite_cancelled_at ? (
          <div className="space-y-3 rounded-xl border border-border/85 bg-muted/30 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-medium text-foreground">
                  {editMember.invited_email || editMember.invited_mobile || editMember.full_name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t(`projectMembers.delivery.${editMember.delivery_status || "not_configured"}`)}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 text-destructive hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
                onClick={() => {
                  void cancelInvitation(projectId, editMember.id)
                    .then(() => {
                      toast.success(t("projectMembers.invitationCancelled"));
                      void qc.invalidateQueries({ queryKey: ["members", projectId] });
                      void qc.invalidateQueries({ queryKey: ["access-changes", projectId] });
                      onClose();
                    })
                    .catch((error: Error) => toast.error(error.message));
                }}
              >
                {t("projectMembers.cancelInvitation")}
              </Button>
            </div>
          </div>
        ) : null}

        {(!editMember || !editMember.user_id) && (
          <section className="space-y-3">
            {selectedUser ? (
              <div className="flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 p-3.5">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                  <UserCheck className="size-5" aria-hidden />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-medium text-primary">
                    {t("projectMembers.selectedUser")}
                  </p>
                  <p className="truncate text-sm font-semibold text-foreground">
                    {selectedUser.full_name}
                  </p>
                  {selectedUser.email || selectedUser.mobile || selectedUser.organization_label ? (
                    <p className="truncate text-xs text-muted-foreground">
                      {[
                        selectedUser.email,
                        selectedUser.mobile,
                        selectedUser.organization_label,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  ) : null}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                  onClick={() => setSelectedUser(null)}
                >
                  <X className="size-3.5" aria-hidden />
                  {t("projectMembers.changeSelection")}
                </Button>
              </div>
            ) : (
              <>
                <search>
                  <form
                    className="space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSearch();
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={searchInputId} className="text-sm font-medium text-foreground/90">
                        {t("projectMembers.searchUser")}
                      </Label>
                      {!editMember?.invite_cancelled_at && !showCreate && canCreateOrgPerson ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setCreateError("");
                            setShowCreate(true);
                          }}
                        >
                          <UserPlus className="size-3.5" aria-hidden />
                          {t("projectMembers.createPerson")}
                        </Button>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative min-w-0 flex-1">
                        <Search
                          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                          aria-hidden
                        />
                        <Input
                          id={searchInputId}
                          type="search"
                          name="member_search"
                          enterKeyHint="search"
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          className="ps-9"
                          placeholder={t("projectMembers.searchUserPlaceholder")}
                          value={search}
                          onChange={(e) => {
                            setSearch(e.target.value);
                            if (hasSearched) setHasSearched(false);
                            if (searchError) setSearchError("");
                          }}
                        />
                      </div>
                      <Button
                        type="submit"
                        variant="secondary"
                        loading={searching}
                        disabled={search.trim().length < 2}
                      >
                        {t("projectWizard.search")}
                      </Button>
                    </div>
                  </form>
                </search>

                {searchError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
                  >
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span>{searchError}</span>
                  </div>
                ) : null}

                {!showCreate && results.length > 0 ? (
                  <div className="overflow-hidden rounded-xl border border-border/85 bg-card shadow-2xs">
                    <ul className="divide-y divide-border/70">
                      {results.map((u) => {
                        const contactHint = [u.email, u.mobile, u.organization_label]
                          .filter(Boolean)
                          .join(" · ");
                        return (
                          <li key={u.user_id}>
                            <button
                              type="button"
                              className="flex w-full items-center gap-3 px-3.5 py-2.5 text-start transition-colors hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:outline-none"
                              onClick={() => {
                                setSelectedUser(u);
                                setResults([]);
                              }}
                            >
                              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700 dark:bg-brand-950 dark:text-brand-200">
                                {getInitials(u.full_name)}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium text-foreground">
                                  {u.full_name}
                                </span>
                                {contactHint ? (
                                  <span className="block truncate text-xs text-muted-foreground">
                                    {contactHint}
                                  </span>
                                ) : null}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}

                {!showCreate && !editMember && hasSearched && results.length === 0 ? (
                  <div className="space-y-3 rounded-xl border border-dashed border-border bg-muted/25 p-4">
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground shadow-2xs ring-1 ring-border/70">
                        <Mail className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-medium text-foreground">
                          {t("projectWizard.userNotFound")}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {t("projectMembers.inviteSectionHint")}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field
                        name="inviteEmail"
                        label={t("projectWizard.email")}
                        htmlFor={`${idPrefix}-invite-email`}
                      >
                        {() => (
                          <Input
                            id={`${idPrefix}-invite-email`}
                            name="invite_email"
                            type="email"
                            dir="ltr"
                            autoComplete="email"
                            autoCorrect="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            value={inviteEmail}
                            onChange={(e) => setInviteEmail(e.target.value)}
                            placeholder="name@company.com"
                          />
                        )}
                      </Field>
                      <Field
                        name="inviteMobile"
                        label={t("common.phoneNumber")}
                        htmlFor={`${idPrefix}-invite-mobile`}
                      >
                        {() => (
                          <Input
                            id={`${idPrefix}-invite-mobile`}
                            name="invite_mobile"
                            type="tel"
                            inputMode="tel"
                            dir="ltr"
                            autoComplete="tel"
                            value={inviteMobile}
                            onChange={(e) => setInviteMobile(e.target.value)}
                            placeholder="09123456789"
                          />
                        )}
                      </Field>
                    </div>
                  </div>
                ) : null}

                {showCreate && canCreateOrgPerson ? (
                  <form
                    className="space-y-4 rounded-xl border border-border/85 bg-card p-4 shadow-2xs"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleCreatePerson();
                    }}
                  >
                    <div className="flex items-start justify-between gap-2 border-b border-border/70 pb-3">
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <UserPlus className="size-4" aria-hidden />
                        </span>
                        <div className="space-y-0.5">
                          <h3 className="text-sm font-semibold text-foreground">
                            {t("projectMembers.createPerson")}
                          </h3>
                          <p className="text-xs text-muted-foreground">
                            {t("projectMembers.createPersonHint")}
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={t("common.close")}
                        onClick={() => {
                          setShowCreate(false);
                          setCreateError("");
                        }}
                      >
                        <X className="size-3.5" aria-hidden />
                      </Button>
                    </div>

                    {createError ? (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
                      >
                        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                        <span>{createError}</span>
                      </div>
                    ) : null}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field
                        name="personFirstName"
                        label={t("common.firstName")}
                        htmlFor={`${idPrefix}-first-name`}
                        required
                      >
                        {() => (
                          <Input
                            id={`${idPrefix}-first-name`}
                            name="first_name"
                            autoComplete="given-name"
                            required
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                          />
                        )}
                      </Field>
                      <Field
                        name="personLastName"
                        label={t("common.lastName")}
                        htmlFor={`${idPrefix}-last-name`}
                        required
                      >
                        {() => (
                          <Input
                            id={`${idPrefix}-last-name`}
                            name="last_name"
                            autoComplete="family-name"
                            required
                            value={lastName}
                            onChange={(e) => setLastName(e.target.value)}
                          />
                        )}
                      </Field>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field
                        name="personPhone"
                        label={t("common.phoneNumber")}
                        htmlFor={`${idPrefix}-phone`}
                        required
                      >
                        {() => (
                          <Input
                            id={`${idPrefix}-phone`}
                            name="phone_number"
                            type="tel"
                            inputMode="tel"
                            dir="ltr"
                            autoComplete="tel"
                            required
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="09123456789"
                          />
                        )}
                      </Field>
                      <Field
                        name="personUsername"
                        label={t("common.username")}
                        htmlFor={`${idPrefix}-username`}
                      >
                        {() => (
                          <Input
                            id={`${idPrefix}-username`}
                            name="username"
                            dir="ltr"
                            autoComplete="username"
                            autoCorrect="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            maxLength={60}
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                          />
                        )}
                      </Field>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field
                        name="personEmail"
                        label={t("projectWizard.email")}
                        htmlFor={`${idPrefix}-email`}
                      >
                        {() => (
                          <Input
                            id={`${idPrefix}-email`}
                            name="email"
                            type="email"
                            dir="ltr"
                            autoComplete="email"
                            autoCorrect="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="name@company.com"
                          />
                        )}
                      </Field>
                      <Select
                        id={`${idPrefix}-status`}
                        name="personAccountStatus"
                        label={t("projectMembers.status")}
                        value={accountStatus}
                        onChange={(event) =>
                          setAccountStatus(
                            event.target.value as "active" | "inactive" | "suspended",
                          )
                        }
                        options={accountStatusOptions}
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field
                        name="personPassword"
                        label={t("common.password")}
                        htmlFor={`${idPrefix}-password`}
                        required
                      >
                        {() => (
                          <PasswordInput
                            id={`${idPrefix}-password`}
                            name="password"
                            autoComplete="new-password"
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                          />
                        )}
                      </Field>
                      <Field
                        name="personPasswordConfirm"
                        label={t("common.confirmPassword")}
                        htmlFor={`${idPrefix}-password-confirm`}
                        required
                      >
                        {() => (
                          <PasswordInput
                            id={`${idPrefix}-password-confirm`}
                            name="password_confirm"
                            autoComplete="new-password"
                            required
                            value={passwordConfirm}
                            onChange={(e) => setPasswordConfirm(e.target.value)}
                          />
                        )}
                      </Field>
                    </div>

                    <div className="flex items-center justify-end gap-2 border-t border-border/70 pt-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={creatingPerson}
                        onClick={() => {
                          setShowCreate(false);
                          setCreateError("");
                        }}
                      >
                        {t("common.cancel")}
                      </Button>
                      <Button type="submit" size="sm" loading={creatingPerson}>
                        {t("projectMembers.createPerson")}
                      </Button>
                    </div>
                  </form>
                ) : null}
              </>
            )}
          </section>
        )}

        {selectablePositions.length > 0 ? (
          <fieldset className="space-y-2.5">
            <legend className="flex w-full items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-sm font-medium text-foreground/90">
                <Briefcase className="size-4 text-muted-foreground" aria-hidden />
                <span>{t("projectMembers.positions")}</span>
              </span>
              {selectedPositions.length > 0 ? (
                <Badge
                  variant="info"
                  label={t("projectMembers.selectedCount", { count: selectedPositions.length })}
                />
              ) : null}
            </legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {selectablePositions.map((position) => {
                const checked = selectedPositions.includes(position.id);
                const checkboxId = `${idPrefix}-pos-${position.id}`;
                return (
                  <label
                    key={position.id}
                    htmlFor={checkboxId}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm transition-colors",
                      checked
                        ? "border-primary/50 bg-primary/5 text-foreground"
                        : "border-border/80 bg-card text-foreground/90 hover:border-brand-300/80 hover:bg-muted/35",
                    )}
                  >
                    <Checkbox
                      id={checkboxId}
                      checked={checked}
                      onCheckedChange={() => togglePosition(position.id)}
                    />
                    <span className="truncate font-medium">
                      {position.label || position.position_name}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : null}

        <fieldset className="space-y-2.5">
          <legend className="flex w-full items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-sm font-medium text-foreground/90">
              <Shield className="size-4 text-muted-foreground" aria-hidden />
              <span>
                {t("projectMembers.rolesRequired")}
                <span className="ms-1 text-destructive" aria-hidden="true">
                  *
                </span>
              </span>
            </span>
            {selectedRoles.length > 0 ? (
              <Badge
                variant="info"
                label={t("projectMembers.selectedCount", { count: selectedRoles.length })}
              />
            ) : null}
          </legend>
          <div className="space-y-2">
            {roles.map((r) => {
              const checked = selectedRoles.includes(r.id);
              const checkboxId = `${idPrefix}-role-${r.id}`;
              const description = formatRoleDescription(r.role_name, r.description, t);
              return (
                <label
                  key={r.id}
                  htmlFor={checkboxId}
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition-colors",
                    checked
                      ? "border-primary/50 bg-primary/5 ring-1 ring-primary/15"
                      : "border-border/80 bg-card hover:border-brand-300/80 hover:bg-muted/35",
                  )}
                >
                  <Checkbox
                    id={checkboxId}
                    className="mt-0.5"
                    checked={checked}
                    onCheckedChange={() => toggleRole(r.id)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium leading-snug text-foreground">
                      {formatRoleLabel(r.role_name, t)}
                    </span>
                    {description ? (
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                        {description}
                      </span>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {activeHas("manage_members") && editMember && permData ? (
          <section className="space-y-3 rounded-xl border border-border/85 bg-card p-4">
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">
                {t("projectMembers.effectiveSummary")}
              </p>
              {grantedSummary.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {grantedSummary.map((p) => (
                    <span
                      key={p.codename}
                      className="inline-flex items-center rounded-md border border-border/70 bg-muted/50 px-2 py-0.5 text-xs text-foreground/85"
                    >
                      {formatPermissionLabel(p.codename, p.label, t)}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">—</p>
              )}
            </div>

            <div className="border-t border-border/70 pt-3">
              <button
                type="button"
                aria-expanded={showAdvanced}
                className="flex w-full items-center justify-between rounded-lg py-1 text-sm font-medium text-primary transition-colors hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => setShowAdvanced((open) => !open)}
              >
                <span>{t("projectMembers.advancedPermissions")}</span>
                {showAdvanced ? (
                  <ChevronUp className="size-4" aria-hidden />
                ) : (
                  <ChevronDown className="size-4" aria-hidden />
                )}
              </button>

              {showAdvanced && permData.permissions ? (
                <div className="mt-3 space-y-3">
                  {PERMISSION_MODULE_ORDER.map((mod) => {
                    const items = groupedPermissions[mod];
                    if (!items?.length) return null;
                    return (
                      <div
                        key={mod}
                        className="overflow-hidden rounded-lg border border-border/80 bg-background"
                      >
                        <div className="border-b border-border/70 bg-muted/40 px-3 py-1.5 text-xs font-semibold text-muted-foreground">
                          {t(`roles.modules.${mod}`)}
                        </div>
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-border/60 bg-muted/20 text-muted-foreground">
                              <th className="px-3 py-2 text-start font-medium">
                                {t("projectMembers.permission")}
                              </th>
                              <th className="w-14 px-2 py-2 text-center font-medium">
                                {t("projectMembers.inherit")}
                              </th>
                              <th className="w-14 px-2 py-2 text-center font-medium">
                                {t("projectMembers.grant")}
                              </th>
                              <th className="w-14 px-2 py-2 text-center font-medium">
                                {t("projectMembers.deny")}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/50">
                            {items.map((p) => {
                              const state = overrideState(p.codename);
                              const permissionLabel = formatPermissionLabel(
                                p.codename,
                                p.label,
                                t,
                              );
                              const choiceName = (choice: "inherit" | "grant" | "deny") =>
                                `${permissionLabel} (${p.codename}) ${t(`projectMembers.${choice}`)}`;
                              return (
                                <tr
                                  key={p.codename}
                                  className="transition-colors hover:bg-muted/30"
                                >
                                  <td className="px-3 py-2 text-foreground/90">
                                    {permissionLabel}
                                  </td>
                                  {(["inherit", "grant", "deny"] as const).map((choice) => (
                                    <td key={choice} className="px-2 py-2 text-center">
                                      <input
                                        type="radio"
                                        name={`${idPrefix}-${p.codename}`}
                                        aria-label={choiceName(choice)}
                                        className="size-4 cursor-pointer accent-primary"
                                        checked={state === choice}
                                        onChange={() => void handleOverride(p.codename, choice)}
                                      />
                                    </td>
                                  ))}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </section>
        ) : null}
      </div>
    </Drawer>
  );
}
