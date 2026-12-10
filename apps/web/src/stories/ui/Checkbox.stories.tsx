import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

const meta = {
  title: "UI/Checkbox",
  component: Checkbox,
  tags: ["autodocs"],
  argTypes: {
    disabled: { control: "boolean" },
    checked: { control: "boolean" },
  },
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {
  render: () => {
    const [checked, setChecked] = useState<boolean>(true);
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Checkbox
            id="cb-1"
            checked={checked}
            onCheckedChange={(v) => setChecked(Boolean(v))}
          />
          <Label htmlFor="cb-1">اندازه‌گیری مقدار انجام‌شده (Quantity Measured)</Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox id="cb-2" disabled />
          <Label htmlFor="cb-2">گزینه غیرفعال</Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox id="cb-3" aria-invalid={true} />
          <Label htmlFor="cb-3">دارای خطای اعتبارسنجی</Label>
        </div>
      </div>
    );
  },
};
