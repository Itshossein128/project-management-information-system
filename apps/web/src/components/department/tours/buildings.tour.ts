import type { DepartmentTourBuilder } from "./types";

export const buildBuildingsTour: DepartmentTourBuilder = ({ isFa }) => [
  {
    element: '[data-tour="department-header"]',
    popover: {
      title: isFa ? "واحد ابنیه و ساختمانی" : "Buildings & Civil Department",
      description: isFa
        ? "در این صفحه گزارش‌های روزانه عملیات ابنیه، سازه و نازک‌کاری (سفت‌کاری، بتن‌ریزی، دیوارچینی و نما) ثبت، بررسی و به کنترل پروژه ارسال می‌شود."
        : "This workspace is the central hub for recording, reviewing, and submitting daily civil, structural, and finishing site reports.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: '[data-tour="department-unit-report"]',
    popover: {
      title: isFa ? "پنل گزارش روزانه واحد ابنیه" : "Unit Daily Report Panel",
      description: isFa
        ? "تاریخ گزارش را انتخاب کنید، در صورت نیاز زیررشته (سازه یا نازک‌کاری) را مشخص نمایید، پیش‌نویس ایجاد کنید و پس از تکمیل یادداشت‌های عمومی و بخش‌های تخصصی، گزارش را برای تأیید ارسال کنید."
        : "Pick the report date, optionally select a sub-discipline (Civil or Finishing), open a draft, record general site notes, and submit the completed report for review.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-activities",
    popover: {
      title: isFa ? "فعالیت‌های اجرایی (متصل به WBS)" : "Executed Activities (WBS-Linked)",
      description: isFa
        ? "عملیات اجراشده مانند آرماتوربندی، قالب‌بندی و دیوارچینی را با اتصال به فعالیت‌های برنامه زمان‌بندی (دارای روش اندازه‌گیری تأییدشده)، پیمانکار، اکیپ، مقدار اجرا و موقعیت (بلوک/طبقه/زون) ثبت کنید."
        : "Log executed civil works linked to schedule activities (with approved measurement methods), contractor, crew headcount, executed quantities, and block/floor/zone location.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-labor",
    popover: {
      title: isFa ? "نیروی انسانی کارگاه" : "Site Workforce & Labor",
      description: isFa
        ? "آمار نیروی انسانی مستقیم (اجرایی مانند آرماتوربند، قالب‌بند، بنا) و غیرمستقیم (ستادی و سرپرستی) را به تفکیک تعداد حاضر، مرخصی و ساعات اضافه‌کاری ثبت کنید تا نفر-ساعت روزانه محاسبه شود."
        : "Record direct (trade crews) and indirect (supervisory) personnel headcount, leave count, and overtime hours for accurate daily man-hour aggregation.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-concrete",
    popover: {
      title: isFa ? "عملیات بتن‌ریزی و نمونه‌گیری" : "Concrete Pours & Lab Sampling",
      description: isFa
        ? "جزئیات هر مرحله بتن‌ریزی شامل حجم (مترمکعب)، عضو سازه‌ای، کارخانه بچینگ، شماره حواله و وضعیت نمونه‌گیری آزمایشگاهی (کد نمونه و تعداد برگه آزمایش) را در این بخش ثبت کنید."
        : "Track structural concrete pours including volume (m³), structural element, batching plant, delivery note number, and laboratory sampling status, sample code, and test sheets.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-issues",
    popover: {
      title: isFa ? "مشکلات و موانع اجرایی" : "Site Issues & Barriers",
      description: isFa
        ? "مسائل کارگاهی (مانند تأخیر میکسر یا کمبود تجهیزات) و موانع بحرانی را همراه با مسئول پیگیری و تاریخ سررسید ثبت کنید تا در گزارش‌های مدیریتی پیگیری شوند. فعالیت‌های عمومی کارگاه نیز در تب مجاور قابل ثبت است."
        : "Log operational issues and critical barriers (with assigned owner and due date) for management escalation. Routine site operations can also be recorded in the adjacent General Activities tab.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-visits",
    popover: {
      title: isFa ? "بازدیدهای مشاور و کارفرما" : "Consultant & Employer Visits",
      description: isFa
        ? "گزارش بازدیدهای مهندس ناظر مقیم، مشاور سازه و نماینده کارفرما، مجوزهای بتن‌ریزی و دستورات کارگاهی صادرشده در طول روز را مستند نمایید."
        : "Document resident engineer, structural consultant, and employer site visits, pour approvals, and field directives issued during the day.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#button-exportUnitReportExcel",
    popover: {
      title: isFa ? "خروجی اکسل (فرم ۵ شیراز) و PDF واحد" : "Excel (Form 5) & Unit PDF Exports",
      description: isFa
        ? "پس از ثبت اطلاعات، می‌توانید خروجی استاندارد اکسل ابنیه (FILE 5) یا فایل PDF رسمی گزارش روزانه واحد را برای آرشیو و ارائه به کارفرما دریافت کنید."
        : "Download the standardized Buildings Excel workbook (FILE 5) or the official unit daily report PDF right next to it for archiving and client submission.",
      side: "bottom",
      align: "end",
    },
  },
  {
    element: '[data-tour="department-activity-log"]',
    popover: {
      title: isFa ? "سوابق فعالیت دپارتمان و گزارش‌های دوره‌ای" : "Department Activity Log & Periodic Reports",
      description: isFa
        ? "در این جدول سوابق فعالیت‌های واحد ابنیه را بر اساس بازه تاریخ، موقعیت و پیمانکار فیلتر کنید و خروجی اکسل روزانه یا هفتگی دپارتمان را دریافت نمایید."
        : "Browse and filter historical Buildings department activity records by date range, location, or contractor, and export daily or weekly Excel summaries.",
      side: "top",
      align: "start",
    },
  },
];
