import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import type { DailyReportDetail } from "@/app/lib/api/daily-reports";
import { uploadProjectFile } from "@/app/lib/api/files";
import { fetchMembers } from "@/app/lib/api/members";
import { generateUUID, savePendingPhoto } from "@/app/lib/offlineDB";
import { isNetworkError } from "@/app/lib/offlineWrite";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  INACTIVE_ACTIVITY_WARNING_EN,
  INACTIVE_ACTIVITY_WARNING_FA,
  shouldWarnInactiveSiteActivity,
} from "./activity-guard";
import type { GridColumn, GridRow } from "./EditableGrid";
import { InlineGridTab } from "./InlineGridTab";

export interface TabRefData {
  activityOptions: { value: string; label: string }[];
  subcontractorOptions: { value: string; label: string }[];
}

export interface DailyTabProps extends TabRefData {
  projectId: string;
  reportId: string | null;
  report: DailyReportDetail | null;
  readOnly?: boolean;
  onChanged: () => void;
}

const SHIFT_OPTIONS = [
  { value: "shift_1", label: "ش۱" },
  { value: "shift_2", label: "ش۲" },
  { value: "shift_3", label: "ش۳" },
];

export function ActivityTab({
  projectId,
  reportId,
  report,
  readOnly,
  onChanged,
  activityOptions,
  subcontractorOptions,
}: DailyTabProps) {
  const { t } = useTranslation();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingResolver, setPendingResolver] = useState<((val: boolean) => void) | null>(null);

  const { data: members = [] } = useQuery({
    queryKey: ["members", projectId],
    queryFn: () => fetchMembers(projectId),
    enabled: Boolean(projectId),
  });
  const memberOptions = members
    .filter((m) => m.status === "active" && m.user_id)
    .map((m) => ({
      value: m.user_id!,
      label: m.full_name || m.email || m.mobile || m.user_id!,
    }));

  const columns: GridColumn[] = [
    {
      key: "activity_description",
      header: "شرح فعالیت",
      type: "combobox",
      comboOptions: activityOptions,
      refKey: "activity_ref",
      width: "220px",
      placeholder: "جستجو یا متن آزاد",
    },
    { key: "shift", header: "شیفت", type: "select", options: SHIFT_OPTIONS, width: "80px" },
    {
      key: "contractor_ref",
      header: "پیمانکار",
      type: "select",
      options: subcontractorOptions,
      width: "150px",
      placeholder: "انتخاب پیمانکار",
      testId: "activity-contractor-select",
    },
    { key: "headcount", header: "نفر", type: "number", width: "70px" },
    { key: "zone", header: "قطعه", width: "90px" },
    { key: "block", header: "بلوک", width: "90px" },
    { key: "floor", header: "طبقه", width: "90px" },
    {
      key: "location_detail",
      header: t("businessDepartment.unitReport.sections.activities.fields.locationDetail"),
      width: "180px",
    },
    { key: "quantity", header: "مقدار", type: "number", width: "90px" },
    { key: "quantity_measured", header: "اندازه‌گیری شده", type: "checkbox", width: "60px" },
    { key: "unit", header: "واحد", width: "80px" },
    {
      key: "responsible_user",
      header: "مسئول",
      type: "select",
      options: memberOptions,
      width: "140px",
      placeholder: "انتخاب عضو",
      testId: "activity-responsible-user",
    },
    { key: "photo_file", header: "عکس", type: "photo", width: "90px" },
  ];

  const handlePhotoUpload = async (file: File) => {
    if (isNetworkError()) {
      const photoId = generateUUID();
      const data = await file.arrayBuffer();
      await savePendingPhoto({
        photo_id: photoId,
        project_id: projectId,
        filename: file.name,
        content_type: file.type || "application/octet-stream",
        data,
      });
      return `pending:${photoId}`;
    }
    return uploadProjectFile(projectId, file);
  };

  const beforeSaveRow = useCallback(
    (_row: GridRow, payload: Record<string, unknown>): Promise<boolean> => {
      const qty = payload.quantity_measured !== false ? payload.quantity : null;
      if (shouldWarnInactiveSiteActivity(report?.site_status, qty)) {
        return new Promise<boolean>((resolve) => {
          setPendingResolver(() => resolve);
          setConfirmOpen(true);
        });
      }
      return Promise.resolve(true);
    },
    [report?.site_status],
  );

  const handleConfirm = () => {
    setConfirmOpen(false);
    if (pendingResolver) {
      pendingResolver(true);
      setPendingResolver(null);
    }
  };

  const handleCancel = () => {
    setConfirmOpen(false);
    if (pendingResolver) {
      pendingResolver(false);
      setPendingResolver(null);
    }
  };

  return (
    <>
      <InlineGridTab
        projectId={projectId}
        reportId={reportId}
        resource="activities"
        columns={columns}
        serverRows={report?.activities ?? []}
        onPhotoUpload={readOnly ? undefined : handlePhotoUpload}
        beforeSaveRow={beforeSaveRow}
        emptyRow={() => ({
          activity_description: "",
          activity_ref: null,
          shift: "shift_1",
          subcontractor_name: "",
          contractor_ref: "",
          subcontractor_ref: null,
          headcount: null,
          zone: "",
          block: "",
          floor: "",
          location_detail: "",
          quantity: null,
          quantity_measured: true,
          unit: "",
          responsible_user: null,
          responsible_name: "",
          photo_file: null,
        })}
        toPayload={(row: GridRow) => ({
          activity_description: row.activity_description ?? "",
          activity_ref: row.activity_ref ?? null,
          shift: row.shift ?? "shift_1",
          subcontractor_name: row.subcontractor_name ?? "",
          contractor_ref: row.contractor_ref || null,
          subcontractor_ref: row.subcontractor_ref ?? null,
          headcount: row.headcount ?? null,
          zone: row.zone ?? "",
          block: row.block ?? "",
          floor: row.floor ?? "",
          location_detail: row.location_detail ?? "",
          quantity: row.quantity_measured ? row.quantity ?? null : null,
          quantity_measured: row.quantity_measured ?? true,
          unit: row.unit ?? "",
          responsible_user: row.responsible_user || null,
          responsible_name: row.responsible_name ?? "",
          photo_file: row.photo_file ?? null,
        })}
        onChanged={onChanged}
        readOnly={readOnly}
      />

      <Dialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!open) handleCancel();
        }}
      >
        <DialogContent
          className="sm:max-w-md"
          data-testid="inactive-activity-confirm-dialog"
        >
          <DialogHeader>
            <DialogTitle>
              {t("dailyReports.inactiveActivityDialogTitle", "تأیید ثبت کارکرد در روز تعطیل")}
            </DialogTitle>
            <DialogDescription className="text-base font-medium text-foreground pt-2">
              {t(
                "dailyReports.inactiveSiteActivityWarning",
                INACTIVE_ACTIVITY_WARNING_FA,
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-4 flex gap-2 justify-end">
            <Button
              type="button"
              variant="outline"
              data-testid="inactive-activity-cancel-btn"
              onClick={handleCancel}
            >
              {t("dailyReports.cancelActivity", "انصراف")}
            </Button>
            <Button
              type="button"
              variant="default"
              data-testid="inactive-activity-confirm-btn"
              onClick={handleConfirm}
            >
              {t("dailyReports.confirmActivity", "تأیید و ثبت")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
