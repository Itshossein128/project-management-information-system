import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/overlay/modal";

const meta = {
  title: "Layout/Modal",
  component: Modal,
  tags: ["autodocs"],
  args: {
    open: false,
    onOpenChange: () => {},
    title: "انتصاب عضو جدید پروژه",
    idBase: "assignMember",
    children: null,
  },
} satisfies Meta<typeof Modal>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {
  render: () => {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>باز کردن مودال</Button>
        <Modal
          open={open}
          onOpenChange={setOpen}
          title="ثبت درخواست تغییر بودجه"
          idBase="budgetChange"
        >
          <div className="space-y-4">
            <div className="grid gap-1.5">
              <Label htmlFor="modal-title-input">عنوان درخواست</Label>
              <Input id="modal-title-input" defaultValue="اصلاح ردیف بتن‌ریزی" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setOpen(false)}>
                بستن
              </Button>
              <Button onClick={() => setOpen(false)}>تأیید</Button>
            </div>
          </div>
        </Modal>
      </>
    );
  },
};
