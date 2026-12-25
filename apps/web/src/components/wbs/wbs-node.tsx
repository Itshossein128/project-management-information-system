import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
  User,
} from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiRequestError } from "@/app/lib/api-client";
import { fetchMembers } from "@/app/lib/api/members";
import {
  createWBSNode,
  deleteWBSNode,
  moveWBSNode,
  updateWBSNode,
  type WBSNode,
} from "@/app/lib/api/wbs";
import { Field, Input, Select, TextArea } from "@/components/form";
import { Button } from "@/components/ui/sprint-button";
import { useToast } from "@/components/ui/toast";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { isIncompleteWorkPackage } from "./wbs-package-meta-warning";

const UNDO_DURATION_MS = 10_000;

// Subtle on idle pointer desktop for clear discoverability; full opacity on hover/focus/touch.
const revealClasses =
  "sm:opacity-45 sm:transition-opacity sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 sm:focus-visible:opacity-100 [@media(hover:none)]:opacity-100";
const NO_RESPONSIBLE = "__none__";
const STATUS_STYLES: Record<string, string> = {
  draft: "border-border bg-muted text-muted-foreground",
  completed:
    "border-success-500/25 bg-success-500/12 text-success-700 dark:text-success-300",
  on_hold:
    "border-warning-500/25 bg-warning-500/12 text-warning-700 dark:text-warning-300",
};
const STATUS_KEYS: Record<string, string> = {
  draft: "wbs.statusDraft",
  active: "wbs.statusActive",
  completed: "wbs.statusCompleted",
  on_hold: "wbs.statusOnHold",
};

interface WBSNodeRowProps {
  node: WBSNode;
  projectId: string;
  parentId?: string | null;
  depth?: number;
  canEdit?: boolean;
  /** Incrementing signal from parent toolbar to expand or collapse all nodes. */
  expandSignal?: { mode: "expand" | "collapse"; seq: number } | null;
  /** Forces open state when a search or filter is active. */
  forceExpanded?: boolean;
}

function parseWeight(value: string | null | undefined): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isNaN(n) ? null : n;
}

