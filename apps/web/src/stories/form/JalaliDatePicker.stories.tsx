import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import type { DateRangeValue } from "@/components/form";
import { JalaliDatePicker } from "@/components/form/JalaliDatePicker";
import { JalaliDateRangePicker } from "@/components/form/JalaliDateRangePicker";

const meta = {
  title: "Form/JalaliDatePicker",
  component: JalaliDatePicker,
  tags: ["autodocs"],
  args: {
    name: "reportDate",
    label: "تاریخ گزارش",
    value: "2026-05-15",
    onChange: () => {},
  },
} satisfies Meta<typeof JalaliDatePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SingleDate: Story = {
  render: () => {
    const [date, setDate] = useState("2026-05-15");
    return (
      <div className="max-w-sm space-y-3">
        <JalaliDatePicker
          name="reportDate"
          label="تاریخ گزارش (جلالی / میلادی بر اساس زبان)"
          value={date}
          onChange={setDate}
          helpText={`مقدار ISO خروجی: ${date || "—"}`}
        />
      </div>
    );
  },
};

export const DateRange: Story = {
  render: () => {
    const [range, setRange] = useState<DateRangeValue>({
      from: "2026-05-01",
      to: "2026-05-15",
    });
    return (
      <div className="max-w-sm space-y-3">
        <JalaliDateRangePicker
          name="filterRange"
          label="بازه زمانی فیلتر"
          value={range}
          onChange={setRange}
          helpText={`ISO: ${range.from || "—"} → ${range.to || "—"}`}
        />
      </div>
    );
  },
};
