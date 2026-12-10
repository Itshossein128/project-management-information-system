import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Select } from "@/components/form";

const meta = {
  title: "Form/Select",
  component: Select,
  tags: ["autodocs"],
  args: {
    name: "shift",
    label: "شیفت کاری",
    placeholder: "انتخاب شیفت...",
    options: [
      { value: "day", label: "شیفت روز" },
      { value: "night", label: "شیفت شب" },
      { value: "full", label: "دو شیفت کامل" },
    ],
  },
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {
  render: (args) => {
    const [value, setValue] = useState("day");
    return (
      <div className="max-w-sm space-y-4">
        <Select
          {...args}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <Select
          name="shiftError"
          label="انتخاب با خطا"
          placeholder="انتخاب کنید..."
          options={args.options}
          error="انتخاب شیفت الزامی است."
        />
      </div>
    );
  },
};
