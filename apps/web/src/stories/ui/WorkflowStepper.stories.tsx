import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  WorkflowStepper,
  type WorkflowStepperItem,
} from "@/components/ui/workflow-stepper";

const STEPS: WorkflowStepperItem[] = [
  {
    key: "draft",
    label: "پیش‌نویس کارگاه",
    state: "completed",
    meta: "۱۴۰۵/۰۲/۲۰ · مهندس رضایی",
  },
  {
    key: "submitted",
    label: "ارسال‌شده",
    state: "completed",
    meta: "۱۴۰۵/۰۲/۲۰ · ۱۰:۳۰",
  },
  {
    key: "block",
    label: "بررسی مدیر بلوک",
    state: "skipped",
    badgeText: "رد شده (کارگاهی)",
  },
  {
    key: "review",
    label: "بازبینی ناظر عالی",
    state: "current",
  },
  {
    key: "approved",
    label: "تأیید و قفل",
    state: "pending",
  },
];

const meta = {
  title: "UI/WorkflowStepper",
  component: WorkflowStepper,
  tags: ["autodocs"],
  args: {
    steps: STEPS,
  },
} satisfies Meta<typeof WorkflowStepper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const InProgress: Story = {
  render: (args) => (
    <div className="surface-panel p-4">
      <WorkflowStepper {...args} />
    </div>
  ),
};

export const Rejected: Story = {
  render: () => (
    <div className="surface-panel p-4">
      <WorkflowStepper
        steps={STEPS.map((s) =>
          s.key === "review" ? { ...s, state: "rejected" } : s,
        )}
      />
    </div>
  ),
};
