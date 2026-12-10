import type { Meta, StoryObj } from "@storybook/react-vite";
import type { SCurvePoint } from "@/app/lib/api/progress";
import { SCurveChart } from "@/components/progress/SCurveChart";

const SAMPLE_DATA: SCurvePoint[] = [
  { date: "2026-01-21", planned_progress: 5, actual_progress: 4.5, variance: -0.5 },
  { date: "2026-02-20", planned_progress: 14, actual_progress: 12.8, variance: -1.2 },
  { date: "2026-03-21", planned_progress: 26, actual_progress: 27.4, variance: 1.4 },
  { date: "2026-04-21", planned_progress: 41, actual_progress: 43.0, variance: 2.0 },
  { date: "2026-05-22", planned_progress: 58, actual_progress: 56.2, variance: -1.8 },
  { date: "2026-06-22", planned_progress: 74, actual_progress: 71.5, variance: -2.5 },
  { date: "2026-07-23", planned_progress: 89, actual_progress: 84.0, variance: -5.0 },
  { date: "2026-08-23", planned_progress: 100, actual_progress: 96.5, variance: -3.5 },
];

const meta = {
  title: "Charts/SCurveChart",
  component: SCurveChart,
  tags: ["autodocs"],
  args: {
    data: SAMPLE_DATA,
    todayIso: "2026-05-22",
  },
} satisfies Meta<typeof SCurveChart>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: (args) => (
    <div className="surface-panel p-4" dir="ltr">
      <SCurveChart {...args} />
    </div>
  ),
};
