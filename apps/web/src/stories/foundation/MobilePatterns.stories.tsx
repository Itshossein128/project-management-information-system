import type { Meta, StoryObj } from "@storybook/react-vite";
import type { CSSProperties } from "react";
import { useState } from "react";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileEdit,
  FileSpreadsheet,
  FileText,
  Filter,
  SlidersHorizontal,
} from "lucide-react";
import type { ExecutionLocation } from "@/app/lib/api/execution-locations";
import {
  DEPT_VISUAL_META,
  SpecialtyUnitsQuickBar,
} from "@/components/department/specialty-units-quick-bar";
import { CreatableSelect, Field, Input } from "@/components/form";
import { ExecutionLocationSelect } from "@/components/form/ExecutionLocationSelect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const SAMPLE_LOCATIONS: ExecutionLocation[] = [
  {
    id: "loc-parcel-1",
    project: "proj-1",
    parent: null,
    code: "P-01",
    name: "قطعه شمالی کارگاه",
    location_type: "parcel",
    grid_axis: "",
    elevation: "",
    description: "",
    sort_order: 1,
    is_active: true,
    is_effectively_active: true,
    depth: 0,
    full_path: "قطعه شمالی کارگاه",
    full_code_path: "P-01",
    spatial_breakdown: { parcel: "P-01", block: null, floor: null, zone: null },
    children_count: 1,
    usage_count: 12,
    created_at: "2026-01-01T08:00:00Z",
    updated_at: "2026-01-01T08:00:00Z",
  },
  {
    id: "loc-block-a",
    project: "proj-1",
    parent: "loc-parcel-1",
    code: "BLK-A",
    name: "بلوک A (مسکونی)",
    location_type: "block",
    grid_axis: "A1-D4",
    elevation: "+0.00",
    description: "",
    sort_order: 1,
    is_active: true,
    is_effectively_active: true,
    depth: 1,
    full_path: "قطعه شمالی کارگاه / بلوک A (مسکونی)",
    full_code_path: "P-01/BLK-A",
    spatial_breakdown: { parcel: "P-01", block: "BLK-A", floor: null, zone: null },
    children_count: 1,
    usage_count: 8,
    created_at: "2026-01-01T08:00:00Z",
    updated_at: "2026-01-01T08:00:00Z",
  },
  {
    id: "loc-floor-3",
    project: "proj-1",
    parent: "loc-block-a",
    code: "FL-03",
    name: "طبقه سوم",
    location_type: "floor",
    grid_axis: "B2-C3",
    elevation: "+10.50",
    description: "",
    sort_order: 3,
    is_active: true,
    is_effectively_active: true,
    depth: 2,
    full_path: "قطعه شمالی کارگاه / بلوک A (مسکونی) / طبقه سوم",
    full_code_path: "P-01/BLK-A/FL-03",
    spatial_breakdown: { parcel: "P-01", block: "BLK-A", floor: "FL-03", zone: null },
    children_count: 0,
    usage_count: 4,
    created_at: "2026-01-01T08:00:00Z",
    updated_at: "2026-01-01T08:00:00Z",
  },
];

const SAMPLE_TABLE_ROWS = [
  {
    id: "1",
    date: "۱۴۰۵/۰۲/۰۴",
    unit: "ساختمان (ابنیه)",
    activity: "بتن‌ریزی سقف سوم بلوک A",
    qty: "145.5 m³",
    status: "success" as const,
    statusLabel: "تأیید شده",
  },
  {
    id: "2",
    date: "۱۴۰۵/۰۲/۰۴",
    unit: "برق",
    activity: "لوله‌گذاری برق واحد ۳۰۲",
    qty: "320 m",
    status: "warning" as const,
    statusLabel: "در انتظار بررسی",
  },
  {
    id: "3",
    date: "۱۴۰۵/۰۲/۰۳",
    unit: "مکانیک",
    activity: "تست فشار لوله رایزر اصلی",
    qty: "42 m",
    status: "info" as const,
    statusLabel: "ارسال‌شده",
  },
];

