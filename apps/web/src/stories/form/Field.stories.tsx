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

export const MobileOverflowSafe: Story = {
  render: () => {
    const [detail, setDetail] = useState("");
    const [code, setCode] = useState("");
    return (
      <div className="max-w-[320px] space-y-4 rounded-2xl border border-border bg-card p-3.5">
        <p className="text-xs text-muted-foreground">
          <code>Field</code> با <code>grid-cols-[minmax(0,1fr)]</code> مانع سرریز افقی کنترل‌های عریض می‌شود و در فیلدهای خالی placeholder فارسی راست‌چین می‌ماند.
        </p>

        <Field
          name="mobileDetail"
          label="توضیح موقعیت (مختلط فارسی/انگلیسی)"
          helpText="هنگام خالی بودن، جهت متن از RTL صفحه ارث می‌برد."
        >
          {({ helpId }) => (
            <Input
              id="input-mobileDetail"
              aria-describedby={helpId}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              dir={detail ? "auto" : undefined}
              placeholder="مثلاً: طبقه سوم — کنار محور A-4"
              className="min-h-11 text-base sm:min-h-9 sm:text-sm"
            />
          )}
        </Field>

        <Field
          name="mobileCode"
          label="کد موقعیت (LTR هنگام تایپ)"
          helpText="پس از شروع تایپ کد لاتین به LTR تغییر جهت می‌دهد."
        >
          {({ helpId }) => (
            <Input
              id="input-mobileCode"
              aria-describedby={helpId}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              dir={code ? "ltr" : undefined}
              placeholder="مثال: BLK-A-FL03"
              className="min-h-11 font-mono text-base sm:min-h-9 sm:text-sm"
            />
          )}
        </Field>
      </div>
    );
  },
};
