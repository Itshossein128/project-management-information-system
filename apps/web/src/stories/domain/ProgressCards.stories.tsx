import type { Meta, StoryObj } from "@storybook/react-vite";
import { KPICard } from "@/components/progress/KPICard";
import { MiniProgressBar } from "@/components/progress/MiniProgressBar";

const meta = {
  title: "Domain/ProgressCards",
  component: KPICard,
  tags: ["autodocs"],
  args: {
    title: "پیشرفت فیزیکی کل",
    value: "۶۸.۴٪",
    subtitle: "برنامه: ۶۵.۰٪",
    trend: { label: "+۳.۴٪ جلوتر از برنامه", positive: true },
  },
} satisfies Meta<typeof KPICard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const KpiGrid: Story = {
  render: () => (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <KPICard
        title="شاخص عملکرد زمان (SPI)"
        value="1.052"
        subtitle="مقایسه با خط مبنا"
        trend={{ label: "مطابق برنامه (On Track)", positive: true }}
      />
      <KPICard
        title="شاخص عملکرد هزینه (CPI)"
        value="0.934"
        subtitle="انحراف هزینه: -۶.۶٪"
        trend={{ label: "نیاز به بازنگری بودجه", positive: false }}
      />
      <KPICard
        title="پیشرفت جبهه اسکلت"
        value="۷۲٪"
        footer="به‌روزرسانی از آخرین گزارش تأییدشده"
      >
        <div className="mt-3">
          <MiniProgressBar plannedPct={80} actualPct={72} />
        </div>
      </KPICard>
    </div>
  ),
};
