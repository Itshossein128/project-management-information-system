import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePermission, useProject } from "@/app/contexts/project-context";
import { fetchKickoffCharter, saveKickoffCharter, type KickoffCharter } from "@/app/lib/api/projects";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

const EMPTY: KickoffCharter = {
  justification: "",
  success_criteria: "",
  constraints: "",
  assumptions: "",
  key_stakeholders_summary: "",
  pm_authority: "",
};

interface Props {
  projectId: string;
}

export function KickoffCharterPanel({ projectId }: Props) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { project } = useProject();
  const { has } = usePermission(projectId);
  const canEdit = has("edit_project") && project?.status !== "archived";
  const [draft, setDraft] = useState<Partial<KickoffCharter>>({});

  useEffect(() => {
    setDraft({});
  }, [projectId]);

  const query = useQuery({
    queryKey: ["kickoff-charter", projectId],
    queryFn: async () => {
      try {
        return await fetchKickoffCharter(projectId);
      } catch {
        return EMPTY;
      }
    },
    enabled: Boolean(projectId) && project?.has_kickoff_charter !== false,
  });

  const loaded = query.data ?? EMPTY;
  const values: KickoffCharter = {
    justification: draft.justification ?? loaded.justification,
    success_criteria: draft.success_criteria ?? loaded.success_criteria,
    constraints: draft.constraints ?? loaded.constraints,
    assumptions: draft.assumptions ?? loaded.assumptions,
    key_stakeholders_summary: draft.key_stakeholders_summary ?? loaded.key_stakeholders_summary,
    pm_authority: draft.pm_authority ?? loaded.pm_authority,
  };

  const save = useMutation({
    mutationFn: () => saveKickoffCharter(projectId, values),
    onSuccess: (saved) => {
      toast.success(t("common.saved", "ذخیره شد"));
      setDraft({});
      queryClient.setQueryData(["kickoff-charter", projectId], saved);
      void queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      void queryClient.invalidateQueries({ queryKey: ["kickoff-charter", projectId] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const fields: { key: keyof typeof values; label: string }[] = [
    { key: "justification", label: t("project.charterJustification", "توجیه") },
    { key: "success_criteria", label: t("project.charterSuccess", "معیار موفقیت") },
    { key: "constraints", label: t("project.charterConstraints", "محدودیت‌ها") },
    { key: "assumptions", label: t("project.charterAssumptions", "فرضیات") },
    { key: "key_stakeholders_summary", label: t("project.charterStakeholders", "ذی‌نفعان کلیدی") },
    { key: "pm_authority", label: t("project.charterAuthority", "اختیار مدیر پروژه") },
  ];

  return (
    <section className="velora-surface mb-6 p-5 sm:p-6" data-testid="kickoff-charter-panel">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
        <h2 className="text-section-title">{t("project.charter")}</h2>
        {canEdit ? (
          <Button
            type="button"
            size="sm"
            loading={save.isPending}
            className="min-h-9 rounded-lg px-4"
            onClick={() => save.mutate()}
          >
            {t("common.save", "ذخیره")}
          </Button>
        ) : null}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {fields.map(({ key, label }) => (
          <div key={key} className="grid gap-1.5">
            <label htmlFor={`charter-${key}`} className="text-xs font-medium text-muted-foreground">
              {label}
            </label>
            <textarea
              id={`charter-${key}`}
              className="min-h-[76px] w-full rounded-lg border border-input bg-background/60 px-3 py-2 text-sm text-foreground shadow-2xs transition-[border-color,box-shadow] outline-none hover:border-brand-400/80 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-input/25"
              disabled={!canEdit}
              value={values[key]}
              onChange={(e) => setDraft((f) => ({ ...f, [key]: e.target.value }))}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
