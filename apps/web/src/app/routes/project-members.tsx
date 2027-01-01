import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  Clock,
  History,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { useTranslation } from "react-i18next";
import { ApiRequestError } from "@/app/lib/api-client";
import {
  createLocalRole,
  deleteLocalRole,
  fetchAccessChanges,
  fetchAssignableRoles,
  fetchLocalRoleImpact,
  fetchMembers,
  setLocalRolePermissions,
  updateLocalRole,
  updateMember,
  type AccessChange,
  type ProjectMember,
  type Role,
} from "@/app/lib/api/members";
import { formatAccessAction } from "@/app/lib/access-history-format";
import { formatLocaleDateTime } from "@/app/lib/jalali-utils";
import {
  fetchPermissionCatalog,
  groupPermissionsByModule,
  PERMISSION_MODULE_ORDER,
} from "@/app/lib/api/roles";
import { formatPermissionLabel } from "@/app/lib/permission-labels";
import { formatRoleLabel } from "@/app/lib/role-labels";
import { cn } from "@/app/lib/utils";
import { PATHS } from "@/app/routeVars";
import { AddMemberDrawer } from "@/components/projects/add-member-drawer";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { StatItem, StatStrip } from "@/components/ui/stat-strip";
import { Modal } from "@/components/overlay/modal";
import { EmptyState } from "@/components/layout/empty-state";
import { Breadcrumb, PageHeader } from "@/components/layout/page-header";
import { QueryErrorState } from "@/components/layout/query-error-state";
import { useToast } from "@/components/ui/toast";
import { useActiveProjectPermission } from "@/app/contexts/project-context";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour } from "@/components/tour/useProductTour";
import { buildProjectMembersTour } from "@/components/tour/completed-tours";

const MEMBER_STATUSES = [
  "active",
  "inactive",
  "invited",
  "suspended",
  "archived",
] as const;

type MemberStatusFilter = "all" | (typeof MEMBER_STATUSES)[number];

const STATUS_BADGE_VARIANT: Record<string, BadgeProps["variant"]> = {
  active: "success",
  invited: "info",
  suspended: "warning",
  inactive: "neutral",
  archived: "danger",
};

function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return "؟";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function getChangeDotTone(change: AccessChange): string {
  const action = change.action ?? "";
  if (
    action.includes("deleted") ||
    action.includes("cancelled") ||
    action.includes("refused") ||
    action.includes("denied")
  ) {
    return "bg-danger-500";
  }
  if (action.includes("override") || change.origin === "exception") {
    return "bg-safety-500";
  }
  if (action.includes("created") || action.includes("accepted")) {
    return "bg-success-500";
  }
  if (action.includes("status")) {
    return "bg-warning-500";
  }
  return "bg-brand-600 dark:bg-brand-400";
}

interface LocalRoleEditorProps {
  role: Role;
  projectId: string;
  catalog: { codename: string; label: string }[];
  onSaved: () => void;
  onCancel: () => void;
}

