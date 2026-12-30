import type { Meta, StoryObj } from "@storybook/react-vite";
import { Separator } from "@/components/ui/separator";

const meta = {
  title: "UI/Separator",
  component: Separator,
  tags: ["autodocs"],
} satisfies Meta<typeof Separator>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Variants: Story = {
  render: () => (
    <div className="velora-surface max-w-lg space-y-5 p-5">
      <Separator />
      <Separator variant="dashed" />
      <Separator variant="structural" />
      <Separator label="مشخصات فنی قرارداد" labelAlign="start" />
      <Separator label="بخش تأییدات کارفرما" labelAlign="center" variant="dashed" />
      <div className="flex h-6 items-center gap-3 text-xs text-muted-foreground">
        <span>پروژه برج A</span>
        <Separator orientation="vertical" />
        <span>فاز سازه</span>
        <Separator orientation="vertical" variant="dashed" />
        <span>شیفت روز</span>
      </div>
    </div>
  ),
};
