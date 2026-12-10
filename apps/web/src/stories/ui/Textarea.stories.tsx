import type { Meta, StoryObj } from "@storybook/react-vite";
import { Textarea } from "@/components/ui/textarea";

const meta = {
  title: "UI/Textarea",
  component: Textarea,
  tags: ["autodocs"],
  args: {
    placeholder: "توضیحات فنی یا شرح عملیات اجرایی...",
    disabled: false,
  },
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  decorators: [
    (Story) => (
      <div className="max-w-md">
        <Story />
      </div>
    ),
  ],
};

export const States: Story = {
  render: () => (
    <div className="grid max-w-md gap-4">
      <Textarea placeholder="توضیحات عادی..." />
      <Textarea defaultValue="خطا در اعتبارسنجی شرح گزارش" aria-invalid={true} />
      <Textarea defaultValue="متن قفل‌شده پس از تأیید" disabled />
    </div>
  ),
};
