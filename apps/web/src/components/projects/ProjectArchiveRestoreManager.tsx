import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { UserCog } from "lucide-react";
import { lookupUsers } from "@/app/lib/api/members";
import { updateProject, type ProjectDetail } from "@/app/lib/api/projects";
import { Input, Label } from "@/components/form";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

export function ProjectArchiveRestoreManager({ project }: { project: ProjectDetail }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");

  const users = useQuery({
    queryKey: ["restore-manager-lookup", search],
    queryFn: () => lookupUsers(search),
    enabled: search.trim().length >= 2,
  });

  const save = useMutation({
    mutationFn: () => updateProject(project.project_id, { project_manager: selected }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["project", project.project_id] });
      toast.success(t("common.saved"));
    },
  });

  return (
    <section
      id="restore-manager"
      className="velora-surface overflow-hidden border-warning-400/50"
    >
      <div className="flex items-center gap-3 border-b border-warning-400/30 bg-warning-50/70 px-5 py-4 dark:bg-warning-950/25 sm:px-6">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-warning-300/70 bg-warning-100/80 text-warning-800 dark:border-warning-500/40 dark:bg-warning-900/40 dark:text-warning-200">
          <UserCog className="size-4" aria-hidden="true" />
        </span>
        <div className="space-y-0.5">
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            {t("projectRestore.completeManager")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("projectRestore.managerHint")}</p>
        </div>
      </div>

      <div className="space-y-4 p-5 sm:p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="restore-manager-search">{t("projectRestore.searchManager")}</Label>
            <Input
              id="restore-manager-search"
              data-testid="restore-manager-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="restore-manager-select">{t("projectRestore.chooseManager")}</Label>
            <select
              id="restore-manager-select"
              data-testid="restore-manager-select"
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-2xs transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">{t("projectRestore.chooseManager")}</option>
              {(users.data ?? []).map((user) => (
                <option key={user.user_id} value={user.user_id}>
                  {user.full_name || user.mobile || user.email || t("projectRestore.chooseManager")}
                </option>
              ))}
            </select>
          </div>
        </div>

        {save.isError ? (
          <p role="alert" className="text-xs font-medium text-destructive">
            {t("projectRestore.managerError")}
          </p>
        ) : null}

        <div className="flex justify-end">
          <Button
            type="button"
            data-testid="restore-manager-save"
            disabled={!selected || save.isPending}
            onClick={() => save.mutate()}
          >
            {t("common.save")}
          </Button>
        </div>
      </div>
    </section>
  );
}
