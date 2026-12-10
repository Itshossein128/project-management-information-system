import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ContractDetail } from "@/app/lib/api/contracts";
import { ContractSummaryCards } from "@/components/contracts/ContractSummaryCards";

const SAMPLE_CONTRACT: ContractDetail = {
  id: "cnt-1",
  contract_number: "CNT-1404-08",
  contract_type: "subcontractor",
  counterparty: "شرکت سازه‌های فولادی پارس",
  original_amount: 120_000_000_000,
  adjusted_amount: 135_000_000_000,
  effective_amount: 135_000_000_000,
  status: "active",
  total_ipc_count: 6,
  paid_ipc_count: 4,
  total_billed: 68_000_000_000,
  total_paid: 54_000_000_000,
  guarantee_expiry_alert: false,
  start_date: "2026-01-01",
  finish_date: "2027-01-01",
  advance_payment_pct: 20,
  retention_pct: 10,
  insurance_pct: 5,
  tax_pct: 0,
  advance_amount: 24_000_000_000,
  performance_guarantee_amount: 12_000_000_000,
  performance_guarantee_expiry: "2027-03-01",
  advance_guarantee_amount: 24_000_000_000,
  advance_guarantee_expiry: "2026-10-01",
  payment_terms: "ماهانه بر اساس صورت‌وضعیت تأییدشده",
  file_url: "",
  notes: "",
  items: [],
  change_orders: [
    {
      id: "co-1",
      change_number: 1,
      description: "افزایش حجم آرماتوربندی طبقه سوم",
      amount_change: 15_000_000_000,
      status: "approved",
    },
  ],
};

const meta = {
  title: "Domain/ContractSummaryCards",
  component: ContractSummaryCards,
  tags: ["autodocs"],
  args: {
    contract: SAMPLE_CONTRACT,
  },
} satisfies Meta<typeof ContractSummaryCards>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
