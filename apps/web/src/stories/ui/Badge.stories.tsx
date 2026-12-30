import type { Meta, StoryObj } from "@storybook/react-vite";
import { HardHat, Lock, ShieldCheck } from "lucide-react";
import { Badge, projectStatusBadge, projectStatusLabels } from "@/components/ui/badge";

const meta = {
  title: "UI/Badge",
  component: Badge,
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: ["brand", "safety", "success", "warning", "danger", "info", "neutral", "outline"],
    },
    size: {
      control: "select",
      options: ["sm", "md"],
    },
    dot: { control: "boolean" },
  },
  args: {
    label: "فعال",
    variant: "success",
    size: "md",
    dot: true,
  },
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const AllVariants: Story = {
  render: () => (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <Badge variant="brand" label="سازه / مهندسی" />
        <Badge variant="safety" label="کارگاهی / اقدام فوری" />
        <Badge variant="success" label="تأییدشده / فعال" />
        <Badge variant="warning" label="در انتظار بررسی" />
        <Badge variant="danger" label="بحرانی / ردشده" />
        <Badge variant="info" label="در حال انجام" />
        <Badge variant="neutral" label="پیش‌نویس" />
        <Badge variant="outline" label="آرشیو فنی" />
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <Badge variant="safety" size="sm" icon={<HardHat />} label="گزارش کارگاهی" />
        <Badge variant="success" size="sm" icon={<ShieldCheck />} label="تأیید HSE" />
        <Badge variant="outline" size="sm" icon={<Lock />} label="قفل‌شده" />
        <Badge variant="brand" size="sm" dot={false} label="نسخه ۳" />
      </div>
    </div>
  ),
};

export const ProjectStatuses: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-2.5">
      {Object.entries(projectStatusBadge).map(([status, variant]) => (
        <Badge
          key={status}
          variant={variant}
          label={projectStatusLabels[status] ?? status}
        />
      ))}
    </div>
  ),
};
