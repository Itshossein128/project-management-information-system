import type { TFunction } from "i18next";
import type { MeasurementUnit } from "@/app/lib/api/central-data";

const aliases: Record<string, string> = {
  "متر مکعب": "m3",
  "متر مربع": "m2",
  "متر طول": "m",
  "متر": "m",
  "لیتر": "l",
  "کیلوگرم": "kg",
  "تن": "ton",
  t: "ton",
  "عدد": "ea",
  "تعداد": "ea",
  each: "ea",
  pcs: "ea",
};

const localizedUnits = new Set([
  "mm", "cm", "m", "km", "m2", "m3", "l", "g", "kg", "ton", "ea",
  "set", "lot", "bag", "h", "day", "week", "month", "%", "ls",
]);

export function measurementUnitToken(value: string) {
  const token = value.trim().toLowerCase().replaceAll("²", "2").replaceAll("³", "3");
  return aliases[token] ?? token;
}

export function measurementUnitValue(unit: MeasurementUnit) {
  return unit.unit_symbol.trim() || unit.unit_name;
}

export function measurementUnitLabel(unit: MeasurementUnit, t: TFunction) {
  const symbol = unit.unit_symbol.trim();
  const token = measurementUnitToken(measurementUnitValue(unit));
  const name = localizedUnits.has(token)
    ? t(`centralData.measurementUnitNames.${token}`, { defaultValue: unit.unit_name })
    : unit.unit_name;
  return symbol && name !== symbol ? `${name} (${symbol})` : name;
}

export function selectableMeasurementUnits(units: MeasurementUnit[], selectedId?: string) {
  const byToken = new Map<string, MeasurementUnit>();
  const selected = units.find((unit) => unit.id === selectedId);
  for (const unit of units) {
    if (unit.is_active === false) continue;
    const token = measurementUnitToken(measurementUnitValue(unit));
    if (!byToken.has(token) || unit.id === selectedId) byToken.set(token, unit);
  }
  const active = [...byToken.values()];
  return selected?.is_active === false ? [...active, selected] : active;
}
