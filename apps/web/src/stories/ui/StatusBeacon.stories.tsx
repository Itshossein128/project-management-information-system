import type { Meta, StoryObj } from "@storybook/react-vite";
import { StatusBeacon } from "@/components/ui/status-beacon";

const meta = {
  title: "UI/StatusBeacon",
  component: StatusBeacon,
  tags: ["autodocs"],
  args: {
    status: "live",
    label: "کارگاه فعال (آنلاین)",
    pulse: true,
  },
} satisfies Meta<typeof StatusBeacon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllStates: Story = {
  render: () => (
    <div className="velora-surface flex max-w-2xl flex-wrap items-center gap-5 p-5">
      <StatusBeacon status="live" pulse label="عملیات فعال کارگاه" />
      <StatusBeacon status="active" label="در دست اجرا" />
      <StatusBeacon status="safety" pulse label="هشدار ایمنی HSE" />
      <StatusBeacon status="warning" label="در انتظار تأیید ناظر" />
      <StatusBeacon status="critical" pulse label="تأخیر مسیر بحرانی" />
      <StatusBeacon status="syncing" pulse label="در حال همگام‌سازی آفلاین" />
      <StatusBeacon status="idle" label="بایگانی‌شده" />
    </div>
  ),
};
