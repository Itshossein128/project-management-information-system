import type { Meta, StoryObj } from "@storybook/react-vite";
import { PlannedActualBar, Progress } from "@/components/ui/progress";

const meta = {
  title: "UI/Progress & EVM Meter",
  component: Progress,
  tags: ["autodocs"],
  argTypes: {
    tone: {
      control: "select",
      options: ["brand", "safety", "success", "warning", "danger", "info"],
    },
    size: {
      control: "select",
      options: ["xs", "sm", "md", "lg"],
    },
    value: { control: { type: "range", min: 0, max: 100 } },
    showScale: { control: "boolean" },
    striped: { control: "boolean" },
  },
  args: {
    value: 68,
    tone: "brand",
    size: "md",
    showScale: true,
    striped: false,
  },
} satisfies Meta<typeof Progress>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: (args) => (
    <div className="max-w-md space-y-4">
      <Progress {...args} />
    </div>
  ),
};

export const TonesAndCalibration: Story = {
  render: () => (
    <div className="velora-surface max-w-lg space-y-4 p-5">
      <Progress value={78} tone="brand" showScale />
      <Progress value={64} tone="success" showScale />
      <Progress value={52} tone="safety" showScale striped />
      <Progress value={42} tone="warning" showScale />
      <Progress value={28} tone="danger" showScale />
      <Progress value={85} tone="info" size="sm" />
    </div>
  ),
};

export const PlannedVsActualEVM: Story = {
  render: () => (
    <div className="velora-surface max-w-xl space-y-5 p-5">
      <PlannedActualBar
        label="۱.۱ اسکلت فلزی و سقف‌های عرشه فولادی"
        actual={74.5}
        planned={68.0}
      />
      <PlannedActualBar
        label="۱.۲ تأسیسات مکانیکی موتورخانه"
        actual={49.2}
        planned={56.0}
      />
      <PlannedActualBar
        label="۱.۳ نازک‌کاری و نمای کرتین‌وال"
        actual={22.0}
        planned={39.5}
      />
    </div>
  ),
};
