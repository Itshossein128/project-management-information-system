import type { TourStepConfig } from "@/components/tour/useProductTour";

export function buildDailyReportViewTour({ isFa }: { isFa: boolean }): TourStepConfig[] {
  return [
    {
      element: '[data-tour="dr-view-header"]',
      popover: {
        title: isFa ? "نمای کامل گزارش روزانه تجمیع‌شده" : "Consolidated Daily Report View",
        description: isFa
          ? "در این صفحه تمام داده‌های تأییدشده واحدهای تخصصی کارگاه برای این تاریخ (فعالیت‌ها، نیروی انسانی، ماشین‌آلات، مصالح، بتن، حوادث و بازدیدها) در یک گزارش رسمی گردآوری شده است."
          : "This view brings together all approved specialty-unit submissions for this date (activities, manpower, machinery, materials, concrete, incidents, and visits) into one official report.",
        side: "bottom",
        align: "start",
      },
    },
    {
      element: '[data-testid="specialty-units-quick-bar"]',
      popover: {
        title: isFa ? "بررسی گزارش هر واحد برای همین تاریخ" : "Inspect Unit Reports for This Exact Date",
        description: isFa
          ? "برای دیدن جزئیات یا اصلاح گزارش هر دپارتمان در همین تاریخ، کافی است روی نام واحد در این نوار کلیک کنید تا مستقیم با تاریخ همین روز باز شود."
          : "Click any specialty unit in this bar to open that department's report pre-set to this exact date.",
        side: "bottom",
        align: "start",
      },
    },
    {
      element: '[data-tour="dr-view-exports"]',
      popover: {
        title: isFa ? "خروجی رسمی اکسل (فایل ۴) و PDF روزانه" : "Official Daily Excel (FILE 4) & PDF Exports",
        description: isFa
          ? "از اینجا می‌توانید فایل اکسل استاندارد کارگاهی (FILE 4) یا نسخه رسمی PDF قابل چاپ و امضای گزارش همین روز را دریافت کنید."
          : "Download the standardized site Excel workbook (FILE 4) or the official print-ready PDF for this daily report.",
        side: "bottom",
        align: "end",
      },
    },
    {
      element: '[data-tour="dr-view-reference"]',
      popover: {
        title: isFa ? "مشخصات مرجع و شماره‌گذاری رسمی گزارش" : "Official Reference & Report Numbering",
        description: isFa
          ? "نام پروژه، شماره رسمی یکتای گزارش، شماره قرارداد و روز تقویمی پروژه جهت بایگانی و مکاتبات رسمی در این نوار ثبت می‌شود."
          : "Displays project identity, unique official report number, contract reference, and project day count for formal archiving.",
        side: "bottom",
        align: "center",
      },
    },
    {
      element: '[data-testid="approval-status-bar"]',
      popover: {
        title: isFa ? "گردش کار تأیید، قفل گزارش و نسخه‌ها" : "Approval Workflow, Locking & Versions",
        description: isFa
          ? "چرخه کامل تأیید (پیش‌نویس ← ارسال‌شده ← در حال بررسی ← تأییدشده/قفل‌شده)، تاریخچه افراد و زمان‌ها، دکمه درخواست اصلاح پس از قفل و مشاهده تاریخچه نسخه‌ها در این بخش قرار دارد."
          : "Track the full approval lifecycle (Draft → Submitted → Under Review → Approved/Locked), audit timestamps, post-lock correction requests, and version history here.",
        side: "bottom",
        align: "center",
      },
    },
    {
      element: '[data-tour="dr-view-summary"]',
      popover: {
        title: isFa ? "بخش‌های تجمیع‌شده و ردیابی مبدأ (Provenance)" : "Aggregated Sections & Source Provenance",
        description: isFa
          ? "تمام جداول اجرایی، نفرات، ماشین‌آلات، مصالح، بتن و HSE به تفکیک اینجا نمایش داده می‌شوند. روی دکمه «منابع» در هر ردیف کلیک کنید تا دقیقاً ببینید داده از کدام واحد و نسخه آمده است."
          : "Review consolidated tables for activities, labor, machinery, materials, concrete, and HSE. Click the Sources badge on derived rows to trace back to the exact unit report and version.",
        side: "top",
        align: "start",
      },
    },
    {
      element: '[data-testid="summary-metadata-editor"]',
      popover: {
        title: isFa ? "نظر مدیریت و بازنویسی شرایط جوی / کارگاه" : "Management Opinion & Weather/Site Overrides",
        description: isFa
          ? "پیش از تأیید نهایی گزارش، مدیر پروژه می‌تواند جمع‌بندی مدیریتی، دماهای ثبت‌شده یا وضعیت کارگاه را در این بخش تکمیل و ذخیره کند."
          : "Before final approval, the project manager can enter management remarks, temperature records, or override weather and site status here.",
        side: "top",
        align: "start",
      },
    },
  ];
}
