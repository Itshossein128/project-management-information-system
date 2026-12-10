import type { Meta, StoryObj } from "@storybook/react-vite";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const meta = {
  title: "UI/Input",
  component: Input,
  tags: ["autodocs"],
  argTypes: {
    type: {
      control: "select",
      options: ["text", "number", "email", "tel", "password", "search"],
    },
    disabled: { control: "boolean" },
  },
  args: {
    placeholder: "عنوان فعالیت را وارد کنید...",
    disabled: false,
  },
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
};

export const States: Story = {
  render: () => (
    <div className="grid max-w-sm gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="story-input-default">پیش‌فرض</Label>
        <Input id="story-input-default" placeholder="کد فعالیت (مثلاً ACT-101)" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="story-input-invalid">نامعتبر (aria-invalid)</Label>
        <Input
          id="story-input-invalid"
          defaultValue="مقدار نامعتبر"
          aria-invalid={true}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="story-input-disabled">غیرفعال</Label>
        <Input id="story-input-disabled" defaultValue="فقط خواندنی" disabled />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="story-input-file">بارگذاری فایل</Label>
        <Input id="story-input-file" type="file" />
      </div>
    </div>
  ),
};
