import type { Meta, StoryObj } from "@storybook/react-vite";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const meta = {
  title: "UI/Label",
  component: Label,
  tags: ["autodocs"],
  args: {
    children: "نام پیمانکار",
  },
} satisfies Meta<typeof Label>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithInput: Story = {
  render: () => (
    <div className="grid max-w-sm gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="label-demo-input">عنوان پروژه</Label>
        <Input id="label-demo-input" placeholder="مجموعه مسکونی افق" />
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id="label-demo-check" defaultChecked />
        <Label htmlFor="label-demo-check">تأیید ضوابط HSE کارگاه</Label>
      </div>
    </div>
  ),
};
