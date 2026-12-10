import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Field, Input } from "@/components/form";

const meta = {
  title: "Form/Field",
  component: Field,
  tags: ["autodocs"],
  args: {
    name: "demoField",
    label: "نام جبهه کاری",
    helpText: "نام جبهه کاری را مطابق نقشه اجرایی وارد کنید.",
    required: true,
    children: () => null,
  },
} satisfies Meta<typeof Field>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <div className="max-w-sm">
      <Field
        name="workFront"
        label="جبهه کاری"
        required
        helpText="مثال: زون شمالی - طبقه دوم"
      >
        {({ helpId }) => (
          <Input
            id="input-workFront"
            aria-describedby={helpId}
            placeholder="زون شمالی"
          />
        )}
      </Field>
    </div>
  ),
};

export const WithErrorAndSticky: Story = {
  render: () => {
    const [sticky, setSticky] = useState(true);
    return (
      <div className="max-w-sm space-y-6">
        <Field
          name="stickyField"
          label="واحد اندازه‌گیری (قفل‌پذیر)"
          sticky={sticky}
          onStickyChange={setSticky}
          stickyAriaLabel="ثابت نگه داشتن مقدار"
          helpText="با فعال بودن قفل، مقدار بین ثبت‌های پیاپی حفظ می‌شود."
        >
          {() => <Input id="input-stickyField" defaultValue="متر مکعب" />}
        </Field>

        <Field
          name="errorField"
          label="مقدار واقعی"
          required
          error="مقدار نمی‌تواند منفی باشد."
        >
          {({ errorId }) => (
            <Input
              id="input-errorField"
              aria-invalid={true}
              aria-describedby={errorId}
              defaultValue="-12"
            />
          )}
        </Field>
      </div>
    );
  },
};
