import { useQuery } from "@tanstack/react-query";
import { asList, fetchMeasurementUnits } from "@/app/lib/api/central-data";

export function useMeasurementUnits(enabled = true) {
  return useQuery({
    queryKey: ["measurement-units"],
    queryFn: fetchMeasurementUnits,
    select: asList,
    enabled,
  });
}