function MobileFrame({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-section-title">{title}</h3>
        <p className="text-caption mt-0.5">{subtitle}</p>
      </div>
      <div className="mx-auto w-full max-w-[375px] rounded-[1.5rem] border-2 border-border bg-background p-3 shadow-md">
        <div className="mb-2.5 flex items-center justify-between border-b border-border/60 pb-1.5 text-[11px] text-muted-foreground" dir="ltr">
          <span className="font-mono font-medium">375px Mobile Viewport</span>
          <span>RTL · Touch-Safe</span>
        </div>
        {children}
      </div>
    </div>
  );
}

const meta: Meta = {
  title: "Foundation/Mobile & Responsive Patterns",
  parameters: {
    layout: "padded",
  },
};

export default meta;
type Story = StoryObj;

/**
 * Velora's signature operational page header used across Daily Reports and all 6 Specialty Units:
 * - `h-1` semantic top gradient strip (`DEPT_VISUAL_META[slug].topBarClass`)
 * - Compact breadcrumb + non-truncated title + touch-safe action buttons (`min-h-10 sm:min-h-8`)
 * - Horizontally scrollable `SpecialtyUnitsQuickBar` (auto-scrolls active pill, `scrollbar-none`)
 * - 2×2 mobile KPI `StatCard` grid (`grid-cols-2 lg:grid-cols-4`)
 */
