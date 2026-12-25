import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowRight, FileSpreadsheet, HelpCircle } from "lucide-react";
import {
  DEPT_VISUAL_META,
  SpecialtyUnitsQuickBar,
} from "@/components/department/specialty-units-quick-bar";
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
    subtitle: "مرور، بررسی و تأیید گزارش‌های تجمیعی واحدهای تخصصی",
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
            <Button variant="outline" size="sm" className="min-h-10 sm:min-h-8">
              <FileSpreadsheet className="size-4 text-success-600 dark:text-success-400" />
              خروجی بازه‌ای اکسل
            </Button>
            <Button variant="secondary" size="sm" className="min-h-10 sm:min-h-8">
              <HelpCircle className="size-4" />
              راهنمای صفحه
            </Button>
          </>
        }
      />
    </div>
  ),
};

export const EditorialAccentHeader: Story = {
  render: () => {
    const metaInfo = DEPT_VISUAL_META.buildings;
    const UnitIcon = metaInfo.Icon;
    return (
      <header className="relative overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
        <div className={`h-1 w-full bg-gradient-to-l ${metaInfo.topBarClass}`} />
        <div className="space-y-3 p-4 sm:space-y-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <div
                className={`flex size-10 shrink-0 items-center justify-center rounded-xl border sm:size-11 ${metaInfo.accentClass}`}
              >
                <UnitIcon className="size-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1 font-medium">
                    <ArrowRight className="size-3.5 rtl:rotate-0 ltr:rotate-180" aria-hidden="true" />
                    <span>پروژه</span>
                  </span>
                  <span aria-hidden="true">/</span>
                  <span className="truncate">واحدهای تخصصی</span>
                </div>
                <h1 className="mt-0.5 text-lg font-bold text-foreground sm:text-xl">
                  واحد ساختمان (ابنیه)
                </h1>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center">
              <Button variant="outline" size="sm" className="min-h-10 rounded-xl text-xs sm:min-h-9">
                <FileSpreadsheet className="size-4 text-success-600 dark:text-success-400" />
                خروجی اکسل
              </Button>
              <Button variant="secondary" size="sm" className="min-h-10 rounded-xl text-xs sm:min-h-9">
                <HelpCircle className="size-4" />
                راهنما
              </Button>
            </div>
          </div>

          <SpecialtyUnitsQuickBar projectId="demo-project" activeSlug="buildings" />
        </div>
      </header>
    );
  },
};

export const SkeletonRows: Story = {
  render: () => <LoadingSkeleton rows={4} />,
};
