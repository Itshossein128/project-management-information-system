import type { Meta, StoryObj } from "@storybook/react-vite";
import { Bold, Italic, LayoutGrid, List } from "lucide-react";
import { useState } from "react";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const meta = {
  title: "UI/Toggle & ToggleGroup",
  component: Toggle,
  tags: ["autodocs"],
} satisfies Meta<typeof Toggle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SingleToggle: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      <Toggle aria-label="ضخیم">
        <Bold />
      </Toggle>
      <Toggle variant="outline" aria-label="کج" defaultPressed>
        <Italic />
      </Toggle>
    </div>
  ),
};

export const ViewModeGroup: Story = {
  render: () => {
    const [view, setView] = useState("grid");
    return (
      <ToggleGroup
        type="single"
        variant="outline"
        value={view}
        onValueChange={(v) => v && setView(v)}
      >
        <ToggleGroupItem value="grid" aria-label="نمای شبکه‌ای">
          <LayoutGrid />
          شبکه‌ای
        </ToggleGroupItem>
        <ToggleGroupItem value="list" aria-label="نمای جدولی">
          <List />
          جدولی
        </ToggleGroupItem>
      </ToggleGroup>
    );
  },
};
