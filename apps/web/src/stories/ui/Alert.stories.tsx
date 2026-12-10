import type { Meta, StoryObj } from "@storybook/react-vite";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

const meta = {
  title: "UI/Alert",
  component: Alert,
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: ["default", "info", "success", "warning", "destructive"],
    },
  },
} satisfies Meta<typeof Alert>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllVariants: Story = {
  render: () => (
    <div className="grid max-w-lg gap-3">
      <Alert>
        <Info className="size-4" />
        <AlertTitle>اطلاعیه پیش‌فرض (Default)</AlertTitle>
        <AlertDescription>
          اطلاعات این بخش به‌صورت خودکار با سرور مرکزی همگام‌سازی می‌شود.
        </AlertDescription>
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
          ارتباط با سرور برقرار نشد. لطفاً مجدداً تلاش کنید.
        </AlertDescription>
      </Alert>
    </div>
  ),
};
