import type { Meta, StoryObj } from "@storybook/react-vite";
import { ConstructionLoading, LoadingMark } from "@/components/ui/loading";
import { Button } from "@/components/ui/button";

const meta = {
  title: "UI/Loading",
  component: ConstructionLoading,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ConstructionLoading>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FullScreen: Story = { args: { fullScreen: true } };
export const Report: Story = {};
export const Inline: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-6 p-6">
      <Button loading>در حال ذخیره…</Button>
      <span className="inline-flex items-center gap-2 text-sm" role="status">
        <LoadingMark /> در حال همگام‌سازی…
      </span>
    </div>
  ),
};
