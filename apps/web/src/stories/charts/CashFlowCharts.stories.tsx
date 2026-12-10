import type { Meta, StoryObj } from "@storybook/react-vite";
import type { GapRow, MonthlyCashFlowRow } from "@/app/lib/api/cashflow";
import { CashFlowChart } from "@/components/cashflow/CashFlowChart";
import { WaterfallChart } from "@/components/cashflow/WaterfallChart";

const MONTHLY_DATA: MonthlyCashFlowRow[] = [
  { month: "2026-03-21", inflow: 4_500_000_000, outflow: 3_200_000_000, net: 1_300_000_000, cumulative_balance: 1_300_000_000 },
  { month: "2026-04-21", inflow: 3_800_000_000, outflow: 4_900_000_000, net: -1_100_000_000, cumulative_balance: 200_000_000 },
  { month: "2026-05-22", inflow: 6_200_000_000, outflow: 4_100_000_000, net: 2_100_000_000, cumulative_balance: 2_300_000_000 },
  { month: "2026-06-22", inflow: 5_100_000_000, outflow: 5_600_000_000, net: -500_000_000, cumulative_balance: 1_800_000_000 },
  { month: "2026-07-23", inflow: 7_400_000_000, outflow: 4_800_000_000, net: 2_600_000_000, cumulative_balance: 4_400_000_000 },
];

const GAP_DATA: GapRow[] = MONTHLY_DATA.map((r) => ({
  month: r.month,
  expected_inflow: r.inflow,
  expected_outflow: r.outflow,
  net: r.net,
  cumulative_balance: r.cumulative_balance,
  gap_amount: r.net < 0 ? Math.abs(r.net) : 0,
  is_cumulative_negative: r.cumulative_balance < 0,
}));

const meta = {
  title: "Charts/CashFlowCharts",
  component: CashFlowChart,
  tags: ["autodocs"],
  args: {
    data: MONTHLY_DATA,
    todayIso: "2026-05-22",
  },
} satisfies Meta<typeof CashFlowChart>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MonthlyCashFlow: Story = {
  render: (args) => (
    <div className="surface-panel p-4" dir="ltr">
      <CashFlowChart {...args} />
    </div>
  ),
};

export const LiquidityWaterfall: Story = {
  render: () => (
    <div className="surface-panel p-4" dir="ltr">
      <WaterfallChart data={GAP_DATA} />
    </div>
  ),
};
