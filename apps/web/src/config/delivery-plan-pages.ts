import { deliveryPlan } from "@/app/data/delivery-plan";
import {
  DELIVERY_INCOMPLETE_NAV_CLASS,
  DELIVERY_INCOMPLETE_PAGE_CLASS,
  ROUTE_DELIVERY_RULES,
  evaluateRouteDeliveryStatus,
  isDeliveryPhaseComplete as isPhaseCompleteInPlan,
  normalizeRoutePath,
  resolveRouteDeliveryPhases,
  type DeliveryPhaseId,
  type RouteDeliveryRule,
  type RouteDeliveryStatus,
} from "./delivery-plan-status";

export {
  DELIVERY_INCOMPLETE_NAV_CLASS,
  DELIVERY_INCOMPLETE_PAGE_CLASS,
  ROUTE_DELIVERY_RULES,
  evaluateRouteDeliveryStatus,
  normalizeRoutePath,
  resolveRouteDeliveryPhases,
  type DeliveryPhaseId,
  type RouteDeliveryRule,
  type RouteDeliveryStatus,
};

export function isDeliveryPhaseComplete(phaseId: string): boolean {
  return isPhaseCompleteInPlan(phaseId, deliveryPlan.phases);
}

export function getRouteDeliveryStatus(path: string): RouteDeliveryStatus {
  return evaluateRouteDeliveryStatus(path, deliveryPlan.phases);
}

export function isRouteIncomplete(path: string): boolean {
  return getRouteDeliveryStatus(path).incomplete;
}
