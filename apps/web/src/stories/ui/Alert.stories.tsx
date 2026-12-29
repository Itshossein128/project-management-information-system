import type { Meta, StoryObj } from "@storybook/react-vite";
import { AlertCircle, AlertTriangle, CheckCircle2, HardHat, Info } from "lucide-react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

const meta = {
  title: "UI/Alert",
  component: Alert,
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "safety", "info", "success", "warning", "destructive"],
    },
  },
} satisfies Meta<typeof Alert>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllVariants: Story = {
  render: () => (
    <div className="grid max-w-xl gap-3">
      <Alert>
        <Info className="size-4" />
        <AlertTitle>اطلاعیه پیش‌فرض (Default)</AlertTitle>
        <AlertDescription>
          اطلاعات این بخش به‌صورت خودکار با سرور مرکزی همگام‌سازی می‌شود.
        </AlertDescription>
      </Alert>

      <Alert variant="safety">
        <HardHat className="size-4" />
        <AlertTitle>هشدار ایمنی و عملیات کارگاه (Safety)</AlertTitle>
        <AlertDescription>
          بتن‌ریزی سقف طبقه ۴ نیازمند ثبت تأییدیه آزمایشگاه بتن پیش از شروع شیفت عصر است.
        </AlertDescription>
        <AlertAction>
          <Button size="xs" variant="safety">ثبت تأییدیه آزمایشگاه</Button>
          <Button size="xs" variant="outline">مشاهده چک‌لیست</Button>
        </AlertAction>
      </Alert>

      <Alert variant="info">
        <Info className="size-4" />
        <AlertTitle>در حال بررسی (Info)</AlertTitle>
        <AlertDescription>
          این گزارش در صف بازبینی ناظر فنی قرار دارد.
        </AlertDescription>
      </Alert>

      <Alert variant="success">
        <CheckCircle2 className="size-4" />
        <AlertTitle>تأیید و قفل‌شده (Success)</AlertTitle>
        <AlertDescription>
          تمامی بخش‌های گزارش روزانه با موفقیت تأیید نهایی شدند.
        </AlertDescription>
      </Alert>

      <Alert variant="warning">
        <AlertTriangle className="size-4" />
        <AlertTitle>نیازمند توجه (Warning)</AlertTitle>
        <AlertDescription>
          ساختار شکست کار (WBS) برای این پروژه هنوز تکمیل نشده است.
        </AlertDescription>
      </Alert>

      <Alert variant="destructive">
        <AlertCircle className="size-4" />
        <AlertTitle>خطا در ثبت اطلاعات (Destructive)</AlertTitle>
        <AlertDescription>
          ارتباط با سرور برقرار نشد. داده‌های ثبت‌شده به‌صورت آفلاین ذخیره شده‌اند.
        </AlertDescription>
      </Alert>
    </div>
  ),
};
