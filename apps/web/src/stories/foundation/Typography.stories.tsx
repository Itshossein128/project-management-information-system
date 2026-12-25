import type { Meta, StoryObj } from "@storybook/react-vite";

const TYPE_SCALE = [
  {
    name: "KPI Numeral (.text-kpi)",
    className: "text-kpi",
    token: "--text-kpi (1.875rem / 700 / tabular-nums)",
    fa: "۶۸.۷۵٪",
    en: "1,420,500,000",
  },
  {
    name: "Page Title (lg ≥ 640px)",
    className: "text-page-title",
    token: "--text-page-title / --text-page-title-lg (1.25rem → 1.5rem)",
    fa: "مدیریت پروژه‌های عمرانی ولورا",
    en: "Velora Project Control Dashboard",
  },
  {
    name: "Section Title",
    className: "text-section-title",
    token: "--text-section-title (1.125rem / 600)",
    fa: "گزارش پیشرفت فیزیکی و مالی",
    en: "Physical & Financial Progress Report",
  },
  {
    name: "Body",
    className: "text-sm leading-normal text-foreground",
    token: "--text-body (0.875rem / 400)",
    fa: "تمامی ارقام و شاخص‌های عملکرد پروژه بر اساس آخرین صورت‌وضعیت تأییدشده محاسبه می‌شوند.",
    en: "All project KPIs and earned value metrics are computed from the latest approved report.",
  },
  {
    name: "Table Cell (.text-table)",
    className: "text-table text-foreground",
    token: "--text-table (0.8125rem / tabular-nums)",
    fa: "ردیف ۱۰۴ — بتن‌ریزی فونداسیون — ۴۲۰ متر مکعب",
    en: "ROW-104 — Foundation Concrete — 420.00 m³",
  },
  {
    name: "Caption / Helper",
    className: "text-caption",
    token: "--text-caption (0.75rem / muted-foreground)",
    fa: "آخرین همگام‌سازی: امروز ساعت ۱۴:۳۰",
    en: "Last synced: Today at 14:30",
  },
  {
    name: "Brand Gradient Title",
    className: "text-2xl font-bold text-gradient-brand",
    token: ".text-gradient-brand",
    fa: "سیستم اتوماسیون یکپارچه کنترل پروژه",
    en: "Integrated Project Control Automation",
  },
];

const WEIGHTS = [
  { weight: 400, label: "Regular (400)" },
  { weight: 500, label: "Medium (500)" },
  { weight: 600, label: "Semibold (600)" },
  { weight: 700, label: "Bold (700)" },
];

