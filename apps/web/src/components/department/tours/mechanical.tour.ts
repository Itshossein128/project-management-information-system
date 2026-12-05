import type { DepartmentTourBuilder } from "./types";

export const buildMechanicalTour: DepartmentTourBuilder = ({ isFa }) => [
  {
    element: '[data-tour="department-header"]',
    popover: {
      title: isFa
        ? "واحد تأسیسات مکانیکی (MEP)"
        : "Mechanical & MEP Department",
      description: isFa
        ? "این بخش مرکز ثبت و پایش روزانه عملیات تأسیسات مکانیکی پروژه شامل لوله‌کشی آب و فاضلاب، تهویه مطبوع (HVAC)، موتورخانه، آزمون‌های فشار و گزارش‌های تحلیلی است."
        : "This workspace is the hub for daily mechanical & MEP operations, covering plumbing, HVAC, mechanical rooms, pressure testing, and progress reporting.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: '[data-tour="department-unit-report"]',
    popover: {
      title: isFa
        ? "پنل گزارش روزانه واحد مکانیک"
        : "Mechanical Unit Daily Report Panel",
      description: isFa
        ? "از این بخش تاریخ گزارش و زیررشته (لوله‌کشی، تهویه مطبوع یا مکانیک عمومی) را انتخاب کنید، پیش‌نویس روزانه ایجاد نمایید، یادداشت‌های کلی را ذخیره کنید و پس از تکمیل، گزارش را برای تأیید ارسال کنید."
        : "Select the report date and optional sub-discipline (Plumbing, HVAC, or General Mechanical), open a draft, record general site notes, and submit the completed report for approval.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-activities",
    popover: {
      title: isFa
        ? "فعالیت‌های اجرایی و آزمون هیدرواستاتیک"
        : "Executed Activities & Hydrostatic Tests",
      description: isFa
        ? "فعالیت‌های اجرایی متصل به برنامه زمان‌بندی (WBS)، شیفت کاری، متراژ اجرا شده و مشخصات آزمون فشار هیدرواستاتیک (فشار به بار، مدت آزمون، مقطع تست‌شده و نتیجه قبولی/رد) را در این تب ثبت کنید."
        : "Log WBS-linked mechanical activities, shift and crew headcounts, executed quantities, and hydrostatic pressure test results (pressure in bar, duration, tested segment, and pass/fail outcome).",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-labor",
    popover: {
      title: isFa
        ? "نیروی انسانی و اکیپ‌های مکانیک"
        : "Mechanical Workforce & Crews",
      description: isFa
        ? "آمار حضور روزانه نفرات اجرایی و ستادی شامل لوله‌کش‌ها، جوشکاران آرگون و برق، تکنسین‌های تهویه مطبوع و سرپرستان کارگاه را به تفکیک پیمانکار و ساعات اضافه‌کاری ثبت نمایید."
        : "Record daily direct and indirect headcounts—plumbers, welders, HVAC technicians, and mechanical supervisors—along with overtime hours and contractor attribution.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-materials",
    popover: {
      title: isFa
        ? "مصالح مصرفی و رسید انبار مکانیک"
        : "Mechanical Materials & Warehouse Receipts",
      description: isFa
        ? "مصرف روزانه لوله‌های پنج‌لایه، پوش‌فیت، مانیسمان، اتصالات، شیرآلات و عایق‌های الاستومری را با ذکر محل مصرف، و همچنین رسیدهای انبار را همراه با شماره سند ثبت کنید."
        : "Track daily consumption of pipes, fittings, valves, ducts, and insulation by floor/zone, as well as warehouse material receipts with document references.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-concrete",
    popover: {
      title: isFa
        ? "بتن‌ریزی فونداسیون تجهیزات و گروت‌ریزی"
        : "Equipment Pads & Grouting Concrete",
      description: isFa
        ? "حجم بتن‌ریزی سکوهای تجهیزات مکانیکی (پد پمپ‌ها، دیگ‌های موتورخانه) و عملیات گروت‌ریزی زیر بیس‌پلیت چیلرها و لرزه‌گیرها را به تفکیک زون و طبقه ثبت کنید."
        : "Log concrete pour volumes for mechanical equipment plinths, boiler/pump foundations, and non-shrink grouting beneath chiller baseplates by zone and floor.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#tab-unitReportSection-issues",
    popover: {
      title: isFa
        ? "مشکلات، تداخل‌ها و موانع اجرایی"
        : "Mechanical Issues, Clashes & Barriers",
      description: isFa
        ? "تداخل مسیر کانال‌ها و لوله‌ها با سایر رشته‌ها (مانند سینی کابل برق)، تأخیر در تأمین شیرآلات یا مغایرت‌های شاپ‌دراوینگ را همراه با مسئول پیگیری و مهلت رفع ثبت کنید."
        : "Document site barriers such as MEP/electrical clashes, valve delivery delays, or shop-drawing discrepancies with an assigned owner and target due date.",
      side: "bottom",
      align: "start",
    },
  },
  {
    element: "#button-exportUnitReportPdf",
    popover: {
      title: isFa
        ? "خروجی رسمی PDF و اکسل گزارش واحد"
        : "Official Unit PDF & Excel Exports",
      description: isFa
        ? "از این دکمه و دکمه اکسل مجاور می‌توانید خروجی رسمی گزارش روزانه واحد مکانیک را برای ارائه به دستگاه نظارت، جلسات کارگاهی و بایگانی دریافت کنید."
        : "Use this button and the adjacent Excel export to download official daily mechanical unit reports for consultant review, site meetings, and archiving.",
      side: "bottom",
      align: "end",
    },
  },
  {
    element: '[data-tour="department-activity-log"]',
    popover: {
      title: isFa
        ? "جدول سوابق فعالیت دپارتمان و گزارش هفتگی"
        : "Department Activity Log & Weekly Reports",
      description: isFa
        ? "در این جدول سوابق فعالیت‌های واحد مکانیک را بر اساس بازه تاریخ، موقعیت و پیمانکار فیلتر کنید، از اکسل ورود یا خروجی بگیرید و گزارش فعالیت روزانه یا هفتگی تهیه نمایید."
        : "Filter historical mechanical activity records by date range, location, and contractor, import or export Excel sheets, and generate daily or weekly activity reports.",
      side: "top",
      align: "start",
    },
  },
];
