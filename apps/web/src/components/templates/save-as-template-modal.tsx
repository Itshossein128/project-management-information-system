import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  getProjectTypeLabel,
  saveProjectAsTemplate,
  type ProjectType,
} from "@/app/lib/api/templates";
import { Modal } from "@/components/overlay/modal";
import { Button } from "@/components/ui/sprint-button";
import { Input, Select } from "@/components/form";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";

const PROJECT_TYPES: ProjectType[] = [
  "residential",
  "road",
  "commercial",
  "industrial",
  "epc",
  "other",
];

interface SaveAsTemplateModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
}

export function SaveAsTemplateModal({
  open,
  onOpenChange,
  projectId,
}: SaveAsTemplateModalProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const [templateName, setTemplateName] = useState("");
  const [description, setDescription] = useState("");
  const [projectType, setProjectType] = useState<ProjectType>("other");

  const saveMutation = useMutation({
    mutationFn: () =>
      saveProjectAsTemplate(projectId, {
        template_name: templateName,
        description,
        project_type: projectType,
      }),
    onSuccess: () => {
      toast.success(t("wbs.templateSaved"));
      onOpenChange(false);
      setTemplateName("");
      setDescription("");
      setProjectType("other");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={t("wbs.saveAsTemplate")}
      idBase="saveAsTemplate"
      className="max-w-lg"
    >
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="template-name">
            {t("wbs.templateName")} <span className="text-destructive">*</span>
          </Label>
          <Input
            id="template-name"
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
            dir={templateName ? "auto" : undefined}
            placeholder={t("wbs.templateNamePlaceholder")}
            className="min-h-11 text-base sm:min-h-10 sm:text-sm"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="template-description">{t("wbs.templateDescription")}</Label>
          <Input
            id="template-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            dir={description ? "auto" : undefined}
            className="min-h-11 text-base sm:min-h-10 sm:text-sm"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="template-type">{t("wbs.templateType")}</Label>
          <Select
            id="template-type"
            name="projectType"
            value={projectType}
            onChange={(e) => setProjectType(e.target.value as ProjectType)}
            options={PROJECT_TYPES.map((type) => ({
              value: type,
              label: getProjectTypeLabel(type, t),
            }))}
          />
        </div>
        <div className="flex justify-end gap-2 border-t border-border/60 pt-3">
          <Button variant="ghost" className="min-h-10 sm:min-h-9" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="primary"
            className="min-h-10 sm:min-h-9"
            loading={saveMutation.isPending}
            disabled={!templateName.trim()}
            onClick={() => saveMutation.mutate()}
          >
            {t("common.save")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
