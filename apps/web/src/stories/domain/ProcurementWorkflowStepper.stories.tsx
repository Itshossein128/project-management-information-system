import type { Meta, StoryObj } from "@storybook/react-vite";
import type { WorkflowStep } from "@/app/lib/api/procurement";
import { ProcurementWorkflowStepper } from "@/components/procurement/ProcurementWorkflowStepper";

const SAMPLE_TIMELINE: WorkflowStep[] = [
  {
    code: "site_request",
    label: "ثبت درخواست کارگاه",
    required_role: "site_engineer",
    required_role_label: "مهندس کارگاه",
    state: "completed",
    completed_at: "2026-05-10T09:15:00Z",
    completed_by_name: "مهندس رضایی",
  },
  {
    code: "pm_review",
    label: "تأیید مدیر پروژه",
    required_role: "project_manager",
    required_role_label: "مدیر پروژه",
    state: "completed",
    completed_at: "2026-05-10T14:20:00Z",
    completed_by_name: "مهندس کریمی",
  },
  {
    code: "block_manager",
    label: "بررسی مدیر بلوک",
    required_role: "block_manager",
    required_role_label: "مدیر بلوک",
    state: "skipped",
  },
  {
    code: "procurement",
    label: "استعلام تدارکات",
    required_role: "procurement",
    required_role_label: "واحد تدارکات",
    state: "current",
  },
  {
    code: "finance",
    label: "تأیید مالی و خرید",
    required_role: "finance",
    required_role_label: "مدیر مالی",
    state: "pending",
  },
];

const meta = {
  title: "Domain/ProcurementWorkflowStepper",
  component: ProcurementWorkflowStepper,
  tags: ["autodocs"],
  args: {
    timeline: SAMPLE_TIMELINE,
    scope: "workshop",
    status: "in_progress",
  },
} satisfies Meta<typeof ProcurementWorkflowStepper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const InProgress: Story = {};

export const RejectedFlow: Story = {
  args: {
    status: "rejected",
    timeline: SAMPLE_TIMELINE.map((s, idx) =>
      idx === 3 ? { ...s, state: "rejected" } : s,
    ),
  },
};
