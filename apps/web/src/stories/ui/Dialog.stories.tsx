import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const meta = {
  title: "UI/Dialog",
  component: Dialog,
  tags: ["autodocs"],
} satisfies Meta<typeof Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button>باز کردن دیالوگ</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ایجاد بسته کاری جدید</DialogTitle>
          <DialogDescription>
            مشخصات گره ساختار شکست کار (WBS) را وارد کنید.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 py-2">
          <div className="grid gap-1.5">
            <Label htmlFor="dlg-code">کد WBS</Label>
            <Input id="dlg-code" defaultValue="1.2.1" dir="ltr" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="dlg-name">عنوان</Label>
            <Input id="dlg-name" defaultValue="اجرای اسکلت بتنی طبقه اول" />
          </div>
        </div>
        <DialogFooter showCloseButton>
          <Button type="button">ذخیره</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};
