import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Activity,
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  Coins,
  Download,
  HardHat,
  Layers,
  Plus,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { Breadcrumb, PageHeader } from "@/components/layout/page-header";
import { KPICard } from "@/components/progress/KPICard";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarGroup } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CodeBadge } from "@/components/ui/code-badge";
import { PlannedActualBar } from "@/components/ui/progress";
import { StatItem, StatStrip } from "@/components/ui/stat-strip";
import { StatusBeacon } from "@/components/ui/status-beacon";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WorkflowStepper } from "@/components/ui/workflow-stepper";

function ControlRoomShowcaseView() {
  return (
    <div className="app-canvas min-h-screen rounded-2xl border border-border/80 p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Top Architectural Workspace Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/80 pb-4">
        <BrandMark size="md" subtitle="اتاق کنترل پروژه عمرانی" />
        <div className="flex flex-wrap items-center gap-3">
          <StatusBeacon status="live" pulse label="کارگاه متصل · همگام" />
          <AvatarGroup max={4} size="sm">
            <Avatar size="sm" tone="solid"><AvatarFallback>مر</AvatarFallback></Avatar>
            <Avatar size="sm" tone="safety"><AvatarFallback>سع</AvatarFallback></Avatar>
            <Avatar size="sm" tone="success"><AvatarFallback>ن‌م</AvatarFallback></Avatar>
            <Avatar size="sm" tone="info"><AvatarFallback>حک</AvatarFallback></Avatar>
            <Avatar size="sm" tone="brand"><AvatarFallback>ف‌ش</AvatarFallback></Avatar>
          </AvatarGroup>
        </div>
      </div>

      {/* Page Header & Breadcrumb */}
      <div>
        <Breadcrumb
          items={[
            { label: "پروژه‌ها", href: "#" },
            { label: "مجتمع تجاری-اداری سپهر", href: "#" },
            { label: "داشبورد کنترل یکپارچه" },
          ]}
        />
        <PageHeader
          accent="safety"
          icon={<Building2 />}
          eyebrow="منطقه ۲۲ تهران · پیمان EPC سازه و تأسیسات"
          title="مجتمع تجاری-اداری سپهر — فاز ۲"
          code="PRJ-1404-07"
          badge={<Badge variant="success" label="فعال" />}
          subtitle="نمای لحظه‌ای شاخص‌های ارزش کسب‌شده (EVM)، پیشرفت فیزیکی جبهه‌های کاری و چرخه تأیید کارگاه."
          actions={
            <>
              <Button variant="blueprint" size="sm">
                <Download />
                گزارش مدیریتی
              </Button>
              <Button variant="safety" size="sm">
                <Plus />
                ثبت گزارش روزانه
              </Button>
            </>
          }
        />
      </div>

      {/* Engineering Title Block */}
      <StatStrip columns={4} accent>
        <StatItem
          icon={<Layers />}
          label="مساحت زیربنا"
          value="42,800"
          unit="متر مربع"
          hint="۱۴ طبقه روی همکف + ۴ طبقه پارکینگ"
        />
        <StatItem
          icon={<Coins />}
          label="بودجه مصوب خط مبنا"
          value="485,200"
          unit="میلیون ریال"
          tone="brand"
          hint="تراز مالی با صورت‌وضعیت ۱۴"
        />
        <StatItem
          icon={<CalendarClock />}
          label="تاریخ اتمام برنامه‌ای"
          value="1406/04/31"
          tone="info"
          hint="۳۴۲ روز تقویمی باقیمانده"
        />
        <StatItem
          icon={<HardHat />}
          label="نفرات فعال امروز"
          value="148"
          unit="نفر"
          tone="success"
          hint="۶ پیمانکار جزء · بدون حادثه HSE"
        />
      </StatStrip>

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard
          tone="brand"
          icon={<Activity />}
          title="شاخص زمان‌بندی (SPI)"
          value="1.042"
          subtitle="بر مبنای خط مبنای مصوب شماره ۲"
          trend={{ label: "جلوتر از برنامه", positive: true }}
          interactive
        />
        <KPICard
          tone="success"
          icon={<TrendingUp />}
          title="پیشرفت فیزیکی کل"
          value="68.75%"
          progress={{ actual: 68.75, planned: 65.2 }}
          subtitle="برنامه‌ای تا امروز: 65.2%"
          trend={{ label: "+3.55% انحراف مثبت", positive: true }}
          interactive
        />
        <KPICard
          tone="info"
          icon={<Coins />}
          title="شاخص هزینه (CPI)"
          value="0.968"
          progress={{ actual: 71.4, planned: 68.75, tone: "info" }}
          subtitle="مصرف بودجه ۷۱.۴٪ از کل پیمان"
          trend={{ label: "نیاز به پایش هزینه", positive: false }}
          interactive
        />
        <KPICard
          tone="safety"
          icon={<ShieldAlert />}
          title="هشدارهای مسیر بحرانی"
          value="3"
          subtitle="۲ قلم تأمین مصالح · ۱ تأییدیه ناظر"
          trend={{ label: "نیازمند اقدام فوری", positive: false }}
          interactive
        />
      </div>

      {/* Main Split: Blueprint EVM Breakdown + Approval Workflow */}
      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <Card variant="blueprint">
          <CardHeader className="border-b border-border/75">
            <CardTitle>پیشرفت جبهه‌های کاری (برنامه‌ای در برابر واقعی)</CardTitle>
            <CardDescription>
              مقایسه درصد اجرای واقعی هر بسته WBS با خط عمودی خط مبنای برنامه‌ای
            </CardDescription>
            <CardAction>
              <CodeBadge code="WBS-L1" variant="brand" size="xs" />
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-5">
            <PlannedActualBar
              label="۱.۱ سازه بتنی و دیوارهای برشی"
              actual={86.4}
              planned={82.0}
            />
            <PlannedActualBar
              label="۱.۲ تأسیسات مکانیکی و رایزرها"
              actual={58.5}
              planned={64.0}
            />
            <PlannedActualBar
              label="۱.۳ تأسیسات برقی و تابلوهای قدرت"
              actual={61.2}
              planned={60.5}
            />
            <PlannedActualBar
              label="۱.۴ نمای کرتین‌وال و عایق حرارتی"
              actual={29.0}
              planned={44.5}
            />
          </CardContent>
        </Card>

        <Card variant="accent" accentTone="brand">
          <CardHeader className="border-b border-border/75">
            <CardTitle>گردش تأیید صورت‌وضعیت ۱۴</CardTitle>
            <CardDescription>
              وضعیت زنجیره تصویب مهندسی و مالی
            </CardDescription>
            <CardAction>
              <CodeBadge code="IPC-014" variant="safety" size="xs" copyable />
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-4">
            <WorkflowStepper
              orientation="vertical"
              compact
              steps={[
                {
                  key: "site",
                  label: "تنظیم دفتر فنی کارگاه",
                  state: "completed",
                  meta: "۱۴۰۵/۰۲/۱۸ · مهندس کریمی",
                },
                {
                  key: "supervisor",
                  label: "کنترل و متره دستگاه نظارت",
                  state: "completed",
                  meta: "۱۴۰۵/۰۲/۲۰ · مهندس رضایی",
                },
                {
                  key: "pm",
                  label: "تأیید مدیر پروژه",
                  state: "current",
                  badgeText: "در دست بررسی",
                  meta: "مهلت پاسخ: ۲۴ ساعت آینده",
                },
                {
                  key: "finance",
                  label: "تصویب و قفل مالی کارفرما",
                  state: "pending",
                },
              ]}
            />
            <Alert variant="safety">
              <AlertTriangle />
              <AlertTitle>هشدار تأمین میلگرد AIII سایز ۲۰</AlertTitle>
              <AlertDescription>
                موجودی انبار کارگاه برای ۶ روز آینده کفایت می‌کند؛ سفارش خرید PO-1405-089 در انتظار تأیید نهایی است.
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>
      </div>

      {/* Tabbed Dense Operational Table */}
      <Card>
        <CardHeader className="border-b border-border/75 pb-4">
          <CardTitle>پایش بسته‌های بحرانی و گزارش‌های اخیر</CardTitle>
          <CardAction>
            <Badge variant="brand" size="sm" icon={<CheckCircle2 />} label="ترازشده با گزارش روزانه" />
          </CardAction>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="wbs">
            <TabsList variant="line" className="mb-4 w-full">
              <TabsTrigger value="wbs">بسته‌های مسیر بحرانی</TabsTrigger>
              <TabsTrigger value="procurement">اقلام تدارکات</TabsTrigger>
            </TabsList>
            <TabsContent value="wbs">
              <Table density="compact" striped>
                <TableHeader>
                  <TableRow>
                    <TableHead>کد WBS</TableHead>
                    <TableHead>شرح بسته کاری</TableHead>
                    <TableHead>مسئول</TableHead>
                    <TableHead>پیشرفت واقعی</TableHead>
                    <TableHead>وضعیت</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow data-state="selected">
                    <TableCell>
                      <CodeBadge code="1.1.4" variant="brand" size="xs" />
                    </TableCell>
                    <TableCell className="font-medium">بتن‌ریزی سقف طبقه نهم — زون شرقی</TableCell>
                    <TableCell>مهندس مرادی</TableCell>
                    <TableCell className="font-semibold">
                      <bdi dir="ltr">92.0%</bdi>
                    </TableCell>
                    <TableCell>
                      <Badge variant="success" size="sm" label="مطابق برنامه" />
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>
                      <CodeBadge code="1.2.2" size="xs" />
                    </TableCell>
                    <TableCell className="font-medium">لوله‌کشی چیلر و کلکتور موتورخانه</TableCell>
                    <TableCell>مهندس شریفی</TableCell>
                    <TableCell className="font-semibold">
                      <bdi dir="ltr">58.5%</bdi>
                    </TableCell>
                    <TableCell>
                      <Badge variant="warning" size="sm" label="۵.۵٪ عقب‌تر" />
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>
                      <CodeBadge code="1.4.1" size="xs" />
                    </TableCell>
                    <TableCell className="font-medium">زیرسازی شاسی فلزی کرتین‌وال شمالی</TableCell>
                    <TableCell>پیمانکار نماسازه</TableCell>
                    <TableCell className="font-semibold text-danger-600 dark:text-danger-400">
                      <bdi dir="ltr">29.0%</bdi>
                    </TableCell>
                    <TableCell>
                      <Badge variant="danger" size="sm" label="تاخیر بحرانی" />
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </TabsContent>
            <TabsContent value="procurement">
              <p className="py-4 text-sm text-muted-foreground">
                تمامی سفارش‌های خرید متصل به برنامه زمان‌بندی در وضعیت پایش فعال قرار دارند.
              </p>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}

const meta: Meta = {
  title: "Foundation/Control Room Showcase",
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

export const VeloraProjectCockpit: StoryObj = {
  render: () => (
    <div className="p-4 sm:p-6">
      <ControlRoomShowcaseView />
    </div>
  ),
};
