import type { TFunction } from "i18next";
import type { TourStepConfig } from "@/components/tour/useProductTour";

export interface DepartmentTourContext {
  isFa: boolean;
  t: TFunction;
}

export type DepartmentTourBuilder = (ctx: DepartmentTourContext) => TourStepConfig[];
