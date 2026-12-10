import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { CreatableSelect } from "@/components/form";

const INITIAL_OPTIONS = [
  { value: "cement", label: "سیمان تیپ ۲" },
  { value: "rebar-16", label: "میلگرد آجدار ۱۶" },
  { value: "concrete-c30", label: "بتن آماده C30" },
  { value: "gravel", label: "شن و ماسه شسته" },
];

const meta = {
  title: "Form/CreatableSelect",
  component: CreatableSelect,
  tags: ["autodocs"],
  args: {
    name: "material",
    label: "نوع مصالح",
    placeholder: "جستجو یا افزودن مصالح...",
    options: INITIAL_OPTIONS,
  },
} satisfies Meta<typeof CreatableSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {
  render: (args) => {
    const [value, setValue] = useState("concrete-c30");
    const [sticky, setSticky] = useState(false);
    return (
      <div className="max-w-sm">
        <CreatableSelect
          {...args}
          value={value}
          onChange={setValue}
          sticky={sticky}
          onStickyChange={setSticky}
          stickyAriaLabel="ثابت نگه داشتن مصالح"
          helpText="می‌توانید نام مصالح جدید را تایپ کرده و اضافه کنید."
        />
      </div>
    );
  },
};
