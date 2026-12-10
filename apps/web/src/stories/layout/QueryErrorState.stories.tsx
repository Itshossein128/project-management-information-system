import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryErrorState } from "@/components/layout/query-error-state";

const meta = {
  title: "Layout/QueryErrorState",
  component: QueryErrorState,
  tags: ["autodocs"],
} satisfies Meta<typeof QueryErrorState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LoadFailedWithRetry: Story = {
  args: {
    message: "بارگذاری اطلاعات بودجه پروژه با خطا مواجه شد.",
    onRetry: () => {},
  },
};
