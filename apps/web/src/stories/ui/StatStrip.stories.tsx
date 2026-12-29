import type { Meta, StoryObj } from "@storybook/react-vite";
import { Building2, CalendarDays, Coins, ShieldCheck } from "lucide-react";
import { StatItem, StatStrip } from "@/components/ui/stat-strip";

const meta = {
  title: "UI/StatStrip (Title Block)",
  component: StatStrip,
  tags: ["autodocs"],
} satisfies Meta<typeof StatStrip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EngineeringTitleBlock: Story = {
  render: () => (
    <StatStrip columns={4} accent>
      <StatItem
        icon={<Building2 />}
        label="کد کارگاه"
        value="PRJ-1404-07"
        hint="منطقه ۲۲ تهران · فاز سازه"
      />
      <StatItem
        icon={<Coins />}
        label="مبلغ پیمان مصوب"
        value="485,200"
        unit="میلیون ریال"
        tone="brand"
        hint="بر مبنای خط مبنای ۱"
      />
      <StatItem
        icon={<ShieldCheck />}
        label="شاخص عملکرد هزینه (CPI)"
        value="1.064"
        tone="success"
        hint="صرفه‌جویی ۶.۴٪ نسبت به بودجه"
      />
      <StatItem
        icon={<CalendarDays />}
        label="انحراف زمان‌بندی"
        value="-4"
        unit="روز"
        tone="warning"
        hint="تأخیر جزئی در جبهه غربی"
      />
    </StatStrip>
  ),
};