function uniqueTempCode(): string {
  return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function WBSNodeRow({
  node,
  projectId,
  parentId = null,
  depth = 0,
  canEdit = true,
  expandSignal = null,
  forceExpanded = false,
}: WBSNodeRowProps) {
  const { t, i18n } = useTranslation();
  const isFa = (i18n.language || "fa").startsWith("fa");
  const toast = useToast();
  const qc = useQueryClient();
  const [expanded, setExpanded] = useState(true);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(node.wbs_name);
  const [description, setDescription] = useState(node.description ?? "");
  const [acceptance, setAcceptance] = useState(node.acceptance_criteria ?? "");
  const [responsible, setResponsible] = useState(node.responsible ?? "");
  const [status, setStatus] = useState(node.status ?? "active");
  const [addingChild, setAddingChild] = useState(false);
  const [childCode, setChildCode] = useState("");
  const [childName, setChildName] = useState("");
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    if (!expandSignal) return;
    setExpanded(expandSignal.mode === "expand");
  }, [expandSignal]);

  const effectiveExpanded = forceExpanded ? true : expanded;

  const { data: members = [] } = useQuery({
    queryKey: ["members", projectId],
    queryFn: () => fetchMembers(projectId),
    enabled: Boolean(projectId),
    staleTime: 60_000,
  });
  const activeMembers = members.filter((m) => m.status === "active" && m.user_id);
  const responsibleLabel =
    activeMembers.find((m) => m.user_id === node.responsible)?.full_name ||
    members.find((m) => m.user_id === node.responsible)?.full_name ||
    (node.responsible ? node.responsible.slice(0, 8) : null);

  const hasChildren = node.children.length > 0;
  const level = node.depth > 0 ? node.depth - 1 : depth;
  const defaultChildCode = `${node.wbs_code}.${node.children.length + 1}`;
  const isIncompleteLeaf = !hasChildren && isIncompleteWorkPackage(node);

  const openEdit = () => {
    setName(node.wbs_name);
    setDescription(node.description ?? "");
    setAcceptance(node.acceptance_criteria ?? "");
    setResponsible(node.responsible ?? "");
    setStatus(node.status ?? "active");
    setEditing(true);
  };

  const cancelEdit = () => {
    setEditing(false);
    setName(node.wbs_name);
    setDescription(node.description ?? "");
    setAcceptance(node.acceptance_criteria ?? "");
    setResponsible(node.responsible ?? "");
    setStatus(node.status ?? "active");
  };

  const invalidate = () =>
    void qc.invalidateQueries({ queryKey: ["wbs", projectId] });

  const offerUndo = (message: string, run: () => Promise<void>) => {
    toast.success(message, {
      duration: UNDO_DURATION_MS,
      action: {
        label: t("common.undo"),
        onClick: () => {
          void run()
            .then(() => {
              invalidate();
              toast.success(t("common.undoSuccess"));
            })
            .catch((err: Error) => toast.error(err.message));
        },
      },
    });
  };

  const updateMutation = useMutation({
    mutationFn: (payload: {
      wbs_name?: string;
      description?: string;
      weight_physical?: number | null;
      responsible?: string | null;
      acceptance_criteria?: string;
      status?: "draft" | "active" | "completed" | "on_hold";
    }) => updateWBSNode(projectId, node.wbs_id, payload),
    onSuccess: (_data, payload) => {
      invalidate();
      setEditing(false);
      const previousName = node.wbs_name;
      if (payload.wbs_name != null && payload.wbs_name !== previousName) {
        offerUndo(t("wbs.updated"), async () => {
          await updateWBSNode(projectId, node.wbs_id, { wbs_name: previousName });
        });
      } else {
        toast.success(t("wbs.updated"));
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createWBSNode(projectId, {
        parent_id: node.wbs_id,
        wbs_code: childCode || defaultChildCode,
        wbs_name: childName.trim(),
      }),
    onSuccess: (created) => {
      invalidate();
      setAddingChild(false);
      setChildCode("");
      setChildName("");
      setExpanded(true);
      offerUndo(t("wbs.created"), async () => {
        await deleteWBSNode(projectId, created.wbs_id);
      });
    },
    onError: (e: Error) =>
      toast.error(
        e instanceof ApiRequestError && e.code === "duplicate_wbs_code"
          ? t("wbs.duplicateCode")
          : e.message,
      ),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteWBSNode(projectId, node.wbs_id),
    onSuccess: () => {
      const snapshot = {
        parent_id: parentId,
        wbs_code: node.wbs_code,
        wbs_name: node.wbs_name,
        weight_physical: parseWeight(node.weight_physical),
        weight_financial: parseWeight(node.weight_financial),
        description: node.description ?? "",
      };
      invalidate();
      offerUndo(t("wbs.deleted"), async () => {
        try {
          await createWBSNode(projectId, {
            parent_id: snapshot.parent_id,
            wbs_code: snapshot.wbs_code,
            wbs_name: snapshot.wbs_name,
            weight_physical: snapshot.weight_physical,
            weight_financial: snapshot.weight_financial,
            description: snapshot.description,
          });
        } catch {
          // Codes may have been renumbered after delete; recreate with a temp code.
          await createWBSNode(projectId, {
            parent_id: snapshot.parent_id,
            wbs_code: uniqueTempCode(),
            wbs_name: snapshot.wbs_name,
            weight_physical: snapshot.weight_physical,
            weight_financial: snapshot.weight_financial,
            description: snapshot.description,
          });
        }
      });
    },
    onError: (e: Error) => {
      const msg = e.message;
      if (msg.includes("wbs_has_cost") || msg.includes("cost records")) {
        toast.error(t("wbs.deleteHasCost"));
      } else if (msg.includes("wbs_has_progress") || msg.includes("progress recorded")) {
        toast.error(t("wbs.deleteHasProgress"));
      } else if (msg.includes("wbs_has_documents") || msg.includes("documents")) {
        toast.error(t("wbs.deleteHasDocuments"));
      } else if (msg.includes("activities attached") || msg.includes("wbs_has_activities")) {
        toast.error(t("wbs.deleteHasActivities"));
      } else if (msg.includes("has children") || msg.includes("wbs_has_children")) {
        toast.error(t("wbs.deleteHasChildren"));
      } else {
        toast.error(msg);
      }
    },
  });

  const weightPct =
    node.weight_physical != null
      ? Math.round(Number(node.weight_physical) * 100)
      : null;

  const childrenWeightSum = node.children.reduce(
    (sum, c) => sum + (c.weight_physical ? Number(c.weight_physical) : 0),
    0,
  );
  const weightWarning = hasChildren && Math.abs(childrenWeightSum - 1) > 0.01;
  const depthStyle = { "--wbs-depth": level } as CSSProperties;
  const childFormDepthStyle = { "--wbs-depth": level + 1 } as CSSProperties;

  const submitChild = () => {
    if (!childName.trim() || createMutation.isPending) return;
    createMutation.mutate();
  };

  return (
    <Collapsible open={effectiveExpanded} onOpenChange={setExpanded} asChild>
      <div
        role="treeitem"
        aria-expanded={hasChildren ? effectiveExpanded : undefined}
        aria-level={depth + 1}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            setExpanded((prev) => !prev);
          }
        }}
        data-testid={`wbs-node-${node.wbs_code}`}
        data-wbs-id={node.wbs_id}
      >
        <div
          className={`wbs-node-indent group flex min-h-12 flex-col gap-2 border-b border-border/50 py-2.5 pe-2.5 transition-colors sm:flex-row sm:items-center sm:gap-3 sm:py-2 sm:pe-3 ${
            depth === 0 ? "bg-muted/20" : ""
          } ${
            isDragOver
              ? "bg-primary/10 ring-2 ring-inset ring-primary/40"
              : "hover:bg-muted/50 focus-within:bg-muted/50"
          } ${editing ? "sm:items-start" : ""}`}
          style={depthStyle}
          data-testid={`wbs-row-${node.wbs_code}`}
          draggable={canEdit && !editing}
          onDragStart={(e) => {
            e.dataTransfer.setData("text/wbs-id", node.wbs_id);
            e.dataTransfer.setData("text/wbs-parent-id", parentId ?? "");
            e.dataTransfer.effectAllowed = "move";
          }}
          onDragOver={(e) => {
            if (!canEdit) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            if (!isDragOver) setIsDragOver(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIsDragOver(false);
            }
          }}
          onDrop={(e) => {
            setIsDragOver(false);
            if (!canEdit) return;
            e.preventDefault();
            const draggedId = e.dataTransfer.getData("text/wbs-id");
            const previousParentId = e.dataTransfer.getData("text/wbs-parent-id") || null;
            if (!draggedId || draggedId === node.wbs_id) return;
            void moveWBSNode(projectId, draggedId, {
              new_parent_id: node.wbs_id,
              position: "sorted_child",
            })
              .then(() => {
                invalidate();
                offerUndo(t("wbs.moved"), async () => {
                  if (previousParentId) {
                    await moveWBSNode(projectId, draggedId, {
                      new_parent_id: previousParentId,
                      position: "sorted_child",
                    });
                  } else {
                    // Root move undo is not supported without a root-target API.
                    throw new Error(t("wbs.moveUndoRootUnsupported"));
                  }
                });
              })
              .catch((err: Error) => toast.error(err.message));
          }}
        >
          <div className="flex min-w-0 flex-1 items-start gap-2 sm:items-center sm:gap-2.5">
            {canEdit ? (
              <span
                className="hidden shrink-0 cursor-grab items-center text-muted-foreground/40 transition-colors group-hover:text-muted-foreground active:cursor-grabbing sm:inline-flex"
                aria-hidden="true"
                title={isFa ? "برای جابه‌جایی بکشید" : "Drag to move"}
              >
                <GripVertical className="size-3.5" />
              </span>
            ) : null}

            {hasChildren ? (
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:size-6 [&[data-state=closed]>svg]:ltr:-rotate-90 [&[data-state=closed]>svg]:rtl:rotate-90"
                  aria-label={effectiveExpanded ? t("wbs.collapse") : t("wbs.expand")}
                >
                  <ChevronDown className="size-4 transition-transform duration-200" />
                </button>
              </CollapsibleTrigger>
            ) : (
              <span
                className="inline-flex size-8 shrink-0 items-center justify-center sm:size-6"
                aria-hidden="true"
              >
                <span className="size-1.5 rounded-full bg-border" />
              </span>
            )}

            <span
              dir="ltr"
              className={`mt-1 shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-xs font-medium tabular-nums sm:mt-0 ${
                depth === 0
                  ? "border-brand-500/25 bg-brand-500/10 text-brand-700 dark:text-brand-300"
                  : "border-border/70 bg-muted/70 text-muted-foreground"
              }`}
            >
              {node.wbs_code}
            </span>

            {editing && canEdit ? (
              <div
                className="grid min-w-0 flex-1 gap-3.5 rounded-xl border border-primary/25 bg-card p-3.5 shadow-sm sm:grid-cols-2 sm:p-4 lg:grid-cols-4"
                data-testid={`wbs-edit-form-${node.wbs_code}`}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    cancelEdit();
                  }
                }}
              >
                <Field
                  name={`wbs-name-${node.wbs_id}`}
                  label={t("wbs.name")}
                  htmlFor={`wbs-name-input-${node.wbs_id}`}
                  className="sm:col-span-2"
                >
                  {() => (
                    <Input
                      id={`wbs-name-input-${node.wbs_id}`}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      dir={name ? "auto" : undefined}
                      className="min-h-11 text-base sm:min-h-9 sm:text-sm"
                      autoFocus
                    />
                  )}
                </Field>
                <Select
                  name={`wbs-status-${node.wbs_id}`}
                  label={t("wbs.status")}
                  aria-label={t("wbs.status")}
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as "draft" | "active" | "completed" | "on_hold")
                  }
                  options={[
                    { value: "draft", label: t("wbs.statusDraft") },
                    { value: "active", label: t("wbs.statusActive") },
                    { value: "completed", label: t("wbs.statusCompleted") },
                    { value: "on_hold", label: t("wbs.statusOnHold") },
                  ]}
                />
                <div data-testid={`wbs-responsible-select-${node.wbs_code}`} className="min-w-0">
                  <Select
                    name={`wbs-responsible-${node.wbs_id}`}
                    label={t("wbs.responsible")}
                    aria-label={t("wbs.responsible")}
                    value={responsible || NO_RESPONSIBLE}
                    onChange={(e) =>
                      setResponsible(e.target.value === NO_RESPONSIBLE ? "" : e.target.value)
                    }
                    options={[
                      { value: NO_RESPONSIBLE, label: t("wbs.responsibleNone") },
                      ...activeMembers.map((m) => ({
                        value: m.user_id!,
                        label: m.full_name || m.email || m.user_id!,
                      })),
                    ]}
                  />
                </div>
                <TextArea
                  name={`wbs-description-field-${node.wbs_id}`}
                  label={t("wbs.description")}
                  fieldClassName="sm:col-span-2"
                  className="min-h-20 resize-y text-base sm:text-sm"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  dir={description ? "auto" : undefined}
                  data-testid={`wbs-description-${node.wbs_code}`}
                />
                <TextArea
                  name={`wbs-acceptance-field-${node.wbs_id}`}
                  label={t("wbs.acceptanceCriteria")}
                  fieldClassName="sm:col-span-2"
                  className="min-h-20 resize-y text-base sm:text-sm"
                  value={acceptance}
                  onChange={(e) => setAcceptance(e.target.value)}
                  dir={acceptance ? "auto" : undefined}
                />
                <div className="flex items-center justify-end gap-2 border-t border-border pt-3 sm:col-span-2 lg:col-span-4">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="min-h-10 sm:min-h-8"
                    onClick={cancelEdit}
                  >
                    {t("wbs.cancel")}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    className="min-h-10 sm:min-h-8"
                    loading={updateMutation.isPending}
                    onClick={() => {
                      updateMutation.mutate({
                        wbs_name: name.trim() || node.wbs_name,
                        description,
                        responsible: responsible || null,
                        acceptance_criteria: acceptance,
                        status,
                      });
                    }}
                  >
                    {t("wbs.save")}
                  </Button>
                </div>
              </div>
            ) : (
              <div
                className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 sm:pt-0"
                onDoubleClick={canEdit ? openEdit : undefined}
              >
                <span
                  className={`min-w-0 break-words text-sm ${
                    depth === 0 ? "font-bold text-foreground" : "font-medium text-foreground"
                  }`}
                >
                  {node.wbs_name}
                </span>

                {hasChildren ? (
                  <span className="rounded-md bg-muted/70 px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground">
                    {node.children.length}
                  </span>
                ) : null}

                {node.status && node.status !== "active" ? (
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                      STATUS_STYLES[node.status] ?? "border-border bg-muted text-muted-foreground"
                    }`}
                  >
                    {STATUS_KEYS[node.status] ? t(STATUS_KEYS[node.status]) : node.status}
                  </span>
                ) : null}

                {responsibleLabel ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-muted/60 px-2 py-0.5 text-[11px] text-muted-foreground"
                    title={t("wbs.responsible")}
                    data-testid={`wbs-responsible-view-${node.wbs_code}`}
                  >
                    <User className="size-3 shrink-0" aria-hidden="true" />
                    <span className="sr-only">{t("wbs.responsible")}: </span>
                    <span className="max-w-[10rem] truncate">{responsibleLabel}</span>
                  </span>
                ) : null}

                {(node.description ?? "").trim() ? (
                  <span
                    className="max-w-full truncate text-xs text-muted-foreground sm:max-w-xs"
                    title={node.description}
                    data-testid={`wbs-description-view-${node.wbs_code}`}
                  >
                    {t("wbs.description")}: {node.description}
                  </span>
                ) : null}

                {(node.acceptance_criteria ?? "").trim() ? (
                  <span
                    className="inline-flex max-w-full items-center gap-1 truncate text-xs text-muted-foreground sm:max-w-xs"
                    title={node.acceptance_criteria}
                    data-testid={`wbs-acceptance-view-${node.wbs_code}`}
                  >
                    <CheckCircle2
                      className="size-3 shrink-0 text-success-600 dark:text-success-400"
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {t("wbs.acceptanceCriteria")}: {node.acceptance_criteria}
                    </span>
                  </span>
                ) : null}

                {isIncompleteLeaf ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-full border border-warning-500/30 bg-warning-500/10 px-2 py-0.5 text-[11px] font-medium text-warning-700 dark:text-warning-300"
                    title={t("wbs.packageMetaSingle")}
                  >
                    <span className="size-1.5 rounded-full bg-warning-500" aria-hidden="true" />
                    {isFa ? "نیاز به تکمیل" : "Incomplete"}
                  </span>
                ) : null}
              </div>
            )}
          </div>

          {!editing ? (
            <div className="flex flex-wrap items-center justify-between gap-2 ps-10 sm:ms-auto sm:shrink-0 sm:justify-end sm:gap-2.5 sm:ps-0">
              <div className="flex items-center gap-2">
                {weightWarning ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span
                        className="inline-flex items-center gap-1 rounded-lg border border-warning-500/30 bg-warning-500/10 px-1.5 py-0.5 text-[11px] font-medium text-warning-700 dark:text-warning-300"
                        title={t("wbs.weightWarning")}
                        role="img"
                        aria-label={t("wbs.weightWarning")}
                      >
                        <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="sm:hidden">
                          {isFa ? "مجموع وزن ≠ ۱۰۰٪" : "Weight ≠ 100%"}
                        </span>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>{t("wbs.weightWarning")}</TooltipContent>
                  </Tooltip>
                ) : null}

                {weightPct != null ? (
                  <span
                    className="flex w-24 items-center gap-2"
                    title={`${weightPct}%`}
                  >
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{ width: `${Math.min(100, weightPct)}%` }}
                      />
                    </span>
                    <span className="w-9 text-end text-xs tabular-nums text-muted-foreground">
                      {weightPct}%
                    </span>
                  </span>
                ) : null}
              </div>

              {canEdit ? (
                <div className={`flex items-center gap-1 ${revealClasses}`}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="size-9 sm:size-7"
                        onClick={openEdit}
                        aria-label={t("wbs.edit")}
                      >
                        <Pencil className="size-3.5 text-muted-foreground" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{t("wbs.edit")}</TooltipContent>
                  </Tooltip>

                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="size-9 sm:size-7"
                        onClick={() => {
                          setChildCode(defaultChildCode);
                          setAddingChild(true);
                          setExpanded(true);
                        }}
                        aria-label={t("wbs.addChild")}
                      >
                        <Plus className="size-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{t("wbs.addChild")}</TooltipContent>
                  </Tooltip>

                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="size-9 text-muted-foreground hover:text-destructive sm:size-7"
                        disabled={hasChildren}
                        aria-label={
                          hasChildren ? t("wbs.deleteDisabled") : t("wbs.delete")
                        }
                        onClick={() => deleteMutation.mutate()}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                      {hasChildren ? t("wbs.deleteDisabled") : t("wbs.delete")}
                    </TooltipContent>
                  </Tooltip>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <CollapsibleContent>
          {canEdit && addingChild ? (
            <div
              className="wbs-node-indent border-b border-border/50 bg-primary/5 py-2.5 pe-3"
              style={childFormDepthStyle}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setAddingChild(false);
                  setChildName("");
                }
              }}
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <div className="flex items-center gap-2">
                  <Input
                    placeholder={t("wbs.code")}
                    value={childCode || defaultChildCode}
                    disabled
                    dir="ltr"
                    className="min-h-10 w-24 shrink-0 font-mono text-sm sm:min-h-8"
                  />
                  <Input
                    placeholder={
                      isFa ? "نام زیرگره جدید..." : t("wbs.name")
                    }
                    value={childName}
                    onChange={(e) => setChildName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        submitChild();
                      }
                    }}
                    dir={childName ? "auto" : undefined}
                    autoFocus
                    className="min-h-10 flex-1 text-base sm:min-h-8 sm:w-64 sm:flex-initial sm:text-sm"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="min-h-10 sm:min-h-8"
                    onClick={() => {
                      setAddingChild(false);
                      setChildName("");
                    }}
                  >
                    {t("wbs.cancel")}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    className="min-h-10 sm:min-h-8"
                    disabled={!childName.trim()}
                    loading={createMutation.isPending}
                    onClick={submitChild}
                  >
                    {t("wbs.save")}
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {node.children.map((child) => (
            <WBSNodeRow
              key={child.wbs_id}
              node={child}
              projectId={projectId}
              parentId={node.wbs_id}
              depth={depth + 1}
              canEdit={canEdit}
              expandSignal={expandSignal}
              forceExpanded={forceExpanded}
            />
          ))}
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}
