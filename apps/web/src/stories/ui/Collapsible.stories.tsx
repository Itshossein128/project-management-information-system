import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

const meta = {
  title: "UI/Collapsible",
  component: Collapsible,
  tags: ["autodocs"],
} satisfies Meta<typeof Collapsible>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => {
    const [open, setOpen] = useState(true);
    return (
      <Collapsible
        open={open}
        onOpenChange={setOpen}
        className="max-w-md space-y-2 rounded-xl border border-border bg-card p-4"
      >
        <div className="flex items-center justify-between gap-4">
          <h4 className="text-sm font-semibold">فیلترهای پیشرفته گزارش</h4>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="باز/بسته کردن">
              <ChevronDown
                className={`size-4 transition-transform ${open ? "rotate-180" : ""}`}
              />
            </Button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent className="space-y-2 pt-2 text-sm text-muted-foreground">
          <div className="rounded-md border border-border/70 bg-muted/30 px-3 py-2">
            بازه تاریخ شمسی، وضعیت تأیید و واحد تخصصی
          </div>
        </CollapsibleContent>
      </Collapsible>
    );
  },
};
