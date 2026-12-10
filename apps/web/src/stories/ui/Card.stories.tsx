import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Card className="max-w-md">
      <CardHeader className="border-b">
        <CardTitle>پروژه برج میلاد — فاز ۲</CardTitle>
        <CardDescription>کد پروژه: PRJ-1404-02</CardDescription>
        <CardAction>
          <Badge variant="success" label="فعال" />
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">پیشرفت فیزیکی</span>
          <span className="font-semibold tabular-nums">۶۸.۵٪</span>
        </div>
        <div className="flex justify-between">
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

export const InteractiveCard: Story = {
  render: () => (
    <Card className="card-interactive max-w-md cursor-pointer">
      <CardHeader>
        <CardTitle>کارت تعاملی (.card-interactive)</CardTitle>
        <CardDescription>با هاور روی کارت، افکت ارتفاع و حاشیه برند فعال می‌شود.</CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        مناسب برای لیست پروژه‌ها و کارت‌های قابل کلیک.
      </CardContent>
    </Card>
  ),
};
