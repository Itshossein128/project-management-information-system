import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ColumnDef } from "@tanstack/react-table";
import { useState } from "react";
import { GridPagination } from "@/components/grid/grid-pagination";
import { GridToolbar } from "@/components/grid/toolbar";
import { DataTable } from "@/components/grid/view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface UnitLogRow {
  id: string;
  date: string;
  location: string;
  description: string;
  qty: string;
  status: "success" | "warning";
  statusLabel: string;
}

const SAMPLE_LOGS: UnitLogRow[] = [
  {
    id: "1",
    date: "۱۴۰۵/۰۲/۰۴",
    location: "بلوک A / طبقه ۳",
    description: "بتن‌ریزی دال سقف سوم",
    qty: "145 m³",
    status: "success",
    statusLabel: "تأیید شده",
  },
  {
    id: "2",
    date: "۱۴۰۵/۰۲/۰۳",
    location: "بلوک B / همکف",
    description: "آرماتوربندی ستون‌های محور C",
    qty: "18.5 ton",
    status: "warning",
    statusLabel: "در انتظار بررسی",
  },
];

const COLUMNS: ColumnDef<UnitLogRow, unknown>[] = [
  { accessorKey: "date", header: "تاریخ" },
  { accessorKey: "location", header: "موقعیت اجرا" },
  { accessorKey: "description", header: "شرح فعالیت" },
  {
    accessorKey: "qty",
    header: "مقدار",
    cell: ({ row }) => <span className="font-mono tabular-nums">{row.original.qty}</span>,
  },
  {
    accessorKey: "statusLabel",
    header: "وضعیت",
    cell: ({ row }) => (
      <Badge variant={row.original.status} label={row.original.statusLabel} />
    ),
  },
];

const meta = {
  title: "Layout/GridControls",
  component: GridToolbar,
  tags: ["autodocs"],
  args: {
    name: "activities",
    searchValue: "",
    onSearchChange: () => {},
  },
} satisfies Meta<typeof GridToolbar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ToolbarAndPagination: Story = {
  render: () => {
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    return (
      <div className="surface-panel space-y-4 p-4">
        <GridToolbar
          name="activities"
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="جستجو در کد یا شرح فعالیت..."
          newLabel="فعالیت جدید"
          onNewClick={() => {}}
          importLabel="ورود از اکسل"
          onImportClick={() => {}}
          exportLabel="خروجی اکسل"
          onExportClick={() => {}}
        />
        <GridPagination
          name="activities"
          pageIndex={page}
          pageSize={20}
          totalCount={86}
          onPageIndexChange={setPage}
        />
      </div>
    );
  },
};

export const MobileDataTableAndEmptyState: Story = {
  render: () => {
    const [showEmpty, setShowEmpty] = useState(false);
    return (
      <div className="mx-auto max-w-[375px] space-y-3 rounded-2xl border-2 border-border bg-background p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            نمای ۳۷۵px از <code>@/components/grid</code>
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setShowEmpty((v) => !v)}
          >
            {showEmpty ? "نمایش ردیف‌ها" : "نمایش حالت خالی"}
          </Button>
        </div>

        <DataTable
          name="story-unit-logs"
          columns={COLUMNS}
          data={showEmpty ? [] : SAMPLE_LOGS}
          totalCount={showEmpty ? 0 : SAMPLE_LOGS.length}
          emptyMessage="هنوز هیچ فعالیت انباری برای این بازه ثبت نشده است."
          searchPlaceholder="جستجو در گزارش‌ها..."
          toolbarRightSlot={
            <div className="flex max-w-full flex-wrap items-center gap-2 [&_button]:max-w-full [&_button]:whitespace-normal">
              <Button type="button" size="sm" className="min-h-10 sm:min-h-8">
                ثبت ورود و خروج مصالح در واحد انبار
              </Button>
            </div>
          }
        />
      </div>
    );
  },
};
