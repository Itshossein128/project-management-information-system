import type { Meta, StoryObj } from "@storybook/react-vite";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const meta = {
  title: "UI/Tabs",
  component: Tabs,
  tags: ["autodocs"],
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DefaultVariant: Story = {
  render: () => (
    <Tabs defaultValue="summary" className="max-w-lg">
      <TabsList>
        <TabsTrigger value="summary">خلاصه وضعیت</TabsTrigger>
        <TabsTrigger value="budget">بودجه و هزینه</TabsTrigger>
        <TabsTrigger value="cashflow">جریان نقدینگی</TabsTrigger>
      </TabsList>
      <TabsContent value="summary" className="rounded-lg border border-border bg-card p-4 text-sm">
        نمای کلی پیشرفت پروژه و شاخص‌های کلیدی عملکرد.
      </TabsContent>
      <TabsContent value="budget" className="rounded-lg border border-border bg-card p-4 text-sm">
        مقایسه بودجه مصوب با هزینه‌های واقعی و تعهدات.
      </TabsContent>
      <TabsContent value="cashflow" className="rounded-lg border border-border bg-card p-4 text-sm">
        جدول دریافت‌ها، پرداخت‌ها و پیش‌بینی نقدینگی ماهانه.
      </TabsContent>
    </Tabs>
  ),
};

export const LineVariant: Story = {
  render: () => (
    <Tabs defaultValue="activities" className="max-w-lg">
      <TabsList variant="line">
        <TabsTrigger value="activities">فعالیت‌ها</TabsTrigger>
        <TabsTrigger value="labor">نیروی انسانی</TabsTrigger>
        <TabsTrigger value="machinery">ماشین‌آلات</TabsTrigger>
      </TabsList>
      <TabsContent value="activities" className="pt-3 text-sm text-muted-foreground">
        فهرست فعالیت‌های روزانه ثبت‌شده در کارگاه.
      </TabsContent>
      <TabsContent value="labor" className="pt-3 text-sm text-muted-foreground">
        آمار نفرات مستقیم و غیرمستقیم در هر جبهه کاری.
      </TabsContent>
      <TabsContent value="machinery" className="pt-3 text-sm text-muted-foreground">
        ساعات کارکرد و توقف تجهیزات و ماشین‌آلات.
      </TabsContent>
    </Tabs>
  ),
};

export const PillsVariant: Story = {
  render: () => (
    <Tabs defaultValue="all" className="max-w-lg">
      <TabsList variant="pills">
        <TabsTrigger value="all">همه موارد</TabsTrigger>
        <TabsTrigger value="critical">مسیر بحرانی</TabsTrigger>
        <TabsTrigger value="delayed">دارای تأخیر</TabsTrigger>
      </TabsList>
      <TabsContent value="all" className="pt-3 text-sm text-muted-foreground">
        نمایش کلیه بسته‌های کاری فعال در پروژه.
      </TabsContent>
      <TabsContent value="critical" className="pt-3 text-sm text-muted-foreground">
        فقط فعالیت‌های با شناوری کل صفر روی مسیر بحرانی.
      </TabsContent>
      <TabsContent value="delayed" className="pt-3 text-sm text-muted-foreground">
        فعالیت‌هایی که از خط مبنای برنامه‌ای عقب هستند.
      </TabsContent>
    </Tabs>
  ),
};
