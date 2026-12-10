import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge, projectStatusBadge, projectStatusLabels } from "@/components/ui/badge";

const meta = {
  title: "UI/Badge",
  component: Badge,
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: ["success", "warning", "danger", "info", "neutral"],
    },
  },
  args: {
    label: "فعال",
    variant: "success",
  },
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const AllVariants: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-2.5">
      <Badge variant="success" label="تأییدشده / فعال" />
      <Badge variant="warning" label="در انتظار بررسی" />
      <Badge variant="danger" label="بحرانی / ردشده" />
      <Badge variant="info" label="در حال انجام" />
      <Badge variant="neutral" label="پیش‌نویس" />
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
