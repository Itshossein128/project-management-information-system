import type { Meta, StoryObj } from "@storybook/react-vite";
import { SprintButton } from "@/components/ui/sprint-button";

const meta = {
  title: "UI/SprintButton",
  component: SprintButton,
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: ["primary", "secondary", "ghost", "danger"],
    },
    size: {
      control: "select",
      options: ["default", "xs", "sm", "lg", "icon"],
    },
    loading: { control: "boolean" },
    disabled: { control: "boolean" },
  },
  args: {
    children: "تأیید و ارسال",
    variant: "primary",
    loading: false,
    disabled: false,
  },
} satisfies Meta<typeof SprintButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LoadingState: Story = {
  args: {
    loading: true,
    children: "در حال ذخیره...",
  },
};

export const AllVariants: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <SprintButton variant="primary">Primary</SprintButton>
      <SprintButton variant="secondary">Secondary</SprintButton>
      <SprintButton variant="ghost">Ghost</SprintButton>
      <SprintButton variant="danger">Danger</SprintButton>
      <SprintButton variant="primary" loading>
        در حال ارسال
      </SprintButton>
    </div>
  ),
};
