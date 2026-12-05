import type { DepartmentTourBuilder } from "./types";

export const buildSecurityTour: DepartmentTourBuilder = ({ isFa }) => [
  {
    element: '[data-tour="department-header"]',
    popover: {
      title: isFa ? "واحد حراست و ایمنی کارگاه (HSE)" : "Security & HSE Department",
      description: isFa
        ? "به صفحه اختصاصی واحد حراست و ایمنی (HSE) خوش آمدید. از این بخش می‌توانید کنترل تردد، گشت‌های ایمنی، رخدادهای HSE، بازدیدهای رسمی و سوابق فعالیت روزانه کارگاه را به‌صورت متمرکز مدیریت و گزارش‌گیری کنید."
        : "Welcome to the Security & HSE workspace. Manage daily gate control, safety patrols, HSE incidents, official site inspections, and security activity logs from one place.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: '[data-tour="department-unit-report"]',
    popover: {
      title: isFa ? "پنل گزارش روزانه واحد حراست و HSE" : "Unit Daily Report Panel",
      description: isFa
        ? "در این پنل تاریخ شمسی مورد نظر را انتخاب کنید، پیش‌نویس گزارش روزانه حراست را ایجاد نمایید، یادداشت جمع‌بندی شیفت‌ها را ثبت کنید و پس از تکمیل بخش‌ها، گزارش را جهت بررسی و تأیید مدیر پروژه ارسال نمایید."
        : "Select a report date, open a daily draft, record the overall shift & safety summary notes, and submit the report through the approval workflow or inspect its version history.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tablist-unitReportSections",
    popover: {
      title: isFa ? "بخش‌های تخصصی گزارش حراست و ایمنی" : "Specialized Security & HSE Sections",
      description: isFa
        ? "گزارش روزانه این واحد در چهار تب ساختاریافته سازمان‌دهی شده است: فعالیت‌های عمومی حراست، مشکلات و موانع ایمنی، بازدیدهای رسمی و حوادث/شبه‌حوادث HSE. داده‌های ثبت‌شده به‌طور خودکار در گزارش جامع روزانه پروژه تجمیع می‌شوند."
        : "Your daily report is organized into four structured tabs: General Security Activities, Safety Issues & Barriers, Official Visits, and HSE Incidents. Entries automatically roll up into the project's master daily report.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-general",
    popover: {
      title: isFa ? "فعالیت‌های عمومی حراست و گشت‌های ایمنی" : "General Security & Safety Patrols",
      description: isFa
        ? "امور روزمره حراست و ایمنی شامل آمار ورود و خروج پرسنل و خودروهای حامل مصالح، پایش تجهیزات حفاظت فردی (PPE)، برگزاری جلسات ایمنی صبحگاهی (Toolbox Talk)، کنترل دوربین‌های مداربسته و تحویل شیفت نگهبانی را در این تب ثبت کنید."
        : "Record routine security and HSE operations here, including personnel and vehicle gate logs, PPE compliance checks, Toolbox Talks, CCTV monitoring, and night-shift handovers.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-hse",
    popover: {
      title: isFa ? "ثبت حوادث، شبه‌حوادث و رخدادهای HSE" : "HSE Incidents & Near-Misses",
      description: isFa
        ? "تمامی حوادث، شبه‌حوادث (Near-Miss) و شرایط ناایمن مشاهده‌شده در کارگاه را با تعیین سطح شدت (جزئی، متوسط یا شدید) و ثبت اقدام اصلاحی فوری در این بخش مستندسازی کنید تا پیگیری ایمنی بدون وقفه انجام شود."
        : "Log workplace incidents, near-misses, and unsafe conditions with severity levels (minor, moderate, major) alongside the mandatory immediate corrective action taken on site.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-issues",
    popover: {
      title: isFa ? "مشکلات، عدم‌انطباق‌ها و موانع ایمنی" : "Safety Issues & Operational Barriers",
      description: isFa
        ? "نواقص ایمنی، کمبود تجهیزات حفاظتی، ایرادات روشنایی یا فنس پیرامونی و موانع حراستی که نیازمند پیگیری هستند را همراه با شخص مسئول و مهلت رفع نقص در این تب ثبت و پیگیری کنید."
        : "Track safety non-conformities, missing protective equipment, lighting or perimeter fencing issues, and operational barriers with assigned owners and target due dates.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-visits",
    popover: {
      title: isFa ? "ثبت بازدیدهای کارفرما، مشاور و بازرسان" : "Official Visits & Safety Audits",
      description: isFa
        ? "بازدیدهای سرپرست HSE کارفرما، دستگاه نظارت، بازرسان اداره کار، آتش‌نشانی و مسئولان حراست سازمان را به همراه محورهای بازرسی در این بخش ثبت کنید تا سابقه ممیزی‌های کارگاه کامل باشد."
        : "Document site visits and audits by the client's HSE officer, supervision consultants, labor inspectors, fire department officials, and corporate security managers.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#button-exportUnitReportPdf",
    popover: {
      title: isFa ? "خروجی رسمی PDF و اکسل گزارش روزانه" : "Official PDF & Excel Exports",
      description: isFa
        ? "پس از ثبت یا ارسال گزارش، می‌توانید نسخه رسمی PDF گزارش روزانه واحد حراست و ایمنی را از اینجا و فایل اکسل ساختاریافته آن را از دکمه مجاور برای بایگانی، چاپ و ارائه به کارفرما یا بازرسان دریافت کنید."
        : "Download an official PDF copy of the daily Security/HSE report here—or export the structured Excel workbook using the adjacent button—for archiving, printing, and regulatory audits.",
      side: "bottom",
      align: "end",
    },
  },
  {
    element: '[data-tour="department-activity-log"]',
    popover: {
      title: isFa ? "سوابق فعالیت حراست و خروجی اکسل دوره‌ای" : "Security Activity Log & Period Exports",
      description: isFa
        ? "در این جدول سوابق فعالیت ثبت‌شده واحد حراست و HSE در بازه‌های زمانی مختلف قابل جستجو، فیلتر بر اساس تاریخ و پیمانکار، ورود از اکسل و دریافت خروجی اکسل یا گزارش هفتگی است."
        : "Browse, search, and filter historical security and HSE activity records by date range or contractor, import spreadsheets, and generate period Excel or weekly reports.",
      side: "top",
      align: "start",
    },
  },
];
