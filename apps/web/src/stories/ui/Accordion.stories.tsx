import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

const meta = {
  title: "UI/Accordion",
  component: Accordion,
  tags: ["autodocs"],
  args: {
    type: "single",
    collapsible: true,
  },
} satisfies Meta<typeof Accordion>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Accordion type="single" collapsible defaultValue="item-1" className="max-w-lg rounded-xl border border-border bg-card px-4">
      <AccordionItem value="item-1">
        <AccordionTrigger>۱. ساختار شکست کار (WBS)</AccordionTrigger>
        <AccordionContent className="text-muted-foreground">
          ساختار سلسله‌مراتبی بسته‌های کاری پروژه جهت اتصال گزارش‌های روزانه به برنامه زمان‌بندی و بودجه.
        </AccordionContent>
      </AccordionItem>
      <AccordionItem value="item-2">
        <AccordionTrigger>۲. محاسبه پیشرفت فیزیکی تلفیقی</AccordionTrigger>
        <AccordionContent className="text-muted-foreground">
          ترکیب وزن زمانی و هزینه مصوب برای محاسبه پیشرفت دقیق از گزارش‌های تأییدشده.
        </AccordionContent>
      </AccordionItem>
      <AccordionItem value="item-3">
        <AccordionTrigger>۳. همگام‌سازی آفلاین کارگاهی</AccordionTrigger>
        <AccordionContent className="text-muted-foreground">
          ذخیره‌سازی محلی در IndexedDB و ارسال خودکار پس از برقراری ارتباط شبکه.
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  ),
};
