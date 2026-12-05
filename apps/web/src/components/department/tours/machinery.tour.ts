import type { DepartmentTourBuilder } from "./types";

export const buildMachineryTour: DepartmentTourBuilder = ({ isFa }) => [
  {
    element: '[data-tour="department-header"]',
    popover: {
      title: isFa ? "واحد ماشین‌آلات و تجهیزات" : "Machinery & Equipment Unit",
      description: isFa
        ? "مدیریت جامع ناوگان ماشین‌آلات سنگین و تجهیزات کارگاهی پروژه؛ از ثبت ساعات کارکرد و توقفات روزانه تا پایش سرویس‌های دوره‌ای و خروجی‌های رسمی گزارش."
        : "Central hub for managing the project's heavy machinery fleet and site equipment, from daily operating and stoppage hours to preventive maintenance logs and official exports.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: '[data-tour="department-unit-report"]',
    popover: {
      title: isFa
        ? "پنل گزارش روزانه واحد ماشین‌آلات"
        : "Machinery Unit Daily Report Panel",
      description: isFa
        ? "انتخاب تاریخ گزارش، بررسی وضعیت فعلی (پیش‌نویس، ارسال‌شده یا تأییدشده)، ثبت یادداشت‌های فنی روزانه و ارسال گزارش برای تأیید و تجمیع در گزارش جامع پروژه."
        : "Select the report date, track workflow status (draft, submitted, or approved), record daily technical notes, and submit the report for approval and master report aggregation.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tablist-unitReportSections",
    popover: {
      title: isFa ? "بخش‌های تخصصی گزارش روزانه" : "Daily Report Sections",
      description: isFa
        ? "جابه‌جایی سریع میان جدول کارکرد ماشین‌آلات و بخش فعالیت‌های عمومی شامل سوخت‌گیری، سرویس‌های دوره‌ای و بازدیدهای ایمنی در تاریخ انتخاب‌شده."
        : "Switch quickly between the machinery utilization table and general activities covering refueling, scheduled maintenance, and safety checks for the selected date.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-machinery",
    popover: {
      title: isFa
        ? "کارکرد، توقفات و تعمیرات ماشین‌آلات"
        : "Equipment Utilization, Stoppages & Repairs",
      description: isFa
        ? "ثبت دقیق وضعیت هر دستگاه (فعال، آماده‌به‌کار، غیرفعال یا در دست تعمیر)، ساعات کارکرد، ساعات توقف و تعمیر به همراه کد استاندارد علت توقف (خرابی تجهیزات، کمبود سوخت، شرایط جوی، عدم تخصیص اپراتور یا بازداشت کارگاه)."
        : "Record each machine's daily status (active, ready, inactive, or under repair), operating hours, stoppage hours, and repair hours with standardized stoppage reason codes (breakdown, lack of fuel, weather, no operator, or site obstruction).",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-general",
    popover: {
      title: isFa
        ? "فعالیت‌های عمومی، سوخت‌گیری و سرویس دوره‌ای"
        : "General Activities, Refueling & Maintenance",
      description: isFa
        ? "ثبت اقداماتی مانند سوخت‌گیری گازوئیل ناوگان، سرویس‌های دوره‌ای و گریس‌کاری، تعویض فیلترها و چک‌لیست‌های ایمنی تاور کرین و دیزل ژنراتور."
        : "Log fleet diesel refueling volumes, scheduled preventive maintenance, lubrication, filter replacements, and safety inspections for tower cranes and diesel generators.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#button-exportUnitReportExcel",
    popover: {
      title: isFa
        ? "خروجی اکسل و PDF گزارش روزانه"
        : "Daily Report Excel & PDF Exports",
      description: isFa
        ? "دریافت فایل اکسل رسمی گزارش روزانه واحد ماشین‌آلات (و همچنین خروجی PDF از دکمه مجاور) برای بایگانی، تحلیل بهره‌وری ناوگان و ارائه به کارفرما یا مشاور."
        : "Download the structured Excel workbook for the machinery daily report (alongside the PDF export button next to it) for archiving, fleet utilization analysis, and client or consultant submission.",
      side: "bottom",
      align: "end",
    },
  },
  {
    element: '[data-tour="department-activity-log"]',
    popover: {
      title: isFa
        ? "سوابق فعالیت‌های واحد ماشین‌آلات"
        : "Machinery Activity Log & Exports",
      description: isFa
        ? "مرور تاریخچه کامل فعالیت‌های ثبت‌شده واحد، فیلتر بر اساس بازه زمانی یا پیمانکار و دریافت خروجی اکسل تجمیعی برای گزارش‌گیری هفتگی و ماهانه."
        : "Browse historical machinery activity records, filter by date range or contractor, and export consolidated Excel sheets for weekly and monthly reporting.",
      side: "top",
      align: "start",
    },
  },
];
