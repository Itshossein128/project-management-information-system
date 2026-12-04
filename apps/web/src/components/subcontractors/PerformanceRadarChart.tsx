import { useTranslation } from "react-i18next";
import {
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
} from "recharts";
import type { PerformanceScore } from "@/app/lib/api/subcontractors";
import { chartColor } from "@/design/tokens";

const AXIS_KEYS = [
  "progress_score",
  "quality_score",
  "hse_score",
  "payment_compliance_score",
  "cooperation_score",
] as const;

const AXIS_LABEL_KEYS: Record<(typeof AXIS_KEYS)[number], string> = {
  progress_score: "pages.subcontractors.scoreHistoryHeaders.progress",
  quality_score: "pages.subcontractors.scoreHistoryHeaders.quality",
  hse_score: "pages.subcontractors.scoreHistoryHeaders.hse",
  payment_compliance_score: "pages.subcontractors.scoreHistoryHeaders.payment",
  cooperation_score: "pages.subcontractors.scoreHistoryHeaders.cooperation",
};

function buildChartData(
  latest: PerformanceScore | null,
  history: PerformanceScore[],
  labelFor: (key: (typeof AXIS_KEYS)[number]) => string,
) {
  const avg: Record<string, number> = {};
  for (const key of AXIS_KEYS) {
    const vals = history
      .map((s) => s[key])
      .filter((v): v is number => v != null);
    avg[key] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  }
  return AXIS_KEYS.map((key) => ({
    subject: labelFor(key),
    latest: latest ? Number(latest[key] ?? 0) : 0,
    average: avg[key] ?? 0,
  }));
}

interface Props {
  latest: PerformanceScore | null;
  history: PerformanceScore[];
}

export function PerformanceRadarChart({ latest, history }: Props) {
  const { t } = useTranslation();
  const data = buildChartData(latest, history, (key) => t(AXIS_LABEL_KEYS[key]));
  const latestColor = chartColor("brand");
  const averageColor = chartColor("neutral");
  return (
    <ResponsiveContainer width="100%" height={320}>
      <RadarChart data={data} cx="50%" cy="50%" outerRadius="75%">
        <PolarGrid />
        <PolarAngleAxis dataKey="subject" />
        <PolarRadiusAxis angle={90} domain={[0, 10]} />
        <Radar
          name={t("pages.subcontractors.radarLatest")}
          dataKey="latest"
          stroke={latestColor}
          fill={latestColor}
          fillOpacity={0.4}
        />
        <Radar
          name={t("pages.subcontractors.radarAverage")}
          dataKey="average"
          stroke={averageColor}
          fill="transparent"
          strokeWidth={2}
        />
        <Legend />
      </RadarChart>
    </ResponsiveContainer>
  );
}
