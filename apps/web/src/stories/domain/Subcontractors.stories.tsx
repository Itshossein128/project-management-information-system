import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { RiskBadge } from "@/components/subcontractors/RiskBadge";
import { ScoreSlider } from "@/components/subcontractors/ScoreSlider";

const meta = {
  title: "Domain/Subcontractors",
  component: ScoreSlider,
  tags: ["autodocs"],
  args: {
    label: "کیفیت اجرا",
    value: 8.5,
    onChange: () => {},
  },
} satisfies Meta<typeof ScoreSlider>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RiskAndEvaluation: Story = {
  render: () => {
    const [quality, setQuality] = useState(8.5);
    const [hse, setHse] = useState(7.0);
    return (
      <div className="max-w-md space-y-6 rounded-xl border border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">وضعیت ریسک پیمانکار:</span>
          <RiskBadge
            reasons={[
              "۲ اخطار ایمنی باز در ماه جاری",
              "تأخیر بیش از ۱۵ روز در جبهه شمالی",
            ]}
          />
        </div>
        <ScoreSlider label="کیفیت اجرا" value={quality} onChange={setQuality} />
        <ScoreSlider label="رعایت ایمنی و HSE" value={hse} onChange={setHse} />
      </div>
    );
  },
};
