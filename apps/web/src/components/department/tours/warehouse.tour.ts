import type { DepartmentTourBuilder } from "./types";

export const buildWarehouseTour: DepartmentTourBuilder = ({ isFa }) => [
  {
    element: '[data-tour="department-header"]',
    popover: {
      title: isFa ? "بخش انبار و گردش مصالح" : "Warehouse & Material Flow",
      description: isFa
        ? "در این صفحه تمام عملیات روزانه انبار کارگاه شامل ثبت رسید و حواله مصالح، گزارش‌های رسمی روزانه و کنترل تراز موجودی انبار را یکجا مدیریت می‌کنید."
        : "Manage all daily site warehouse operations here—material receipts and issues, official daily unit reports, and cumulative inventory balances.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: '[data-tour="department-unit-report"]',
    popover: {
      title: isFa ? "گزارش روزانه واحد انبار" : "Warehouse Daily Unit Report",
      description: isFa
        ? "تاریخ گزارش را انتخاب کنید، وضعیت جوی و فعال بودن کارگاه را ثبت نمایید و پس از تکمیل ردیف‌ها، گزارش را از حالت پیش‌نویس برای تایید نهایی ارسال کنید."
        : "Select the report date, record weather and site status, and submit the draft report for approval once all daily entries are complete.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-materials",
    popover: {
      title: isFa ? "ورود و خروج مصالح و تجهیزات" : "Material Receipts & Consumption",
      description: isFa
        ? "ورودی‌های انبار را همراه با شماره سند/رسید انبار و نام تأمین‌کننده، و خروجی‌های مصرفی را با ذکر دقیق محل مصرف (بلوک، طبقه یا جبهه کاری) ثبت کنید."
        : "Log incoming material receipts with warehouse document references and suppliers, and record outgoing consumption with exact site locations.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-general",
    popover: {
      title: isFa ? "فعالیت‌های عمومی و انبارگردانی" : "General Warehouse Activities",
      description: isFa
        ? "اقدامات پشتیبانی انبار مانند تخلیه و چیدمان بار، کنترل رطوبت و پوشش مصالح در بارندگی، کدگذاری اقلام و انبارگردانی دوره‌ای را در این تب ثبت نمایید."
        : "Record supporting warehouse operations such as unloading, stacking, weatherproofing, item coding, and periodic stocktakes in this tab.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#button-exportUnitReportExcel",
    popover: {
      title: isFa ? "خروجی اکسل گزارش روزانه" : "Export Daily Report to Excel",
      description: isFa
        ? "نسخه اکسل گزارش روزانه انبار را برای تحلیل دفتر فنی، تطبیق با کارتکس انبار و بایگانی دیجیتال دانلود کنید."
        : "Download the structured Excel workbook of this daily warehouse report for technical office review and inventory reconciliation.",
      side: "bottom",
      align: "end",
    },
  },
  {
    element: "#button-exportUnitReportPdf",
    popover: {
      title: isFa ? "خروجی PDF رسمی گزارش" : "Export Official PDF Report",
      description: isFa
        ? "گزارش روزانه انبار را در قالب استاندارد PDF آماده چاپ جهت امضای انباردار، سرپرست کارگاه و دستگاه نظارت دریافت کنید."
        : "Generate a print-ready PDF version of the daily warehouse report formatted for site supervisor and consultant sign-off.",
      side: "bottom",
      align: "end",
    },
  },
  {
    element: '[data-tour="department-activity-log"]',
    popover: {
      title: isFa ? "گردش مصالح و گزارش بالانس هفتگی" : "Material Ledger & Weekly Balance",
      description: isFa
        ? "در این جدول سوابق ورودی و خروجی مصالح را بر اساس نوع مصالح، تأمین‌کننده و محل مصرف فیلتر کنید و خروجی اکسل روزانه انبار یا گزارش ۸-شیت هفتگی تراز تجمعی مصالح را دریافت نمایید."
        : "Filter material movements by material type, supplier, and consumption location, and export either the daily warehouse Excel sheet or the 8-sheet weekly cumulative balance report.",
      side: "top",
      align: "start",
    },
  },
];
