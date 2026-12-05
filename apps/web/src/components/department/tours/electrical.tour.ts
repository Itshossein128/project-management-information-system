import type { DepartmentTourBuilder } from "./types";

export const buildElectricalTour: DepartmentTourBuilder = ({ isFa }) => [
  {
    element: '[data-tour="department-header"]',
    popover: {
      title: isFa ? "واحد تأسیسات الکتریکی" : "Electrical Department Workspace",
      description: isFa
        ? "این صفحه مرکز ثبت، پایش و گزارش‌دهی روزانه عملیات تأسیسات برقی پروژه شامل لوله‌گذاری، سینی کابل، کابل‌کشی، نصب تابلوهای برق و سیستم ارتینگ است."
        : "This workspace is the central hub for daily electrical engineering reporting and tracking—covering conduit runs, cable trays, cabling, distribution panels, and earthing.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: '[data-tour="department-unit-report"]',
    popover: {
      title: isFa ? "گزارش روزانه واحد برق" : "Electrical Unit Daily Report",
      description: isFa
        ? "در این پنل تاریخ مورد نظر را انتخاب کنید، پیش‌نویس گزارش روزانه را ایجاد کرده و پس از تکمیل بخش‌های تخصصی، آن را برای بررسی و تأیید ارسال کنید."
        : "Select the target reporting date, open or edit the daily draft report, and submit it through the approval workflow once all electrical sections are complete.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-activities",
    popover: {
      title: isFa ? "فعالیت‌های اجرایی برق" : "Executed Electrical Activities",
      description: isFa
        ? "احجام اجرایی روزانه (لوله‌گذاری، سینی کابل، کابل‌کشی و نصب تابلوهای فرعی) را با اتصال به فعالیت برنامه زمان‌بندی، پیمانکار، شیفت، طبقه و واحد اندازه‌گیری ثبت کنید."
        : "Log physical electrical work—conduit, cable tray, cabling, and sub-panel installation—linked to schedule activities, subcontractors, shifts, floors, and units of measure.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-labor",
    popover: {
      title: isFa ? "نیروی انسانی واحد برق" : "Electrical Workforce",
      description: isFa
        ? "آمار حضور، مرخصی و اضافه‌کاری نیروی ستادی (سرپرست تأسیسات برقی) و اکیپ‌های اجرایی پیمانکاران (برقکار ماهر، کمک برقکار و تکنسین تست و تابلو) را در این بخش ثبت کنید."
        : "Record daily headcount, leave, and overtime hours for indirect supervisors and direct contractor crews (skilled electricians, helpers, and panel/testing technicians).",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-general",
    popover: {
      title: isFa ? "فعالیت‌های عمومی و هماهنگی‌ها" : "General Activities & Inspections",
      description: isFa
        ? "اقدامات کیفی و پشتیبانی مانند تست مقاومت عایقی (مگر)، اندازه‌گیری چاه ارت، کنترل ایمنی تابلوهای موقت کارگاهی و هماهنگی با واحدهای مکانیک و ابنیه را اینجا درج کنید."
        : "Capture supporting electrical site tasks such as Megger insulation tests, earth-pit resistance checks, temporary panel safety inspections, and cross-discipline coordination.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-issues",
    popover: {
      title: isFa ? "مشکلات و موانع اجرایی برق" : "Electrical Issues & Barriers",
      description: isFa
        ? "تداخل مسیر سینی کابل با کانال‌ها، تأخیر در تأمین تجهیزات تابلو یا موانع جبهه کاری را همراه با مسئول پیگیری و مهلت رفع ثبت کنید تا در گزارش تجمیعی پیگیری شود."
        : "Log site issues and barriers—such as cable-tray clashes, switchgear delivery delays, or blocked work fronts—with an assigned owner and due date for follow-up.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#button-exportUnitReportExcel",
    popover: {
      title: isFa ? "خروجی اکسل (فرم ۶) و PDF گزارش" : "Excel (FILE 6) & PDF Exports",
      description: isFa
        ? "از این بخش می‌توانید خروجی رسمی اکسل برق (فرم ۶) و فایل PDF قابل چاپ گزارش روزانه واحد را برای ارائه به دستگاه نظارت و کارفرما دریافت کنید."
        : "Download the official electrical Excel workbook (FILE 6) or use the adjacent PDF button to generate a printable daily unit report for supervision and client handover.",
      side: "bottom",
      align: "end",
    },
  },
  {
    element: '[data-tour="department-activity-log"]',
    popover: {
      title: isFa ? "جدول سوابق فعالیت و گزارش‌های دپارتمان" : "Department Activity Log & Reports",
      description: isFa
        ? "در این جدول سوابق فعالیت‌های واحد برق را بر اساس بازه تاریخ، موقعیت و پیمانکار فیلتر کنید، ردیف جدید بیفزایید، ورود از اکسل انجام دهید یا گزارش روزانه و هفتگی بگیرید."
        : "Filter historical electrical activity records by date range, location, or contractor, add or import records from Excel, and generate daily or weekly activity exports.",
      side: "top",
      align: "start",
    },
  },
];
