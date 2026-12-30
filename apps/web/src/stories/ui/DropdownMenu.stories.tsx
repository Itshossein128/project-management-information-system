import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import {
  Download,
  FileSpreadsheet,
  Lock,
  MoreHorizontal,
  Pencil,
  Send,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const meta = {
  title: "UI/DropdownMenu",
  component: DropdownMenu,
  tags: ["autodocs"],
} satisfies Meta<typeof DropdownMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ProjectActionsMenu: Story = {
  render: function ProjectActionsMenuDemo() {
    const [showBaseline, setShowBaseline] = useState(true);
    const [showCriticalOnly, setShowCriticalOnly] = useState(false);

    return (
      <div className="flex min-h-64 items-start justify-start p-4">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">
              <MoreHorizontal />
              عملیات گزارش روزانه
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuLabel>مدیریت سند کارگاهی</DropdownMenuLabel>
            <DropdownMenuGroup>
              <DropdownMenuItem>
                <Pencil />
                ویرایش جزئیات
                <DropdownMenuShortcut>E</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem>
                <Send />
                ارسال برای تأیید ناظر
                <DropdownMenuShortcut>⌘↵</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem>
                <Lock />
                قفل و تصویب نهایی
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Download />
                خروجی مهندسی
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuItem>
                  <FileSpreadsheet />
                  خروجی Excel (فرم ۴)
                </DropdownMenuItem>
                <DropdownMenuItem>خروجی PDF رسمی</DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>تنظیمات نمایش</DropdownMenuLabel>
            <DropdownMenuCheckboxItem
              checked={showBaseline}
              onCheckedChange={(v) => setShowBaseline(Boolean(v))}
            >
              نمایش خط مبنای برنامه‌ای
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={showCriticalOnly}
              onCheckedChange={(v) => setShowCriticalOnly(Boolean(v))}
            >
              فقط فعالیت‌های مسیر بحرانی
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive">
              <Trash2 />
              ابطال پیش‌نویس
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  },
};
