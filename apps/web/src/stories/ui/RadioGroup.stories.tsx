import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Building2, FileSpreadsheet, Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { RadioCard, RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

const meta = {
  title: "UI/RadioGroup & RadioCard",
  component: RadioGroup,
  tags: ["autodocs"],
} satisfies Meta<typeof RadioGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ArchitecturalRadioCards: Story = {
  render: function RadioCardDemo() {
    const [method, setMethod] = useState("epc");

    return (
      <div className="max-w-2xl space-y-6">
        <RadioGroup
          value={method}
          onValueChange={setMethod}
          className="grid gap-3 sm:grid-cols-3"
        >
          <RadioCard
            value="epc"
            icon={<Building2 />}
            title="پیمان EPC"
            description="طراحی، تأمین کالا و اجرا به‌صورت یکپارچه"
            badge={<Badge variant="safety" size="sm" dot={false} label="پیشنهادی" />}
          />
          <RadioCard
            value="unit_price"
            icon={<FileSpreadsheet />}
            title="فهرست‌بهایی"
            description="صورت‌وضعیت دوره‌ای بر اساس مقادیر اجراشده"
          />
          <RadioCard
            value="cost_plus"
            icon={<Layers />}
            title="امانی / مدیریت پیمان"
            description="کنترل مستقیم هزینه‌های واقعی و درصد بالاسری"
          />
        </RadioGroup>

        <div className="velora-surface max-w-sm space-y-3 p-4">
          <p className="text-xs font-semibold text-muted-foreground">
            مبنای محاسبه وزن پیشرفت
          </p>
          <RadioGroup defaultValue="physical">
            <div className="flex items-center gap-2.5">
              <RadioGroupItem value="physical" id="rg-physical" />
              <Label htmlFor="rg-physical">وزن فیزیکی مصوب WBS</Label>
            </div>
            <div className="flex items-center gap-2.5">
              <RadioGroupItem value="financial" id="rg-financial" />
              <Label htmlFor="rg-financial">وزن ریالی خط مبنای بودجه</Label>
            </div>
          </RadioGroup>
        </div>
      </div>
    );
  },
};
