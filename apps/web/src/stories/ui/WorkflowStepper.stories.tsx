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
    badgeText: "کارگاهی",
  },
  {
    key: "review",
    label: "بازبینی ناظر عالی",
    state: "current",
    badgeText: "مرحله جاری",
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
    orientation: "horizontal",
    compact: false,
  },
} satisfies Meta<typeof WorkflowStepper>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Horizontal: Story = {
  render: (args) => (
    <div className="surface-panel p-5">
      <WorkflowStepper {...args} />
    </div>
  ),
};

export const VerticalTimeline: Story = {
  render: () => (
    <div className="surface-panel max-w-md p-5">
      <WorkflowStepper steps={STEPS} orientation="vertical" />
    </div>
  ),
};

export const Rejected: Story = {
  render: () => (
    <div className="surface-panel p-5">
      <WorkflowStepper
        steps={STEPS.map((s) =>
          s.key === "review" ? { ...s, state: "rejected", badgeText: "نیاز به اصلاح" } : s,
        )}
      />
    </div>
  ),
};
