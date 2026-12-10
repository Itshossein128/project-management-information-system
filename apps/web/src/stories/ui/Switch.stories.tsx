import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

const meta = {
  title: "UI/Switch",
  component: Switch,
  tags: ["autodocs"],
  argTypes: {
    size: {
      control: "select",
      options: ["default", "sm"],
    },
    disabled: { control: "boolean" },
  },
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {
  render: () => {
    const [enabled, setEnabled] = useState(true);
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Switch
            id="sw-default"
            checked={enabled}
            onCheckedChange={setEnabled}
          />
          <Label htmlFor="sw-default">همگام‌سازی خودکار آفلاین (Default)</Label>
        </div>
        <div className="flex items-center gap-3">
          <Switch id="sw-sm" size="sm" defaultChecked />
          <Label htmlFor="sw-sm">نسخه فشرده (sm)</Label>
        </div>
        <div className="flex items-center gap-3">
          <Switch id="sw-disabled" disabled />
          <Label htmlFor="sw-disabled">غیرفعال</Label>
        </div>
      </div>
    );
  },
};
