import type { Meta, StoryObj } from "@storybook/react-vite";
import { CodeBadge } from "@/components/ui/code-badge";

const meta = {
  title: "UI/CodeBadge",
  component: CodeBadge,
  tags: ["autodocs"],
  args: {
    code: "PRJ-1404-07",
    variant: "brand",
    size: "sm",
    copyable: true,
  },
} satisfies Meta<typeof CodeBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const EngineeringStamps: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <CodeBadge code="PRJ-1404-07" prefix="پروژه" variant="brand" copyable />
      <CodeBadge code="WBS 1.2.4.1" variant="default" size="sm" />
      <CodeBadge code="IPC-014" prefix="صورت‌وضعیت" variant="safety" copyable />
      <CodeBadge code="REV-03" variant="outline" size="xs" />
      <CodeBadge code="PO-1405-089" variant="default" copyable />
    </div>
  ),
};
