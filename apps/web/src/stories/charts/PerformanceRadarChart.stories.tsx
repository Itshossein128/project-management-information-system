import type { Meta, StoryObj } from "@storybook/react-vite";
import type { PerformanceScore } from "@/app/lib/api/subcontractors";
import { PerformanceRadarChart } from "@/components/subcontractors/PerformanceRadarChart";

const LATEST_SCORE: PerformanceScore = {
  id: "s-3",
  score_date: "2026-05-10",
  progress_score: 8.5,
  quality_score: 9.0,
  hse_score: 7.5,
  payment_compliance_score: 8.0,
  cooperation_score: 9.2,
  overall_score: 8.4,
  evaluator: "ناظر عالی کارگاه",
  notes: "عملکرد مناسب در اجرای اسکلت",
};

const HISTORY: PerformanceScore[] = [
  { ...LATEST_SCORE, id: "s-1", progress_score: 7.0, quality_score: 7.5, hse_score: 6.5, payment_compliance_score: 7.5, cooperation_score: 8.0 },
  { ...LATEST_SCORE, id: "s-2", progress_score: 7.8, quality_score: 8.2, hse_score: 7.0, payment_compliance_score: 8.0, cooperation_score: 8.5 },
  LATEST_SCORE,
];

const meta = {
  title: "Charts/PerformanceRadarChart",
  component: PerformanceRadarChart,
  tags: ["autodocs"],
  args: {
    latest: LATEST_SCORE,
    history: HISTORY,
  },
} satisfies Meta<typeof PerformanceRadarChart>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: (args) => (
    <div className="surface-panel max-w-xl p-4" dir="ltr">
      <PerformanceRadarChart {...args} />
    </div>
  ),
};
