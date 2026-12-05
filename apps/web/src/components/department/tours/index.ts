import type { TourStepConfig } from "@/components/tour/useProductTour";
import type { DepartmentTourBuilder, DepartmentTourContext } from "./types";
import { buildBuildingsTour } from "./buildings.tour";
import { buildElectricalTour } from "./electrical.tour";
import { buildMechanicalTour } from "./mechanical.tour";
import { buildMachineryTour } from "./machinery.tour";
import { buildWarehouseTour } from "./warehouse.tour";
import { buildSecurityTour } from "./security.tour";

export type { DepartmentTourBuilder, DepartmentTourContext } from "./types";

const DEPARTMENT_TOURS: Record<string, DepartmentTourBuilder> = {
  buildings: buildBuildingsTour,
  electrical: buildElectricalTour,
  mechanical: buildMechanicalTour,
  machinery: buildMachineryTour,
  warehouse: buildWarehouseTour,
  security: buildSecurityTour,
};

function buildSharedDepartmentGuidance(isFa: boolean): {
  afterHeader: TourStepConfig[];
  afterUnitPanel: TourStepConfig[];
} {
  return {
    afterHeader: [
      {
        element: '[data-testid="specialty-units-quick-bar"]',
        popover: {
          title: isFa ? "جابجایی سریع بین واحدها و گزارش روزانه" : "Quick Switch Across Units & Daily Reports",
          description: isFa
            ? "از این نوار می‌توانید بدون گم کردن تاریخ انتخاب‌شده، با یک کلیک بین هر ۶ واحد تخصصی و صفحه گزارش‌های روزانه تجمیع‌شده جابجا شوید."
            : "Switch between all 6 specialty units and Consolidated Daily Reports in one click while preserving the selected date.",
          side: "bottom",
          align: "start",
        },
      },
      {
        element: '[data-tour="unit-date-navigator"]',
        popover: {
          title: isFa ? "انتخاب تاریخ و مرور سریع روزهای هفته" : "Date Picker & Quick Day Navigation",
          description: isFa
            ? "با دکمه‌های «روز قبل» و «روز بعد» به‌سرعت گزارش‌های روزهای هفته را مرور کنید یا از تقویم جلالی هر تاریخ دلخواه را باز کنید."
            : "Step cleanly across the week using Previous/Next day buttons, jump back to Today, or select any Jalali date from the calendar.",
          side: "bottom",
          align: "end",
        },
      },
      {
        element: "#button-createUnitReportDraft",
        popover: {
          title: isFa ? "ایجاد پیش‌نویس گزارش روزانه" : "Create Daily Report Draft",
          description: isFa
            ? "برای این تاریخ هنوز گزارشی ثبت نشده است. با کلیک روی این دکمه، پیش‌نویس گزارش واحد ایجاد می‌شود و تمام تب‌های ثبت داده فعال می‌گردند."
            : "No report exists for this date yet. Click here to open a draft unit report and unlock all department data-entry tabs.",
          side: "bottom",
          align: "start",
        },
      },
    ],
    afterUnitPanel: [
      {
        element: '[data-tour="unit-workflow-bar"]',
        popover: {
          title: isFa ? "مراحل تأیید و ثبت تاریخچه (آدیت)" : "Approval Workflow & Audit Trail",
          description: isFa
            ? "وضعیت گزارش در چرخه «پیش‌نویس ← ارسال‌شده ← تأییدشده» و مشخصات تهیه‌کننده، ارسال‌کننده و تأییدکننده اینجا نمایش داده می‌شود. پس از تأیید، داده‌ها خودکار به گزارش روزانه کل پروژه منتقل می‌شوند."
            : "Track the report lifecycle (Draft → Submitted → Approved) along with preparer, submitter, and approver timestamps. Approved unit reports automatically aggregate into the project Daily Report.",
          side: "bottom",
          align: "center",
        },
      },
      {
        element: '[data-tour="unit-actions-bar"]',
        popover: {
          title: isFa ? "عملیات ارسال، تأیید، اصلاح و خروجی‌ها" : "Submit, Approve, Correct & Export Actions",
          description: isFa
            ? "پس از تکمیل تب‌ها، از اینجا گزارش را ارسال، تأیید یا درخواست اصلاح ثبت کنید؛ همچنین تاریخچه نسخه‌ها و خروجی رسمی اکسل و PDF واحد در دسترس است."
            : "Submit drafts for approval, approve/reject, initiate post-approval corrections, inspect version history, or download official Excel & PDF exports from this bar.",
          side: "bottom",
          align: "center",
        },
      },
    ],
  };
}

export function getDepartmentTourSteps(
  slug: string,
  ctx: DepartmentTourContext,
): TourStepConfig[] {
  const builder = DEPARTMENT_TOURS[slug];
  if (!builder) return [];
  const deptSteps = builder(ctx);
  if (deptSteps.length === 0) return [];

  const shared = buildSharedDepartmentGuidance(ctx.isFa);
  const existingSelectors = new Set(deptSteps.map((s) => s.element));

  const merged: TourStepConfig[] = [];
  for (let i = 0; i < deptSteps.length; i++) {
    const step = deptSteps[i];
    merged.push(step);
    if (step.element === '[data-tour="department-header"]') {
      for (const s of shared.afterHeader) {
        if (!existingSelectors.has(s.element)) merged.push(s);
      }
    } else if (step.element === '[data-tour="department-unit-report"]') {
      for (const s of shared.afterUnitPanel) {
        if (!existingSelectors.has(s.element)) merged.push(s);
      }
    }
  }
  return merged;
}