export const EditorialHeaderAndQuickBar: Story = {
  render: () => {
    const metaInfo = DEPT_VISUAL_META["daily-reports"];
    const HeaderIcon = metaInfo.Icon;
    const stats = [
      {
        label: "کل گزارش‌ها",
        value: 28,
        tone: "text-foreground",
        icon: FileText,
        iconBg: "border-border bg-muted/60 text-foreground",
      },
      {
        label: "تأیید شده",
        value: 19,
        tone: "text-success-600 dark:text-success-400",
        icon: CheckCircle2,
        iconBg: "border-success-500/20 bg-success-500/10 text-success-600 dark:text-success-400",
      },
      {
        label: "در انتظار",
        value: 5,
        tone: "text-warning-600 dark:text-warning-400",
        icon: Clock,
        iconBg: "border-warning-500/20 bg-warning-500/10 text-warning-600 dark:text-warning-400",
      },
      {
        label: "پیش‌نویس",
        value: 4,
        tone: "text-muted-foreground",
        icon: FileEdit,
        iconBg: "border-border bg-muted/50 text-muted-foreground",
      },
    ];

    return (
      <div className="space-y-4">
        <header className="relative overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
          <div className={`h-1 w-full bg-gradient-to-l ${metaInfo.topBarClass}`} />
          <div className="space-y-3 p-4 sm:space-y-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className={`flex size-10 shrink-0 items-center justify-center rounded-xl border sm:size-11 ${metaInfo.accentClass}`}
                >
                  <HeaderIcon className="size-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <ArrowRight className="size-3.5 rtl:rotate-0 ltr:rotate-180" aria-hidden="true" />
                      <span>پروژه</span>
                    </span>
                    <span aria-hidden="true">/</span>
                    <span className="truncate">گزارش‌گیری و کنترل کارگاه</span>
                  </div>
                  <h1 className="mt-0.5 text-lg font-bold text-foreground sm:text-xl">
                    گزارش‌های روزانه کارگاه
                  </h1>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="min-h-10 gap-1.5 rounded-xl border border-border/80 bg-background text-xs font-medium hover:bg-muted sm:min-h-9"
                >
                  <FileSpreadsheet className="size-4 text-success-600 dark:text-success-400" aria-hidden="true" />
                  خروجی بازه‌ای اکسل
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-10 rounded-xl text-xs sm:min-h-9"
                >
                  راهنمای صفحه
                </Button>
              </div>
            </div>

            <SpecialtyUnitsQuickBar projectId="demo-project" activeSlug="daily-reports" />
          </div>
        </header>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
          {stats.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="flex items-center justify-between gap-2 rounded-2xl border border-border/80 bg-card p-3 shadow-xs sm:p-4"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs text-muted-foreground">{item.label}</p>
                  <p className={`mt-1 text-xl font-bold tabular-nums sm:text-2xl ${item.tone}`}>
                    {item.value}
                  </p>
                </div>
                <div
                  className={`flex size-9 shrink-0 items-center justify-center rounded-xl border sm:size-10 ${item.iconBg}`}
                >
                  <Icon className="size-4 sm:size-5" aria-hidden="true" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  },
};

/**
 * Filter bars with 3+ controls collapse behind a single touch-friendly button on mobile
 * with an active-filter badge, staying open automatically on `sm:` and larger screens.
 */
export const CollapsibleMobileFilters: Story = {
  render: () => {
    const [open, setOpen] = useState(false);
    const [status, setStatus] = useState("approved");
    const [unit, setUnit] = useState("buildings");
    const activeCount = [status, unit].filter(Boolean).length;

    return (
      <MobileFrame
        title="Collapsible Mobile Filter Bar"
        subtitle="در نمای موبایل (زیر 640px) فیلترها با شمارنده فعال جمع می‌شوند تا جدول و داده‌های اصلی سریع دیده شوند."
      >
        <div className="space-y-3 rounded-2xl border border-border bg-card p-3.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Filter className="size-4 text-muted-foreground" aria-hidden="true" />
              <span>فیلتر گزارش‌ها</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              <SlidersHorizontal className="size-3.5" aria-hidden="true" />
              <span>فیلترها</span>
              {activeCount > 0 ? (
                <span className="inline-flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground tabular-nums">
                  {activeCount}
                </span>
              ) : null}
              <ChevronDown
                className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
          </div>

          {open ? (
            <div className="grid grid-cols-1 gap-2.5 border-t border-border/60 pt-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">وضعیت گزارش</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="min-h-11 w-full rounded-lg border border-input bg-background px-3 text-base text-foreground sm:min-h-9 sm:text-sm"
                >
                  <option value="">همه وضعیت‌ها</option>
                  <option value="approved">تأیید شده</option>
                  <option value="submitted">ارسال‌شده</option>
                  <option value="draft">پیش‌نویس</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">واحد تخصصی</label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="min-h-11 w-full rounded-lg border border-input bg-background px-3 text-base text-foreground sm:min-h-9 sm:text-sm"
                >
                  <option value="">همه واحدها</option>
                  <option value="buildings">ساختمان (ابنیه)</option>
                  <option value="electrical">برق</option>
                  <option value="mechanical">مکانیک</option>
                </select>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {activeCount} فیلتر فعال است — برای مشاهده یا تغییر لمس کنید.
            </p>
          )}
        </div>
      </MobileFrame>
    );
  },
};

/**
 * Container-query responsive table (`.mobile-card-table-shell` + `.mobile-card-table-region`):
 * automatically stacks into labeled cards below `680px` container width while preserving Persian
 * letter joining even on `font-mono` numeric cells (`td::before { font-family: var(--font-sans) }`).
 */
export const ResponsiveCardTable: Story = {
  render: () => {
    const labelVars = {
      "--col-label-1": '"تاریخ"',
      "--col-label-2": '"واحد تخصصی"',
      "--col-label-3": '"شرح فعالیت"',
      "--col-label-4": '"مقدار"',
      "--col-label-5": '"وضعیت"',
    } as CSSProperties;

    const renderTable = () => (
      <div className="mobile-card-table-shell rounded-2xl border border-border bg-card shadow-xs">
        <div className="mobile-card-table-region overflow-x-auto" style={labelVars}>
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 text-start font-medium">تاریخ</th>
                <th className="px-3 py-2.5 text-start font-medium">واحد تخصصی</th>
                <th className="px-3 py-2.5 text-start font-medium">شرح فعالیت</th>
                <th className="px-3 py-2.5 text-start font-medium">مقدار</th>
                <th className="px-3 py-2.5 text-start font-medium">وضعیت</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {SAMPLE_TABLE_ROWS.map((row) => (
                <tr key={row.id} className="hover:bg-muted/20">
                  <td className="px-3 py-2.5 font-medium tabular-nums">{row.date}</td>
                  <td className="px-3 py-2.5">{row.unit}</td>
                  <td className="px-3 py-2.5">{row.activity}</td>
                  <td className="px-3 py-2.5 font-mono tabular-nums">{row.qty}</td>
                  <td className="px-3 py-2.5">
                    <Badge variant={row.status} label={row.statusLabel} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );

    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <h3 className="text-section-title">Desktop / Wide Container (&ge; 680px)</h3>
          <p className="text-caption">
            همان HTML جدول در عرض بزرگ به صورت جدول استاندارد نمایش داده می‌شود.
          </p>
          {renderTable()}
        </div>

        <MobileFrame
          title="Mobile Container (< 680px — Auto-Stacked Cards)"
          subtitle="بدون تغییر در ساختار DOM، کانتینر زیر 680px هر سطر را به کارت خوانا با برچسب‌های فارسی پیوسته تبدیل می‌کند."
        >
          {renderTable()}
        </MobileFrame>
      </div>
    );
  },
};

/**
 * Demonstrates mobile-safe form layout inside `overflow-x-clip`:
 * - `Field` grid-cols-[minmax(0,1fr)] prevents width pushout
 * - `ExecutionLocationSelect` & `CreatableSelect` open popovers without clipping
 * - Empty inputs omit `dir="auto"` so Persian placeholders align cleanly on the right
 * - `text-base sm:text-sm` prevents iOS Safari zoom on focus
 */
export const MobileFormAndDropdownSafety: Story = {
  render: () => {
    const [locationId, setLocationId] = useState("loc-floor-3");
    const [detail, setDetail] = useState("");
    const [material, setMaterial] = useState("concrete-c30");

    return (
      <MobileFrame
        title="Overflow-Safe Mobile Form (`overflow-x-clip`)"
        subtitle="پاپ‌آور موقعیت اجرا و فیلد انتخابی بدون برش باز می‌شوند و placeholder فارسی در فیلد خالی دچار بریدگی راست نمی‌شود."
      >
        <div className="space-y-3.5 overflow-x-clip rounded-2xl border border-border bg-card p-3.5 shadow-sm">
          <Field name="mobileLocation" label="موقعیت اجرای فعالیت" required>
            {() => (
              <ExecutionLocationSelect
                id="story-mobile-location"
                projectId="demo-project"
                locations={SAMPLE_LOCATIONS}
                value={locationId}
                onChange={(id) => setLocationId(id)}
                canManageLocations
              />
            )}
          </Field>

          <Field
            name="locationDetail"
            label="توضیح تکمیلی موقعیت"
            helpText="در حالت خالی dir='auto' اعمال نمی‌شود تا placeholder فارسی راست‌چین بماند."
          >
            {({ helpId }) => (
              <Input
                id="input-locationDetail"
                aria-describedby={helpId}
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                dir={detail ? "auto" : undefined}
                placeholder="مثال: ضلع غربی کنار محور C-3"
                className="min-h-11 text-base sm:min-h-9 sm:text-sm"
              />
            )}
          </Field>

          <CreatableSelect
            name="mobileMaterial"
            label="نوع مصالح"
            value={material}
            onChange={setMaterial}
            options={[
              { value: "concrete-c30", label: "بتن آماده C30" },
              { value: "rebar-16", label: "میلگرد آجدار ۱۶" },
              { value: "cement", label: "سیمان تیپ ۲" },
            ]}
          />

          <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-border bg-muted/30 p-3">
            <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              <Camera className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">ثبت تصویر کارگاهی با پیش‌نمایش بندانگشتی</span>
            </div>
            <Button type="button" size="sm" variant="outline" className="min-h-10 shrink-0 sm:min-h-8">
              انتخاب عکس
            </Button>
          </div>
        </div>
      </MobileFrame>
    );
  },
};
