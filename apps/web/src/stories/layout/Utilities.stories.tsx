import type { Meta, StoryObj } from "@storybook/react-vite";
import { useMemo } from "react";
import { AppPreferencesBar } from "@/components/AppPreferencesBar";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useProductTour, type TourStepConfig } from "@/components/tour/useProductTour";
import SlidingText from "@/components/slidingText/SlidingText";

const meta = {
  title: "Layout/Utilities",
  component: AppPreferencesBar,
  tags: ["autodocs"],
} satisfies Meta<typeof AppPreferencesBar>;

export default meta;
type Story = StoryObj<typeof meta>;

function InteractiveTourDemo() {
  const steps = useMemo<TourStepConfig[]>(
    () => [
      {
        element: "[data-story-tour='toolbar']",
        popover: {
          title: "نوار ابزار و تنظیمات سریع",
          description:
            "از این بخش می‌توانید تم روشن/تاریک، زبان رابط کاربری و راهنمای تعاملی هر صفحه را کنترل کنید.",
          side: "bottom",
          align: "start",
        },
      },
      {
        element: "[data-story-tour='kpi']",
        popover: {
          title: "خلاصه وضعیت کارگاه",
          description:
            "شاخص‌های کلیدی پیشرفت پروژه با کدگذاری رنگی استاندارد ولورا (فولاد، نارنجی ایمنی و سبز عملیاتی) در یک نگاه نمایش داده می‌شوند.",
          side: "bottom",
          align: "center",
        },
      },
      {
        element: "[data-story-tour='sliding']",
        popover: {
          title: "نمایش هوشمند عناوین طولانی",
          description:
            "روی کارت نگه دارید تا نام فعالیت‌های طولانی بدون شکستن چیدمان جدول، به‌صورت نرم اسکرول شود.",
          side: "top",
          align: "start",
        },
      },
    ],
    [],
  );

  const { startTour } = useProductTour({
    tourId: "storybook-utilities-demo",
    steps,
    autoStart: false,
  });

  return (
    <div className="space-y-6">
      <div
        data-story-tour="toolbar"
        className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-4"
      >
        <AppPreferencesBar />
        <ProductTourButton onClick={startTour} />
      </div>

      <div
        data-story-tour="kpi"
        className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-3"
      >
        <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
          <p className="text-xs text-muted-foreground">پیشرفت فیزیکی</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">۶۸.۴٪</p>
        </div>
        <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
          <p className="text-xs text-muted-foreground">فعالیت‌های فعال</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">۲۴</p>
        </div>
        <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
          <p className="text-xs text-muted-foreground">هشدارهای ایمنی</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-safety-600 dark:text-safety-400">
            ۰
          </p>
        </div>
      </div>

      <div
        data-story-tour="sliding"
        className="sliding-card-demo max-w-xs rounded-xl border border-border bg-card p-4"
      >
        <p className="mb-1 text-xs text-muted-foreground">SlidingText (hover to scroll):</p>
        <SlidingText
          text="اجرای عملیات خاک‌برداری، نیلینگ و پایدارسازی گود فاز دوم برج میلاد"
          hoverSelector=".sliding-card-demo"
          animationDuration={4}
          className="text-sm font-medium"
        />
      </div>
    </div>
  );
}

export const PreferencesAndTour: Story = {
  render: () => <InteractiveTourDemo />,
};
