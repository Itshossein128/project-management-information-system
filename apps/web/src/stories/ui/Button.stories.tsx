import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

const meta = {
  title: "UI/Button",
  component: Button,
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: [
        "default",
        "safety",
        "success",
        "blueprint",
        "subtle-destructive",
        "destructive",
        "outline",
        "secondary",
        "ghost",
        "link",
      ],
    },
    size: {
      control: "select",
      options: ["default", "xs", "sm", "lg", "icon", "icon-xs", "icon-sm", "icon-lg"],
    },
    loading: { control: "boolean" },
    disabled: { control: "boolean" },
    asChild: { table: { disable: true } },
  },
  args: {
    children: "ذخیره تغییرات",
    variant: "default",
    size: "default",
    loading: false,
    disabled: false,
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Variants: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="default">اصلی (Default)</Button>
      <Button variant="safety">توجه / اقدام ویژه (Safety)</Button>
      <Button variant="success">تأیید نهایی (Success)</Button>
      <Button variant="blueprint">نقشه مهندسی (Blueprint)</Button>
      <Button variant="secondary">ثانویه (Secondary)</Button>
      <Button variant="outline">حاشیه‌دار (Outline)</Button>
      <Button variant="ghost">شبح (Ghost)</Button>
      <Button variant="subtle-destructive">لغو اصلاحیه (Subtle Destructive)</Button>
      <Button variant="destructive">حذف (Destructive)</Button>
      <Button variant="link">لینک (Link)</Button>
    </div>
  ),
};

export const Sizes: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="xs">خیلی کوچک (xs)</Button>
      <Button size="sm">کوچک (sm)</Button>
      <Button size="default">پیش‌فرض (default)</Button>
      <Button size="lg">بزرگ (lg)</Button>
      <Button size="icon-xs" aria-label="افزودن">
        <Plus />
      </Button>
      <Button size="icon-sm" aria-label="افزودن">
        <Plus />
      </Button>
      <Button size="icon" aria-label="افزودن">
        <Plus />
      </Button>
      <Button size="icon-lg" aria-label="افزودن">
        <Plus />
      </Button>
    </div>
  ),
};

export const WithIconsAndDisabled: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button>
        <Save />
        ثبت گزارش
      </Button>
      <Button loading>در حال ذخیره...</Button>
      <Button variant="destructive">
        <Trash2 />
        حذف ردیف
      </Button>
      <Button disabled>غیرفعال</Button>
    </div>
  ),
};
