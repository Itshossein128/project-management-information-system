import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const meta = {
  title: "UI/Drawer",
  component: Drawer,
  tags: ["autodocs"],
  args: {
    isOpen: false,
    title: "جزئیات فعالیت",
    onClose: () => {},
    children: null,
  },
} satisfies Meta<typeof Drawer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {
  render: () => {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>باز کردن کشو (Drawer)</Button>
        <Drawer
          isOpen={open}
          onClose={() => setOpen(false)}
          title="ثبت پیشرفت دستی فعالیت"
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpen(false)}>
                انصراف
              </Button>
              <Button onClick={() => setOpen(false)}>ثبت</Button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="grid gap-1.5">
              <Label htmlFor="drawer-act">نام فعالیت</Label>
              <Input id="drawer-act" defaultValue="آرماتوربندی فونداسیون" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="drawer-pct">درصد پیشرفت</Label>
              <Input id="drawer-pct" type="number" defaultValue="75" dir="ltr" />
            </div>
          </div>
        </Drawer>
      </>
    );
  },
};
