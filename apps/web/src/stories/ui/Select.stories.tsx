import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const meta = {
  title: "UI/Select",
  component: Select,
  tags: ["autodocs"],
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => {
    const [val, setVal] = useState("buildings");
    return (
      <div className="max-w-xs">
        <Select value={val} onValueChange={setVal}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder="انتخاب واحد تخصصی..." />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>واحدهای اجرایی</SelectLabel>
              <SelectItem value="buildings">ابنیه و ساختمان</SelectItem>
              <SelectItem value="electrical">تأسیسات برقی</SelectItem>
              <SelectItem value="mechanical">تأسیسات مکانیکی</SelectItem>
              <SelectItem value="warehouse">انبار و مصالح</SelectItem>
              <SelectItem value="security" disabled>
                حفاظت و HSE (غیرفعال)
              </SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
    );
  },
};
