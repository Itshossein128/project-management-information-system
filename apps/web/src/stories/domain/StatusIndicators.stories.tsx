import type { Meta, StoryObj } from "@storybook/react-vite";
import { RowSyncStatusBadge } from "@/components/department/row-sync-status-badge";
import { UnsetQuantityBadge } from "@/components/daily_reports/UnsetQuantityBadge";

const meta = {
  title: "Domain/StatusIndicators",
  component: RowSyncStatusBadge,
  tags: ["autodocs"],
  argTypes: {
    status: {
      control: "select",
      options: ["synced", "pending", "sending", "failed", "conflict"],
    },
  },
  args: {
    status: "pending",
  },
} satisfies Meta<typeof RowSyncStatusBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SyncAndQuantityBadges: Story = {
  render: () => (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <RowSyncStatusBadge status="synced" />
        <RowSyncStatusBadge status="pending" />
        <RowSyncStatusBadge status="sending" />
        <RowSyncStatusBadge status="failed" />
        <RowSyncStatusBadge status="conflict" />
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span>مقدار ثبت‌نشده:</span>
        <UnsetQuantityBadge quantity={null} quantityMeasured={false} />
        <span>مقدار ثبت‌شده:</span>
        <span className="font-semibold tabular-nums">
          <UnsetQuantityBadge quantity="120.5" quantityMeasured={true} />
        </span>
      </div>
    </div>
  ),
};
