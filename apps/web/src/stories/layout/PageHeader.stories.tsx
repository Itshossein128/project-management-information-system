import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Breadcrumb,
  LoadingSkeleton,
  PageHeader,
} from "@/components/layout/page-header";

const meta = {
  title: "Layout/PageHeader",
  component: PageHeader,
  tags: ["autodocs"],
  args: {
    title: "گزارش‌های روزانه کارگاه",
    subtitle: "مدیریت و بازبینی گزارش‌های ثبت‌شده توسط واحدهای تخصصی",
  },
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: (args) => (
    <div>
      <Breadcrumb
        items={[
          { label: "پروژه‌ها", href: "/projects" },
          { label: "برج میلاد — فاز ۲", href: "/projects/1" },
          { label: "گزارش‌های روزانه" },
        ]}
      />
      <PageHeader
        {...args}
        actions={
          <>
            <Button variant="outline" size="sm">
              خروجی اکسل
            </Button>
            <Button size="sm">
              <Plus />
              گزارش جدید
            </Button>
          </>
        }
      />
    </div>
  ),
};

export const SkeletonRows: Story = {
  render: () => <LoadingSkeleton rows={4} />,
};
