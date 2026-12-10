import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Slider } from "@/components/ui/slider";

const meta = {
  title: "UI/Slider",
  component: Slider,
  tags: ["autodocs"],
} satisfies Meta<typeof Slider>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SingleAndRange: Story = {
  render: () => {
    const [single, setSingle] = useState([65]);
    const [range, setRange] = useState([25, 80]);
    return (
      <div className="max-w-md space-y-6">
        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <span>درصد پیشرفت</span>
            <span className="font-semibold tabular-nums">{single[0]}٪</span>
          </div>
          <Slider value={single} onValueChange={setSingle} min={0} max={100} step={5} />
        </div>
        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <span>بازه مجاز</span>
            <span className="font-semibold tabular-nums">
              {range[0]}٪ – {range[1]}٪
            </span>
          </div>
          <Slider value={range} onValueChange={setRange} min={0} max={100} step={5} />
        </div>
      </div>
    );
  },
};
