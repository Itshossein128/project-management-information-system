import type { Meta, StoryObj } from "@storybook/react-vite";
import type { CSSProperties } from "react";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const meta = {
  title: "UI/Table",
  component: Table,
  tags: ["autodocs"],
} satisfies Meta<typeof Table>;

export default meta;
type Story = StoryObj<typeof meta>;

const ROWS = [
  { code: "ACT-101", title: "خاک‌برداری و گودبرداری", qty: "1,250 m³", status: "success" as const, label: "تکمیل‌شده" },
  { code: "ACT-102", title: "آرماتوربندی فونداسیون", qty: "84 ton", status: "info" as const, label: "در حال اجرا" },
  { code: "ACT-103", title: "بتن‌ریزی سقف اول", qty: "420 m³", status: "warning" as const, label: "در انتظار تأیید" },
];

export const Default: Story = {
  render: () => (
    <div className="rounded-xl border border-border bg-card p-2">
      <Table>
        <TableCaption>خلاصه فعالیت‌های جبهه کاری اصلی</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>کد</TableHead>
            <TableHead>شرح فعالیت</TableHead>
            <TableHead>حجم</TableHead>
            <TableHead>وضعیت</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ROWS.map((row) => (
            <TableRow key={row.code}>
              <TableCell className="font-mono">{row.code}</TableCell>
              <TableCell>{row.title}</TableCell>
              <TableCell className="tabular-nums">{row.qty}</TableCell>
              <TableCell>
                <Badge variant={row.status} label={row.label} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={3}>تعداد کل فعالیت‌ها</TableCell>
            <TableCell className="tabular-nums">۳ مورد</TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  ),
};

export const MobileCardTable: Story = {
  render: () => {
    const labelVars = {
      "--col-label-1": '"کد فعالیت"',
      "--col-label-2": '"شرح فعالیت"',
      "--col-label-3": '"مقدار"',
      "--col-label-4": '"وضعیت"',
    } as CSSProperties;

    return (
      <div className="mx-auto max-w-[375px] space-y-2">
        <p className="text-xs text-muted-foreground">
          با استفاده از <code>.mobile-card-table-shell</code> و <code>--col-label-N</code>، جدول زیر عرض ۶۸۰px به کارت عمودی خوانا تبدیل می‌شود و برچسب سلول‌های <code>font-mono</code> با فونت فارسی پیوسته نمایش داده می‌شود.
        </p>
        <div className="mobile-card-table-shell rounded-xl border border-border bg-card p-2">
          <div className="mobile-card-table-region overflow-x-auto" style={labelVars}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>کد فعالیت</TableHead>
                  <TableHead>شرح فعالیت</TableHead>
                  <TableHead>مقدار</TableHead>
                  <TableHead>وضعیت</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ROWS.map((row) => (
                  <TableRow key={row.code}>
                    <TableCell className="font-mono">{row.code}</TableCell>
                    <TableCell>{row.title}</TableCell>
                    <TableCell className="font-mono tabular-nums">{row.qty}</TableCell>
                    <TableCell>
                      <Badge variant={row.status} label={row.label} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </div>
    );
  },
};
