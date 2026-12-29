import type { Meta, StoryObj } from "@storybook/react-vite";
import { ShieldCheck, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

const meta = {
  title: "UI/AlertDialog",
  component: AlertDialog,
  tags: ["autodocs"],
} satisfies Meta<typeof AlertDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DestructiveAndApprovalGates: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="subtle-destructive">
            <Trash2 />
            حذف بسته کاری WBS
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent tone="danger">
          <AlertDialogHeader>
            <AlertDialogTitle>حذف بسته کاری «۱.۲.۴ بتن‌ریزی ستون‌ها»؟</AlertDialogTitle>
            <AlertDialogDescription>
              این عملیات قابل بازگشت فوری نخواهد بود و کلیه وزن‌های زیرمجموعه باید مجدداً
              تا ۱۰۰٪ تراز شوند.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction variant="destructive">تأیید و حذف</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="success">
            <ShieldCheck />
            تصویب و قفل صورت‌وضعیت ۱۴
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent tone="success">
          <AlertDialogHeader>
            <AlertDialogTitle>قفل‌کردن صورت‌وضعیت موقت شماره ۱۴</AlertDialogTitle>
            <AlertDialogDescription>
              پس از تصویب نهایی، مبلغ ۴۲,۸۵۰ میلیون ریال در دفتر تعهدات مالی پروژه ثبت و
              سند برای ویرایش مستقیم قفل می‌شود.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>بازبینی مجدد</AlertDialogCancel>
            <AlertDialogAction variant="success">تصویب و قفل سند</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  ),
};
