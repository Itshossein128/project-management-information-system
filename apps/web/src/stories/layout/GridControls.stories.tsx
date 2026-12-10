import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { GridPagination } from "@/components/grid/grid-pagination";
import { GridToolbar } from "@/components/grid/toolbar";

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
