import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CodeBadge } from "@/components/ui/code-badge";
import { PlannedActualBar } from "@/components/ui/progress";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const meta = {
  title: "UI/Card",
  component: Card,
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "elevated", "muted", "interactive", "accent", "blueprint"],
    },
    accentTone: {
      control: "select",
      options: ["brand", "safety", "success", "warning", "danger", "info"],
    },
  },
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Card className="max-w-md">
      <CardHeader className="border-b">
        <CardTitle>پروژه برج میلاد — فاز ۲</CardTitle>
        <CardDescription className="flex items-center gap-2 pt-0.5">
          <span>کد پروژه:</span>
          <CodeBadge code="PRJ-1404-02" size="xs" />
        </CardDescription>
        <CardAction>
          <Badge variant="success" label="فعال" />
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <PlannedActualBar
          label="پیشرفت فیزیکی کل"
          actual={68.5}
          planned={64.0}
          size="sm"
        />
        <div className="flex justify-between pt-1">
          <span className="text-muted-foreground">شاخص SPI</span>
          <span className="font-semibold tabular-nums">1.04</span>
        </div>
      </CardContent>
      <CardFooter className="justify-end gap-2 border-t">
        <Button variant="outline" size="sm">
          جزئیات
        </Button>
        <Button size="sm">گزارش روزانه</Button>
      </CardFooter>
    </Card>
  ),
};

export const ArchitecturalVariants: Story = {
  render: () => (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      <Card variant="blueprint">
        <CardHeader>
          <CardTitle>کارت نقشه (Blueprint)</CardTitle>
          <CardDescription>خط ساختاری ۳ پیکسلی + شبکه نقطه‌ای مهندسی در سربرگ</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          مناسب برای خلاصه قرارداد، شناسنامه پروژه و پنل‌های فنی کلیدی.
        </CardContent>
      </Card>

      <Card variant="accent" accentTone="success">
        <CardHeader>
          <CardTitle>کارت خط سیگنال (Accent)</CardTitle>
          <CardDescription>خط ساختاری رنگی متناسب با وضعیت (Brand / Success / Warning / Danger)</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          تمایز بصری بدون رنگ‌پاشی سنگین و شلوغی صفحه.
        </CardContent>
      </Card>

      <Card variant="interactive">
        <CardHeader>
          <CardTitle>کارت تعاملی (Interactive)</CardTitle>
          <CardDescription>ارتفاع و حاشیه فولادی هنگام هاور</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          مناسب برای کاشی‌های ماژول و کارت‌های قابل کلیک در داشبورد.
        </CardContent>
      </Card>

      <Card variant="muted">
        <CardHeader>
          <CardTitle>کارت فرورفته (Muted)</CardTitle>
          <CardDescription>پس‌زمینه بتنی ملایم برای بخش‌های ثانویه</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          مناسب برای یادداشت‌های تکمیلی، پیش‌نمایش‌ها و اطلاعات فرعی.
        </CardContent>
      </Card>

      <Card variant="elevated">
        <CardHeader>
          <CardTitle>کارت برجسته (Elevated)</CardTitle>
          <CardDescription>سایه عمقی بیشتر برای پنل‌های کانونی</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          مناسب برای خلاصه پرداخت‌ها یا کارت‌های اولویت اول.
        </CardContent>
      </Card>
    </div>
  ),
};