function TypographyView() {
  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-page-title">Typography System</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Persian uses <code>Vazirmatn</code> (<code>--font-persian</code>) and Latin uses{" "}
          <code>Inter</code> (<code>--font-latin</code>). Tokens defined in{" "}
          <code>apps/web/src/design/tokens/typography.css</code> and{" "}
          <code>apps/web/src/app/app.css</code>.
        </p>
      </div>

      <section className="space-y-4">
        <h3 className="text-section-title">Type Scale &amp; Utility Classes</h3>
        <div className="divide-y divide-border rounded-xl border border-border bg-card shadow-[var(--shadow-card)]">
          {TYPE_SCALE.map((item) => (
            <div key={item.name} className="space-y-2 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2" dir="ltr">
                <span className="text-xs font-semibold text-foreground">{item.name}</span>
                <code className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                  {item.token}
                </code>
              </div>
              <p className={item.className} dir="rtl" lang="fa">
                {item.fa}
              </p>
              <p className={item.className} dir="ltr" lang="en" style={{ fontFamily: "var(--font-latin)" }}>
                {item.en}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-border bg-card p-5" dir="rtl" lang="fa">
          <h3 className="text-section-title">وزن‌های فونت فارسی (Vazirmatn)</h3>
          <div className="space-y-2">
            {WEIGHTS.map((w) => (
              <div key={w.weight} className="flex items-baseline justify-between gap-4 border-b border-border/50 pb-2 last:border-0">
                <span style={{ fontWeight: w.weight }} className="text-base">
                  کنترل پروژه عمرانی — ۰۱۲۳۴۵۶۷۸۹
                </span>
                <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                  {w.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div
          className="space-y-3 rounded-xl border border-border bg-card p-5"
          dir="ltr"
          lang="en"
          style={{ fontFamily: "var(--font-latin)" }}
        >
          <h3 className="text-section-title">Latin Font Weights (Inter)</h3>
          <div className="space-y-2">
            {WEIGHTS.map((w) => (
              <div key={w.weight} className="flex items-baseline justify-between gap-4 border-b border-border/50 pb-2 last:border-0">
                <span style={{ fontWeight: w.weight }} className="text-base">
                  Civil Project Control — 0123456789
                </span>
                <span className="font-mono text-xs text-muted-foreground">
                  {w.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-border bg-card p-5" dir="ltr">
        <h3 className="text-section-title">Tabular Numerals (KPIs &amp; Financial Tables)</h3>
        <p className="text-caption mt-1">
          Always apply <code>tabular-nums</code> on numeric columns, percentages, and currency amounts.
        </p>
        <div className="mt-4 grid gap-3 font-mono text-lg sm:grid-cols-3">
          <div className="rounded-lg border border-border/70 bg-muted/30 p-3 tabular-nums">
            <div className="text-xs text-muted-foreground">SPI Index</div>
            <div className="font-semibold">1.042</div>
          </div>
          <div className="rounded-lg border border-border/70 bg-muted/30 p-3 tabular-nums">
            <div className="text-xs text-muted-foreground">Physical Progress</div>
            <div className="font-semibold">68.75%</div>
          </div>
          <div className="rounded-lg border border-border/70 bg-muted/30 p-3 tabular-nums">
            <div className="text-xs text-muted-foreground">Contract Amount</div>
            <div className="font-semibold">14,850,000,000</div>
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-border bg-card p-5" dir="rtl" lang="fa">
        <div>
          <h3 className="text-section-title">قوانین تایپوگرافی فارسی و RTL در موبایل</h3>
          <p className="text-caption mt-1">
            رعایت این قواعد مانع شکستن حروف فارسی، بریدگی placeholder و بزرگ‌نمایی ناخواسته در مرورگر موبایل می‌شود.
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-success-500/30 bg-success-500/5 p-3.5">
            <span className="inline-flex rounded-full bg-success-500/15 px-2 py-0.5 text-xs font-semibold text-success-700 dark:text-success-300">
              الگوی صحیح
            </span>
            <p className="text-sm font-medium text-foreground">
              برچسب فارسی در سرستون و کارت جدول:
              <span className="ms-2 font-semibold text-primary">مقدار واقعی فعالیت</span>
            </p>
            <p className="text-xs text-muted-foreground">
              از <code dir="ltr">ltr:uppercase ltr:tracking-wide</code> استفاده کنید و برای{" "}
              <code dir="ltr">td::before</code> در سلول‌های <code dir="ltr">font-mono</code> فونت را به{" "}
              <code dir="ltr">var(--font-sans)</code> برگردانید.
            </p>
          </div>

          <div className="space-y-2 rounded-xl border border-danger-500/30 bg-danger-500/5 p-3.5">
            <span className="inline-flex rounded-full bg-danger-500/15 px-2 py-0.5 text-xs font-semibold text-danger-700 dark:text-danger-300">
              الگوی نادرست (ممنوع)
            </span>
            <p className="text-sm font-medium text-foreground">
              برچسب فارسی با <code dir="ltr">tracking-wider</code> یا <code dir="ltr">font-mono</code>:
              <span className="ms-2 font-mono tracking-wider text-danger-700 dark:text-danger-300">
                مقدار واقعی
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              فاصله‌گذاری بین حروف در خط فارسی باعث گسستگی حروف می‌شود. همچنین در فیلدهای خالی از{" "}
              <code dir="ltr">{'dir={value ? "auto" : undefined}'}</code> استفاده کنید.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

const meta: Meta = {
  title: "Foundation/Typography",
  parameters: {
    layout: "padded",
  },
};

export default meta;

export const Specimens: StoryObj = {
  render: () => <TypographyView />,
};
