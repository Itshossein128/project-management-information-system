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
    const [code, setCode] = useState("");
    const [name, setName] = useState("");
    return (
      <>
        <Button className="min-h-10 sm:min-h-9" onClick={() => setOpen(true)}>
          باز کردن مودال (موبایل و دسکتاپ)
        </Button>
        <Modal
          open={open}
          onOpenChange={setOpen}
          title="تعریف موقعیت اجرای فعالیت"
          idBase="executionLocation"
        >
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              مودال در موبایل حاشیه امن (<code>w-[calc(100vw-1.25rem)]</code>)، ارتفاع اسکرول‌پذیر (<code>max-h-[92dvh]</code>) و دکمه بستن لمسی ۴۰px دارد.
            </p>
            <div className="grid gap-1.5">
              <Label htmlFor="modal-name-input">نام موقعیت</Label>
              <Input
                id="modal-name-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                dir={name ? "auto" : undefined}
                placeholder="مثال: بلوک A — طبقه سوم"
                className="min-h-11 text-base sm:min-h-9 sm:text-sm"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="modal-code-input">کد موقعیت</Label>
              <Input
                id="modal-code-input"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                dir={code ? "ltr" : undefined}
                placeholder="اختیاری — در صورت خالی بودن خودکار ساخته می‌شود"
                className="min-h-11 text-base sm:min-h-9 sm:text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" className="min-h-10 sm:min-h-9" onClick={() => setOpen(false)}>
                انصراف
              </Button>
              <Button className="min-h-10 sm:min-h-9" onClick={() => setOpen(false)}>
                ذخیره
              </Button>
            </div>
          </div>
        </Modal>
      </>
    );
  },
};
