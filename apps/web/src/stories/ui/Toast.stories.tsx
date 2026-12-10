import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

function ToastShowcase() {
  const toast = useToast();
  return (
    <div className="flex flex-wrap gap-3">
      <Button
        onClick={() => toast.success("گزارش روزانه با موفقیت ثبت شد.")}
      >
        نمایش Toast موفقیت
      </Button>
      <Button
        variant="outline"
        onClick={() => toast.warning("اتصال شبکه ناپایدار است؛ داده به‌صورت محلی ذخیره شد.")}
      >
        نمایش Toast هشدار
      </Button>
      <Button
        variant="destructive"
        onClick={() => toast.error("خطا در ارسال اطلاعات به سرور.")}
      >
        نمایش Toast خطا
      </Button>
      <Button
        variant="secondary"
        onClick={() =>
          toast.success("ردیف حذف شد.", {
            duration: 10000,
            action: {
              label: "بازگردانی",
              onClick: () => toast.success("عملیات بازگردانی انجام شد."),
            },
          })
        }
      >
        Toast با شمارنده بازگردانی (Undo)
      </Button>
    </div>
  );
}

const meta = {
  title: "UI/Toast",
  component: ToastShowcase,
  tags: ["autodocs"],
} satisfies Meta<typeof ToastShowcase>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {};
