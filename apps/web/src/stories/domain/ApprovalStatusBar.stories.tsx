import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import type { DailyReportDetail, ReportStatus } from "@/app/lib/api/daily-reports";
import { ApprovalStatusBar } from "@/components/daily_reports/ApprovalStatusBar";

function buildMockReport(status: ReportStatus): DailyReportDetail {
  return {
    report_id: "rep-1042",
    report_date: "۱۴۰۵/۰۲/۰۴",
    day_of_week: "جمعه",
    shift: "day",
    work_front: "بلوک A",
    weather_condition: "clear",
    weather_condition_label: "آفتابی",
    temp_max: "24",
    temp_min: "12",
    site_status: "active",
    site_status_label: "فعال",
    general_notes: "",
    status,
    status_label: status,
    is_locked: status === "approved",
    is_current: true,
    version_number: 1,
    prepared_by_name: "مهندس رضایی",
    submitted_by_name: status === "draft" ? null : "مهندس رضایی",
    reviewed_by_name: status === "under_review" || status === "approved" ? "مهندس کریمی" : null,
    approved_by_name: status === "approved" ? "دکتر محمدی" : null,
    submitted_at: status === "draft" ? null : "2026-04-24T13:15:00Z",
    reviewed_at: status === "under_review" || status === "approved" ? "2026-04-24T14:40:00Z" : null,
    approved_at: status === "approved" ? "2026-04-24T16:10:00Z" : null,
    rejection_reason:
      status === "rejected"
        ? "مقدار بتن‌ریزی با رسید کارخانه همخوانی ندارد؛ لطفاً اصلاح و مجدداً ارسال شود."
        : "",
    synced_from_offline: false,
    local_id: null,
    created_at: "2026-04-24T08:30:00Z",
    updated_at: "2026-04-24T16:10:00Z",
    activities: [],
    labor: [],
    equipment: [],
    materials: [],
    concrete_logs: [],
    labor_camp: [],
    incidents: [],
  };
}

const meta = {
  title: "Domain/ApprovalStatusBar",
  component: ApprovalStatusBar,
  tags: ["autodocs"],
  args: {
    projectId: "demo-project",
    report: buildMockReport("submitted"),
    canApprove: true,
    canEdit: true,
    onSubmit: () => {},
    onReview: () => {},
    onApprove: () => {},
    onReject: () => {},
  },
} satisfies Meta<typeof ApprovalStatusBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const InteractiveWorkflow: Story = {
  render: () => {
    const [status, setStatus] = useState<ReportStatus>("submitted");
    const statuses: ReportStatus[] = ["draft", "submitted", "under_review", "approved", "rejected"];
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {statuses.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                status === s
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-muted"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
        <ApprovalStatusBar
          projectId="demo-project"
          report={buildMockReport(status)}
          canApprove
          canEdit
          onSubmit={() => setStatus("submitted")}
          onReview={() => setStatus("under_review")}
          onApprove={() => setStatus("approved")}
          onReject={() => setStatus("rejected")}
        />
      </div>
    );
  },
};

export const Mobile375Stepper: Story = {
  render: () => (
    <div className="mx-auto max-w-[375px] rounded-2xl border-2 border-border bg-background p-3">
      <p className="mb-2 text-xs text-muted-foreground">
        در موبایل، مراحل تأیید به صورت نوار افقی بدون خطوط اتصال معلق و دکمه‌های لمسی ۴۰px نمایش داده می‌شوند.
      </p>
      <ApprovalStatusBar
        projectId="demo-project"
        report={buildMockReport("under_review")}
        canApprove
        canEdit
        onSubmit={() => {}}
        onReview={() => {}}
        onApprove={() => {}}
        onReject={() => {}}
      />
    </div>
  ),
};