function LocalRoleEditor({
  role,
  projectId,
  catalog,
  onSaved,
  onCancel,
}: LocalRoleEditorProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const [roleName, setRoleName] = useState(role.role_name);
  const [description, setDescription] = useState(role.description ?? "");
  const [selectedPermissions, setSelectedPermissions] = useState<Set<string>>(
    () => new Set(role.permissions),
  );
  const [saving, setSaving] = useState(false);

  const grouped = useMemo(() => groupPermissionsByModule(catalog), [catalog]);
  const allCodenames = useMemo(() => catalog.map((item) => item.codename), [catalog]);
  const allSelected =
    allCodenames.length > 0 && allCodenames.every((c) => selectedPermissions.has(c));

  const togglePermission = (codename: string) => {
    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      if (next.has(codename)) next.delete(codename);
      else next.add(codename);
      return next;
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = roleName.trim();
    const trimmedDescription = description.trim();
    if (!trimmedName) return;

    setSaving(true);
    try {
      const selected = [...selectedPermissions];
      const impact = await fetchLocalRoleImpact(projectId, role.id);
      const permissionsChanged =
        selected.length !== role.permissions.length ||
        selected.some((code) => !role.permissions.includes(code));
      if (permissionsChanged && impact.assignment_count > 0) {
        const proceed = window.confirm(
          t("roles.impactConfirm", { count: impact.assignment_count }),
        );
        if (!proceed) return;
      }
      if (trimmedName !== role.role_name || trimmedDescription !== (role.description ?? "")) {
        await updateLocalRole(projectId, role.id, {
          role_name: trimmedName,
          description: trimmedDescription,
        });
      }
      await setLocalRolePermissions(projectId, role.id, selected);
      toast.success(t("roles.updateSuccess"));
      onSaved();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("projectMembers.deactivateError"),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-4 border-t border-border/70 bg-muted/20 p-4"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`local-role-name-${role.id}`} className="text-xs text-muted-foreground">
            {t("projectMembers.localRolePlaceholder")}
          </Label>
          <Input
            id={`local-role-name-${role.id}`}
            name="role_name"
            value={roleName}
            onChange={(e) => setRoleName(e.target.value)}
            className="text-base sm:text-sm"
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`local-role-desc-${role.id}`} className="text-xs text-muted-foreground">
            {t("roles.description")}
          </Label>
          <Input
            id={`local-role-desc-${role.id}`}
            name="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="text-base sm:text-sm"
          />
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-foreground">
            {t("roles.permissions")}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() =>
              setSelectedPermissions(allSelected ? new Set() : new Set(allCodenames))
            }
          >
            {allSelected ? t("roles.deselectAll") : t("roles.selectAll")}
          </Button>
        </div>

        <div className="max-h-72 space-y-3 overflow-y-auto rounded-lg border border-border/75 bg-card p-3">
          {PERMISSION_MODULE_ORDER.map((mod) => {
            const items = grouped[mod];
            if (!items?.length) return null;
            return (
              <div key={mod} className="space-y-1.5">
                <p className="text-[11px] font-semibold text-muted-foreground">
                  {t(`roles.modules.${mod}`, { defaultValue: mod })}
                </p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {items.map((item) => {
                    const checked = selectedPermissions.has(item.codename);
                    return (
                      <label
                        key={item.codename}
                        className={cn(
                          "flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors",
                          checked
                            ? "border-brand-300/80 bg-brand-50/50 text-foreground dark:border-brand-700/70 dark:bg-brand-950/35"
                            : "border-border/70 bg-background hover:bg-muted/40",
                        )}
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => togglePermission(item.codename)}
                        />
                        <span className="leading-snug">
                          {formatPermissionLabel(item.codename, item.label, t)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={saving}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" variant="default" size="sm" loading={saving} disabled={!roleName.trim()}>
          {t("roles.savePermissions")}
        </Button>
      </div>
    </form>
  );
}

export default function ProjectMembersPage() {
  const { t, i18n } = useTranslation();
  const { projectId = "" } = useParams();
  const { has } = useActiveProjectPermission(projectId);
  const canManageMembers = has("manage_members");
  const tourSteps = useMemo(() => buildProjectMembersTour(t), [t]);
  const { startTour } = useProductTour({
    tourId: "project-members",
    steps: tourSteps,
    autoStart: false,
  });
  const toast = useToast();
  const qc = useQueryClient();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editMember, setEditMember] = useState<ProjectMember | null>(null);
  const [deactivateTarget, setDeactivateTarget] =
    useState<ProjectMember | null>(null);
  const [localRoleName, setLocalRoleName] = useState("");
  const [expandedRoleId, setExpandedRoleId] = useState<string | null>(null);
  const [memberQuery, setMemberQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<MemberStatusFilter>("all");
  const [updatingStatusUserId, setUpdatingStatusUserId] = useState<string | null>(null);

  const {
    data: members = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["members", projectId],
    queryFn: () => fetchMembers(projectId),
  });

  const { data: roles = [] } = useQuery({
    queryKey: ["roles", projectId],
    queryFn: () => fetchAssignableRoles(projectId),
  });

  const { data: catalog = [] } = useQuery({
    queryKey: ["permission-catalog"],
    queryFn: fetchPermissionCatalog,
  });

  const { data: changePage } = useQuery({
    queryKey: ["access-changes", projectId],
    queryFn: () => fetchAccessChanges(projectId),
    enabled: Boolean(projectId),
  });

  const changes = changePage?.results ?? [];
  const localRoles = useMemo(
    () => roles.filter((role) => Boolean(role.project_id)),
    [roles],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const m of members) {
      counts[m.status] = (counts[m.status] ?? 0) + 1;
    }
    return counts;
  }, [members]);

  const activeCount = statusCounts.active ?? 0;
  const pendingOrInactiveCount = members.length - activeCount;

  const filteredMembers = useMemo(() => {
    const needle = memberQuery.trim().toLowerCase();
    return members.filter((member) => {
      if (statusFilter !== "all" && member.status !== statusFilter) {
        return false;
      }
      if (!needle) return true;
      return [
        member.full_name,
        member.mobile,
        member.invited_mobile,
        member.email,
        member.invited_email,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    });
  }, [members, memberQuery, statusFilter]);

  const visibleStatusFacets = useMemo(
    () =>
      MEMBER_STATUSES.filter(
        (status) => status === "active" || (statusCounts[status] ?? 0) > 0,
      ),
    [statusCounts],
  );

  const hasActiveFilters = Boolean(memberQuery.trim()) || statusFilter !== "all";
  const fmtNum = (n: number) => n.toLocaleString(i18n.language);

  const createRoleMutation = useMutation({
    mutationFn: () =>
      createLocalRole(projectId, { role_name: localRoleName.trim() }),
    onSuccess: () => {
      toast.success(t("projectMembers.localRoleCreated"));
      setLocalRoleName("");
      void qc.invalidateQueries({ queryKey: ["roles", projectId] });
      void qc.invalidateQueries({ queryKey: ["access-changes", projectId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deactivateMutation = useMutation({
    mutationFn: (userId: string) =>
      updateMember(projectId, userId, { status: "inactive" }),
    onSuccess: () => {
      toast.success(t("projectMembers.deactivateSuccess"));
      setDeactivateTarget(null);
      void qc.invalidateQueries({ queryKey: ["members", projectId] });
      void qc.invalidateQueries({ queryKey: ["access-changes", projectId] });
      void qc.invalidateQueries({ queryKey: ["project", projectId] });
    },
    onError: () => toast.error(t("projectMembers.deactivateError")),
  });

  const handleStatusChange = async (userId: string, nextStatus: string) => {
    setUpdatingStatusUserId(userId);
    try {
      await updateMember(projectId, userId, { status: nextStatus });
      toast.success(t("projectMembers.saved"));
      void qc.invalidateQueries({ queryKey: ["members", projectId] });
      void qc.invalidateQueries({ queryKey: ["access-changes", projectId] });
      void qc.invalidateQueries({ queryKey: ["project", projectId] });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : t("projectMembers.deactivateError"),
      );
    } finally {
      setUpdatingStatusUserId(null);
    }
  };

  const handleDeleteLocalRole = async (role: Role) => {
    try {
      const impact = await fetchLocalRoleImpact(projectId, role.id);
      if (impact.assignment_count > 0) {
        toast.error(t("roles.deleteBlocked", { count: impact.assignment_count }));
        return;
      }
      await deleteLocalRole(projectId, role.id);
      toast.success(t("roles.deleteSuccess"));
      if (expandedRoleId === role.id) setExpandedRoleId(null);
      void qc.invalidateQueries({ queryKey: ["roles", projectId] });
      void qc.invalidateQueries({ queryKey: ["access-changes", projectId] });
    } catch (error) {
      const count =
        error instanceof ApiRequestError &&
        error.code === "role_in_use" &&
        typeof error.details === "object" &&
        error.details !== null &&
        "assignment_count" in error.details
          ? Number((error.details as { assignment_count?: number }).assignment_count)
          : null;
      toast.error(
        count !== null && Number.isFinite(count)
          ? t("roles.deleteBlocked", { count })
          : error instanceof Error
            ? error.message
            : t("projectMembers.deactivateError"),
      );
    }
  };

  const historyPath = `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_SETTINGS}/${PATHS.PROJECT_ACCESS_HISTORY}`;
  const settingsPath = `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_SETTINGS}`;

  return (
    <section className="space-y-6">
      {/* Breadcrumb + Architectural Header */}
      <div data-tour="project-members-header">
        <Breadcrumb
          items={[
            { label: t("project.title"), href: `/${PATHS.PROJECT}` },
            { label: t("project.settings"), href: settingsPath },
            { label: t("projectMembers.breadcrumb") },
          ]}
        />
        <PageHeader
          accent="brand"
          icon={<Users />}
          title={t("projectMembers.title")}
          subtitle={t("projectMembers.subtitle")}
          badge={
            !isLoading ? (
              <Badge
                variant="brand"
                size="sm"
                dot={false}
                label={fmtNum(members.length)}
              />
            ) : undefined
          }
          actions={
            <>
              <Link
                to={historyPath}
                className={buttonVariants({
                  variant: "outline",
                  size: "sm",
                  className: "min-h-10 sm:min-h-8",
                })}
              >
                <History className="size-4" aria-hidden="true" />
                {t("projectMembers.openHistory")}
              </Link>
              <ProductTourButton onClick={startTour} />
              {canManageMembers ? (
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  className="min-h-10 sm:min-h-8"
                  onClick={() => {
                    setEditMember(null);
                    setDrawerOpen(true);
                  }}
                >
                  <UserPlus className="size-4" aria-hidden="true" />
                  {t("projectMembers.add")}
                </Button>
              ) : null}
            </>
          }
        />
      </div>

      {/* Engineering Telemetry Strip */}
      <StatStrip columns={4} accent>
        <StatItem
          icon={<Users />}
          label={t("projectMembers.statTotal")}
          value={isLoading ? "—" : fmtNum(members.length)}
          tone="brand"
          numeric
        />
        <StatItem
          icon={<UserCheck />}
          label={t("projectMembers.statActive")}
          value={isLoading ? "—" : fmtNum(activeCount)}
          tone="success"
          numeric
        />
        <StatItem
          icon={<Clock />}
          label={t("projectMembers.statPendingOrInactive")}
          value={isLoading ? "—" : fmtNum(pendingOrInactiveCount)}
          tone={pendingOrInactiveCount > 0 ? "warning" : "default"}
          numeric
        />
        <StatItem
          icon={<Shield />}
          label={t("projectMembers.statLocalRoles")}
          value={fmtNum(localRoles.length)}
          tone="info"
          numeric
        />
      </StatStrip>

      {/* Primary Workspace: Team Directory Card */}
      <div data-tour="project-members-table">
        {isError ? (
          <QueryErrorState onRetry={() => void refetch()} />
        ) : (
          <Card variant="blueprint" className="gap-0 overflow-x-clip py-0">
            {/* Header + Status Facet Pills */}
            <CardHeader className="border-b border-border/75 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CardTitle
                  id="project-members-table-title"
                  className="flex items-center gap-2 text-sm font-semibold"
                >
                  <span
                    aria-hidden="true"
                    className="grid size-7 place-items-center rounded-lg border border-brand-200/80 bg-brand-50/90 text-brand-700 dark:border-brand-800/70 dark:bg-brand-950/60 dark:text-brand-200"
                  >
                    <Users className="size-3.5" />
                  </span>
                  {t("projectMembers.teamDirectory")}
                  {!isLoading ? (
                    <Badge
                      variant="brand"
                      size="sm"
                      dot={false}
                      label={fmtNum(filteredMembers.length)}
                    />
                  ) : null}
                </CardTitle>

                {/* Status Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStatusFilter("all")}
                    className={cn(
                      "inline-flex min-h-9 sm:min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      statusFilter === "all"
                        ? "border-primary bg-primary text-primary-foreground shadow-2xs"
                        : "border-border/80 bg-card text-muted-foreground hover:border-brand-300 hover:text-foreground",
                    )}
                  >
                    <span>{t("projectMembers.allStatuses")}</span>
                    {!isLoading ? (
                      <span
                        className={cn(
                          "rounded-full px-1.5 text-[10px] tabular-nums",
                          statusFilter === "all"
                            ? "bg-primary-foreground/20 text-primary-foreground"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        {fmtNum(members.length)}
                      </span>
                    ) : null}
                  </button>
                  {visibleStatusFacets.map((status) => {
                    const count = statusCounts[status] ?? 0;
                    const active = statusFilter === status;
                    return (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setStatusFilter(status)}
                        className={cn(
                          "inline-flex min-h-9 sm:min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                          active
                            ? "border-primary bg-primary text-primary-foreground shadow-2xs"
                            : "border-border/80 bg-card text-muted-foreground hover:border-brand-300 hover:text-foreground",
                        )}
                      >
                        <span>{t(`projectMembers.statuses.${status}`, status)}</span>
                        {count > 0 ? (
                          <span
                            className={cn(
                              "rounded-full px-1.5 text-[10px] tabular-nums",
                              active
                                ? "bg-primary-foreground/20 text-primary-foreground"
                                : "bg-muted text-muted-foreground",
                            )}
                          >
                            {fmtNum(count)}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            </CardHeader>

            {/* Search & Filter Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 bg-muted/20 px-4 py-3 sm:px-6">
              <div className="relative w-full max-w-sm">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/75"
                />
                <Input
                  type="search"
                  aria-label={t("projectMembers.searchTeam")}
                  placeholder={t("projectMembers.searchTeamPlaceholder")}
                  value={memberQuery}
                  onChange={(event) => setMemberQuery(event.target.value)}
                  className="bg-card ps-9 pe-8 text-base sm:text-sm"
                />
                {memberQuery ? (
                  <button
                    type="button"
                    aria-label={t("common.clear", "پاک کردن")}
                    onClick={() => setMemberQuery("")}
                    className="absolute end-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                {!isLoading && members.length > 0 ? (
                  <span className="tabular-nums">
                    {t("projectMembers.showingMembers", {
                      shown: fmtNum(filteredMembers.length),
                      total: fmtNum(members.length),
                    })}
                  </span>
                ) : null}
                {hasActiveFilters ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setMemberQuery("");
                      setStatusFilter("all");
                    }}
                  >
                    <RotateCcw className="size-3" aria-hidden="true" />
                    {t("projectMembers.clearFilters")}
                  </Button>
                ) : null}
              </div>
            </div>

            {/* Table / Mobile Cards / Loading / Empty */}
            <CardContent className="p-0">
              {isLoading ? (
                <div className="space-y-3 p-4 sm:p-6" aria-busy="true">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-4 rounded-xl border border-border/60 p-3.5"
                    >
                      <div className="flex items-center gap-3">
                        <Skeleton className="size-9 rounded-lg" />
                        <div className="space-y-1.5">
                          <Skeleton className="h-4 w-36" />
                          <Skeleton className="h-3 w-48" />
                        </div>
                      </div>
                      <Skeleton className="h-6 w-24 rounded-full" />
                    </div>
                  ))}
                </div>
              ) : members.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    variant="blueprint"
                    icon={<Users className="size-6" />}
                    title={t("projectMembers.empty")}
                    action={
                      canManageMembers ? (
                        <Button
                          type="button"
                          variant="default"
                          size="sm"
                          onClick={() => {
                            setEditMember(null);
                            setDrawerOpen(true);
                          }}
                        >
                          <UserPlus className="size-4" aria-hidden="true" />
                          {t("projectMembers.add")}
                        </Button>
                      ) : undefined
                    }
                  />
                </div>
              ) : filteredMembers.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={<Search className="size-5" />}
                    title={t("projectMembers.noFilteredMembers")}
                    action={
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setMemberQuery("");
                          setStatusFilter("all");
                        }}
                      >
                        <RotateCcw className="size-3.5" aria-hidden="true" />
                        {t("projectMembers.clearFilters")}
                      </Button>
                    }
                  />
                </div>
              ) : (
                <>
                  {/* Mobile (< sm): Stacked architectural cards */}
                  <div className="divide-y divide-border/70 sm:hidden">
                    {filteredMembers.map((row) => {
                      const contact = [
                        row.email || row.invited_email,
                        row.mobile || row.invited_mobile,
                      ]
                        .filter(Boolean)
                        .join(" · ");
                      const isInactive =
                        row.status === "inactive" || row.status === "archived";

                      return (
                        <div
                          key={row.id ?? row.user_id ?? row.invited_email ?? row.full_name}
                          className="space-y-3 p-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <Avatar
                                size="md"
                                shape="architectural"
                                tone={row.status === "active" ? "brand" : "neutral"}
                                status={
                                  row.status === "active"
                                    ? "online"
                                    : row.status === "invited"
                                      ? "away"
                                      : "offline"
                                }
                              >
                                <AvatarFallback>{getInitials(row.full_name)}</AvatarFallback>
                              </Avatar>
                              <div className="min-w-0">
                                <p
                                  className={cn(
                                    "truncate text-sm font-semibold text-foreground",
                                    isInactive && "line-through opacity-65",
                                  )}
                                >
                                  {row.full_name}
                                </p>
                                {contact ? (
                                  <p className="truncate text-xs text-muted-foreground">
                                    <bdi dir="ltr">{contact}</bdi>
                                  </p>
                                ) : null}
                              </div>
                            </div>
                            <Badge
                              variant={STATUS_BADGE_VARIANT[row.status] ?? "neutral"}
                              size="sm"
                              label={t(`projectMembers.statuses.${row.status}`, row.status)}
                            />
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {row.roles.map((r) => (
                              <Badge
                                key={r}
                                variant="info"
                                size="sm"
                                dot={false}
                                label={formatRoleLabel(r, t)}
                              />
                            ))}
                          </div>

                          <div className="grid grid-cols-2 gap-2 rounded-lg border border-border/60 bg-muted/25 px-3 py-2 text-[11px] text-muted-foreground">
                            <div>
                              <span className="block text-[10px] opacity-80">
                                {t("projectMembers.joinedAt")}
                              </span>
                              <bdi dir="ltr" className="font-medium text-foreground tabular-nums">
                                {formatLocaleDateTime(row.joined_at, i18n.language)}
                              </bdi>
                            </div>
                            <div>
                              <span className="block text-[10px] opacity-80">
                                {t("projectMembers.lastLogin")}
                              </span>
                              <bdi dir="ltr" className="font-medium text-foreground tabular-nums">
                                {row.last_login
                                  ? formatLocaleDateTime(row.last_login, i18n.language)
                                  : "—"}
                              </bdi>
                            </div>
                          </div>

                          {canManageMembers ? (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="min-h-10 flex-1"
                                disabled={Boolean(row.invite_cancelled_at)}
                                onClick={() => {
                                  if (row.invite_cancelled_at) return;
                                  setEditMember(row);
                                  setDrawerOpen(true);
                                }}
                              >
                                {row.user_id ? (
                                  <Pencil className="size-3.5" aria-hidden="true" />
                                ) : (
                                  <Link2 className="size-3.5" aria-hidden="true" />
                                )}
                                {row.invite_cancelled_at
                                  ? t("projectMembers.invitationCancelled")
                                  : row.user_id
                                    ? t("projectMembers.edit")
                                    : t("projectMembers.connectInvitation")}
                              </Button>

                              {row.user_id ? (
                                <Select
                                  value={row.status}
                                  disabled={updatingStatusUserId === row.user_id}
                                  onValueChange={(val) =>
                                    void handleStatusChange(row.user_id!, val)
                                  }
                                >
                                  <SelectTrigger
                                    aria-label={t("projectMembers.status")}
                                    className="min-h-10 min-w-[120px] text-xs"
                                  >
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {MEMBER_STATUSES.map((status) => (
                                      <SelectItem key={status} value={status}>
                                        {t(`projectMembers.statuses.${status}`, status)}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : null}

                              {row.status === "active" && row.user_id ? (
                                <Button
                                  type="button"
                                  variant="subtle-destructive"
                                  size="sm"
                                  className="min-h-10"
                                  onClick={() => setDeactivateTarget(row)}
                                >
                                  <UserX className="size-3.5" aria-hidden="true" />
                                  {t("projectMembers.deactivate")}
                                </Button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop (>= sm): Semantic Accessible Data Table */}
                  <div
                    tabIndex={0}
                    role="region"
                    aria-labelledby="project-members-table-title"
                    className="hidden overflow-x-auto sm:block"
                  >
                    <table className="w-full min-w-[740px] border-collapse text-sm">
                      <thead className="sticky top-0 z-10 bg-muted/65 backdrop-blur-xs">
                        <tr className="border-b border-border/80">
                          <th
                            scope="col"
                            className="px-5 py-3 text-start text-xs font-semibold text-muted-foreground"
                          >
                            {t("projectMembers.name")}
                          </th>
                          <th
                            scope="col"
                            className="px-4 py-3 text-start text-xs font-semibold text-muted-foreground"
                          >
                            {t("projectMembers.roles")}
                          </th>
                          <th
                            scope="col"
                            className="px-4 py-3 text-start text-xs font-semibold text-muted-foreground"
                          >
                            {t("projectMembers.status")}
                          </th>
                          <th
                            scope="col"
                            className="px-4 py-3 text-start text-xs font-semibold text-muted-foreground"
                          >
                            {t("projectMembers.joinedAt")}
                          </th>
                          <th
                            scope="col"
                            className="px-4 py-3 text-start text-xs font-semibold text-muted-foreground"
                          >
                            {t("projectMembers.lastLogin")}
                          </th>
                          {canManageMembers ? (
                            <th
                              scope="col"
                              className="px-5 py-3 text-end text-xs font-semibold text-muted-foreground"
                            >
                              {t("projectMembers.actions")}
                            </th>
                          ) : null}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/65">
                        {filteredMembers.map((row) => {
                          const contact = [
                            row.email || row.invited_email,
                            row.mobile || row.invited_mobile,
                          ]
                            .filter(Boolean)
                            .join(" · ");
                          const shownRoles = row.roles.slice(0, 2);
                          const extraRoles = row.roles.length - 2;
                          const isInactive =
                            row.status === "inactive" || row.status === "archived";

                          return (
                            <tr
                              key={row.id ?? row.user_id ?? row.invited_email ?? row.full_name}
                              className="transition-colors duration-150 hover:bg-muted/35 dark:hover:bg-muted/20"
                            >
                              <td className="px-5 py-3.5">
                                <div className="flex items-center gap-3">
                                  <Avatar
                                    size="sm"
                                    shape="architectural"
                                    tone={row.status === "active" ? "brand" : "neutral"}
                                    status={
                                      row.status === "active"
                                        ? "online"
                                        : row.status === "invited"
                                          ? "away"
                                          : "offline"
                                    }
                                  >
                                    <AvatarFallback>{getInitials(row.full_name)}</AvatarFallback>
                                  </Avatar>
                                  <div className="min-w-0">
                                    <p
                                      className={cn(
                                        "truncate font-semibold text-foreground",
                                        isInactive && "line-through opacity-65",
                                      )}
                                    >
                                      {row.full_name}
                                    </p>
                                    {contact ? (
                                      <p className="truncate text-xs text-muted-foreground">
                                        <bdi dir="ltr">{contact}</bdi>
                                      </p>
                                    ) : null}
                                  </div>
                                </div>
                              </td>

                              <td className="px-4 py-3.5">
                                <div
                                  className="flex flex-wrap gap-1.5"
                                  title={row.roles
                                    .map((r) => formatRoleLabel(r, t))
                                    .join("، ")}
                                >
                                  {shownRoles.map((r) => (
                                    <Badge
                                      key={r}
                                      variant="info"
                                      size="sm"
                                      dot={false}
                                      label={formatRoleLabel(r, t)}
                                    />
                                  ))}
                                  {extraRoles > 0 ? (
                                    <Badge
                                      variant="neutral"
                                      size="sm"
                                      dot={false}
                                      label={`+${extraRoles}`}
                                    />
                                  ) : null}
                                </div>
                              </td>

                              <td className="px-4 py-3.5">
                                <Badge
                                  variant={STATUS_BADGE_VARIANT[row.status] ?? "neutral"}
                                  size="sm"
                                  label={t(`projectMembers.statuses.${row.status}`, row.status)}
                                />
                              </td>

                              <td className="px-4 py-3.5 text-xs text-muted-foreground tabular-nums">
                                <bdi dir="ltr">
                                  {formatLocaleDateTime(row.joined_at, i18n.language)}
                                </bdi>
                              </td>

                              <td className="px-4 py-3.5 text-xs text-muted-foreground tabular-nums">
                                {row.last_login ? (
                                  <bdi dir="ltr">
                                    {formatLocaleDateTime(row.last_login, i18n.language)}
                                  </bdi>
                                ) : (
                                  <span>—</span>
                                )}
                              </td>

                              {canManageMembers ? (
                                <td className="px-5 py-3.5">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      disabled={Boolean(row.invite_cancelled_at)}
                                      onClick={() => {
                                        if (row.invite_cancelled_at) return;
                                        setEditMember(row);
                                        setDrawerOpen(true);
                                      }}
                                    >
                                      {row.user_id ? (
                                        <Pencil className="size-3.5" aria-hidden="true" />
                                      ) : (
                                        <Link2 className="size-3.5" aria-hidden="true" />
                                      )}
                                      {row.invite_cancelled_at
                                        ? t("projectMembers.invitationCancelled")
                                        : row.user_id
                                          ? t("projectMembers.edit")
                                          : t("projectMembers.connectInvitation")}
                                    </Button>

                                    {row.user_id ? (
                                      <Select
                                        value={row.status}
                                        disabled={updatingStatusUserId === row.user_id}
                                        onValueChange={(val) =>
                                          void handleStatusChange(row.user_id!, val)
                                        }
                                      >
                                        <SelectTrigger
                                          size="sm"
                                          aria-label={t("projectMembers.status")}
                                          className="min-w-[108px] bg-card text-xs"
                                        >
                                          <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                          {MEMBER_STATUSES.map((status) => (
                                            <SelectItem key={status} value={status}>
                                              {t(`projectMembers.statuses.${status}`, status)}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    ) : null}

                                    {row.status === "active" && row.user_id ? (
                                      <Button
                                        type="button"
                                        variant="subtle-destructive"
                                        size="sm"
                                        onClick={() => setDeactivateTarget(row)}
                                      >
                                        <UserX className="size-3.5" aria-hidden="true" />
                                        {t("projectMembers.deactivate")}
                                      </Button>
                                    ) : null}
                                  </div>
                                </td>
                              ) : null}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Secondary Workspace Grid: Local Roles + Recent Access Changes */}
      {canManageMembers || changes.length > 0 ? (
        <div
          className={cn(
            "grid grid-cols-1 gap-6",
            canManageMembers && changes.length > 0 ? "lg:grid-cols-12" : "",
          )}
        >
          {/* Local Project Roles Card */}
          <Card
            data-tour="project-members-local-roles"
            className={cn(
              "gap-0 overflow-hidden py-0",
              canManageMembers && changes.length > 0 ? "lg:col-span-7" : "",
            )}
          >
            <CardHeader className="border-b border-border/75 bg-muted/20 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-9 shrink-0 place-items-center rounded-xl border border-info-200/80 bg-info-50/90 text-info-700 dark:border-info-700/50 dark:bg-info-950/50 dark:text-info-300"
                  >
                    <Shield className="size-4" />
                  </span>
                  <div className="space-y-0.5">
                    <CardTitle className="flex items-center gap-2 text-sm font-semibold sm:text-base">
                      {t("projectMembers.localRole")}
                      <Badge
                        variant="info"
                        size="sm"
                        dot={false}
                        label={fmtNum(localRoles.length)}
                      />
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {t("projectMembers.localRoleSubtitle")}
                    </CardDescription>
                  </div>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4 p-4 sm:p-5">
              {canManageMembers ? (
                <form
                  className="flex flex-col gap-2 sm:flex-row"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (localRoleName.trim()) createRoleMutation.mutate();
                  }}
                >
                  <Input
                    value={localRoleName}
                    placeholder={t("projectMembers.localRolePlaceholder")}
                    aria-label={t("projectMembers.localRolePlaceholder")}
                    onChange={(event) => setLocalRoleName(event.target.value)}
                    className="flex-1 text-base sm:text-sm"
                  />
                  <Button
                    type="submit"
                    variant="blueprint"
                    loading={createRoleMutation.isPending}
                    disabled={!localRoleName.trim()}
                    className="min-h-10 sm:min-h-9 shrink-0"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    {t("projectMembers.createLocalRole")}
                  </Button>
                </form>
              ) : null}

              {localRoles.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 py-6 text-center text-xs text-muted-foreground">
                  {t("projectMembers.localRolesEmpty")}
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {localRoles.map((role) => {
                    const isExpanded = expandedRoleId === role.id;
                    return (
                      <li
                        key={role.id}
                        className={cn(
                          "overflow-hidden rounded-xl border bg-card transition-colors",
                          isExpanded
                            ? "border-brand-300/90 shadow-xs dark:border-brand-700/80"
                            : "border-border/80 hover:border-brand-300/70",
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              aria-hidden="true"
                              className="grid size-8 shrink-0 place-items-center rounded-lg border border-brand-200/80 bg-brand-50/80 text-brand-700 dark:border-brand-800/70 dark:bg-brand-950/50 dark:text-brand-200"
                            >
                              <ShieldCheck className="size-4" />
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate text-sm font-semibold text-foreground">
                                  {formatRoleLabel(role.role_name, t)}
                                </span>
                                <Badge
                                  variant="neutral"
                                  size="sm"
                                  dot={false}
                                  label={t("projectMembers.permissionsCount", {
                                    count: role.permissions.length,
                                  })}
                                />
                              </div>
                              {role.description ? (
                                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                  {role.description}
                                </p>
                              ) : null}
                            </div>
                          </div>

                          {canManageMembers ? (
                            <div className="flex shrink-0 items-center gap-1.5">
                              <Button
                                type="button"
                                variant={isExpanded ? "secondary" : "outline"}
                                size="sm"
                                onClick={() =>
                                  setExpandedRoleId(isExpanded ? null : role.id)
                                }
                              >
                                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                                {t("projectMembers.advancedPermissions")}
                                <ChevronDown
                                  className={cn(
                                    "size-3.5 transition-transform duration-150",
                                    isExpanded && "rotate-180",
                                  )}
                                  aria-hidden="true"
                                />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={t("projectMembers.deleteLocalRole")}
                                title={t("projectMembers.deleteLocalRole")}
                                className="text-muted-foreground hover:bg-danger-50 hover:text-danger-700 dark:hover:bg-danger-950/50 dark:hover:text-danger-300"
                                onClick={() => void handleDeleteLocalRole(role)}
                              >
                                <Trash2 className="size-4" aria-hidden="true" />
                              </Button>
                            </div>
                          ) : null}
                        </div>

                        {canManageMembers && isExpanded ? (
                          <LocalRoleEditor
                            key={role.id}
                            role={role}
                            projectId={projectId}
                            catalog={catalog}
                            onCancel={() => setExpandedRoleId(null)}
                            onSaved={() => {
                              setExpandedRoleId(null);
                              void qc.invalidateQueries({ queryKey: ["roles", projectId] });
                              void qc.invalidateQueries({
                                queryKey: ["access-changes", projectId],
                              });
                            }}
                          />
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Recent Access Changes Card */}
          {changes.length > 0 ? (
            <Card
              className={cn(
                "gap-0 overflow-hidden py-0",
                canManageMembers ? "lg:col-span-5" : "",
              )}
            >
              <CardHeader className="border-b border-border/75 bg-muted/20 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="grid size-9 shrink-0 place-items-center rounded-xl border border-safety-200/80 bg-safety-50/90 text-safety-700 dark:border-safety-700/50 dark:bg-safety-950/50 dark:text-safety-300"
                    >
                      <History className="size-4" />
                    </span>
                    <CardTitle className="text-sm font-semibold sm:text-base">
                      {t("projectMembers.recentChanges")}
                    </CardTitle>
                  </div>
                  <Link
                    to={historyPath}
                    className={buttonVariants({
                      variant: "ghost",
                      size: "xs",
                      className: "gap-1 text-primary hover:text-primary",
                    })}
                  >
                    {t("projectMembers.openHistory")}
                    <ArrowLeft className="size-3.5 ltr:rotate-180" aria-hidden="true" />
                  </Link>
                </div>
              </CardHeader>

              <CardContent className="p-4 sm:p-5">
                <ol className="relative space-y-3 before:absolute before:inset-y-2 before:start-[7px] before:w-px before:bg-border/80">
                  {changes.slice(0, 5).map((change) => (
                    <li
                      key={change.id}
                      className="relative ps-6 text-xs"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "absolute start-0.5 top-1.5 size-2.5 rounded-full ring-2 ring-card",
                          getChangeDotTone(change),
                        )}
                      />
                      <div className="rounded-lg border border-border/70 bg-muted/20 px-3 py-2 transition-colors hover:border-brand-200/80 hover:bg-muted/35">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">
                            {formatAccessAction(change.action, t)}
                          </span>
                          <bdi
                            dir="ltr"
                            className="text-[11px] text-muted-foreground tabular-nums"
                          >
                            {formatLocaleDateTime(change.created_at, i18n.language)}
                          </bdi>
                        </div>
                        <p className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
                          <span className="font-medium text-foreground/85">
                            {change.actor_name || "—"}
                          </span>
                          <ArrowLeft
                            className="size-3 shrink-0 opacity-60 ltr:rotate-180"
                            aria-hidden="true"
                          />
                          <span>
                            {change.subject_name ||
                              (change.role_name
                                ? formatRoleLabel(change.role_name, t)
                                : "—")}
                          </span>
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      <AddMemberDrawer
        projectId={projectId}
        isOpen={drawerOpen && canManageMembers}
        onClose={() => {
          setDrawerOpen(false);
          setEditMember(null);
        }}
        editMember={editMember}
        roles={roles as Role[]}
      />

      <Modal
        open={canManageMembers && Boolean(deactivateTarget)}
        onOpenChange={(o) => !o && setDeactivateTarget(null)}
        title={t("projectMembers.deactivateTitle")}
        idBase="deactivateMember"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-danger-200/80 bg-danger-50/70 p-3.5 text-sm text-danger-900 dark:border-danger-800/70 dark:bg-danger-950/35 dark:text-danger-200">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p className="leading-relaxed">
              {t("projectMembers.deactivateConfirm", {
                name: deactivateTarget?.full_name,
              })}
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeactivateTarget(null)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              loading={deactivateMutation.isPending}
              onClick={() =>
                deactivateTarget?.user_id &&
                deactivateMutation.mutate(deactivateTarget.user_id)
              }
            >
              <UserX className="size-4" aria-hidden="true" />
              {t("projectMembers.deactivate")}
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
