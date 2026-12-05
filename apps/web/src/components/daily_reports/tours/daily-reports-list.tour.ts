import type { TourStepConfig } from "@/components/tour/useProductTour";

export function buildDailyReportsListTour({ isFa }: { isFa: boolean }): TourStepConfig[] {
  return [
    {
      element: '[data-tour="dr-list-header"]',
      popover: {
        title: isFa ? "مرکز گزارش‌های روزانه کارگاه" : "Daily Reports Hub",
        description: isFa
          ? "این صفحه نمای یکپارچه تمام گزارش‌های روزانه تجمیع‌شده پروژه است. گزارش‌های تأییدشده هر ۶ واحد تخصصی به‌صورت خودکار در گزارش روزانه همان تاریخ تجمیع می‌شوند."
          : "This page is the unified hub for all consolidated project daily reports. Approved reports from all 6 specialty units automatically aggregate into the daily report for each date.",
        side: "bottom",
        align: "start",
      },
    },
    {
      element: '[data-testid="specialty-units-quick-bar"]',
      popover: {
        title: isFa ? "جابجایی سریع به ۶ واحد تخصصی" : "Quick Switch to Specialty Units",
        description: isFa
          ? "از این نوار می‌توانید با یک کلیک مستقیم وارد هر یک از واحدهای تخصصی (ابنیه، مکانیک، حراست، ماشین‌آلات، انبار و برق) شوید تا گزارش روزانه واحد را ثبت یا بررسی کنید."
          : "Use this bar to jump directly to any of the 6 specialty units (Buildings, Mechanical, Security/HSE, Machinery, Warehouse, Electrical) to enter or review unit reports.",
        side: "bottom",
        align: "start",
      },
    },
    {
      element: '[data-tour="dr-list-stats"]',
      popover: {
        title: isFa ? "خلاصه وضعیت گزارش‌های پروژه" : "Report Status Summary",
        description: isFa
          ? "تعداد کل گزارش‌ها، گزارش‌های تأیید و قفل‌شده، گزارش‌های در انتظار بررسی و پیش‌نویس‌های باز را در یک نگاه پایش کنید."
          : "Monitor total reports, approved & locked reports, pending reviews, and open drafts at a glance.",
        side: "bottom",
        align: "center",
      },
    },
    {
      element: '[data-tour="dr-list-open-date"]',
      popover: {
        title: isFa ? "باز کردن سریع یا ایجاد گزارش یک تاریخ" : "Open or Create Report by Date",
        description: isFa
          ? "هر تاریخ جلالی را انتخاب کنید و دکمه «نمایش» را بزنید تا مستقیم وارد گزارش روزانه همان تاریخ شوید (در صورت نبود گزارش، پیش‌نویس آن ساخته می‌شود)."
          : "Pick any date and click Open to jump straight to that day's consolidated daily report (creating a draft automatically if none exists yet).",
        side: "bottom",
        align: "end",
      },
    },
    {
      element: '[data-tour="dr-list-filters"]',
      popover: {
        title: isFa ? "فیلتر پیشرفته گزارش‌ها" : "Advanced Report Filters",
        description: isFa
          ? "گزارش‌ها را بر اساس بازه تاریخی (از تاریخ / تا تاریخ)، وضعیت تأیید، دیسیپلین، پیمانکار و بلوک فیلتر کنید."
          : "Filter reports by date range, approval status, discipline, contractor, and block.",
        side: "top",
        align: "start",
      },
    },
    {
      element: '[data-tour="dr-list-export-range"]',
      popover: {
        title: isFa ? "دریافت اکسل تجمیعی بازه‌ای (هفتگی / ماهانه)" : "Export Approved Range Workbook (Excel)",
        description: isFa
          ? "با این دکمه، تمام گزارش‌های تأییدشده در بازه فیلترشده را در یک فایل اکسل رسمی تجمیعی برای ارسال به کارفرما یا مدیر پروژه دانلود کنید."
          : "Download all approved daily reports within the active date filter as one official consolidated Excel workbook for management or client submission.",
        side: "bottom",
        align: "end",
      },
    },
    {
      element: '[data-tour="dr-list-table"]',
      popover: {
        title: isFa ? "جدول گزارش‌های روزانه و دسترسی سریع" : "Daily Reports Table & Actions",
        description: isFa
          ? "در هر ردیف تاریخ، وضعیت کارگاه، شرایط جوی، تعداد فعالیت‌ها، کل نفرات و وضعیت تأیید نمایش داده می‌شود. از ستون عملیات می‌توانید گزارش را مشاهده، ویرایش یا فایل PDF آن را دریافت کنید."
          : "Each row shows date, site status, weather, activity count, total manpower, and approval status. Use the actions column to view, edit, or download the report PDF.",
        side: "top",
        align: "center",
      },
    },
  ];
}
