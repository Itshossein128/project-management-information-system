import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Checkbox, TextArea, ToggleSwitch } from "@/components/form";

const meta = {
  title: "Form/Controls",
  component: Checkbox,
  tags: ["autodocs"],
  args: {
    name: "controlsDemo",
  },
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CheckboxSwitchAndTextArea: Story = {
  render: () => {
    const [checked, setChecked] = useState(true);
    const [active, setActive] = useState(true);
    return (
      <div className="max-w-md space-y-5">
        <Checkbox
          name="measured"
          label="مقدار عملیات توسط ناظر اندازه‌گیری شد"
          helpText="در صورت عدم اندازه‌گیری، نشانگر «ثبت‌نشده» نمایش داده می‌شود."
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
        />
        <ToggleSwitch
          name="siteActive"
          label="کارگاه فعال است"
          checked={active}
          onChange={(e) => setActive(e.target.checked)}
        />
        <TextArea
          name="notes"
          label="توضیحات سرپرست کارگاه"
          placeholder="شرح وضعیت اجرا، موانع یا موارد ایمنی..."
          helpText="حداکثر ۵۰۰ کاراکتر"
        />
      </div>
    );
  },
};
