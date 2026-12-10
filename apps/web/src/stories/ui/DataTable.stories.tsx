import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/ui/data-table";

interface ProjectRow {
  id: string;
  code: string;
  name: string;
  progress: string;
  status: "active" | "pending_approval" | "draft";
}

const COLUMNS: Column<ProjectRow>[] = [
  { key: "code", label: "کد پروژه" },
  { key: "name", label: "عنوان پروژه" },
  { key: "progress", label: "پیشرفت فیزیکی" },
  {
    key: "status",
    label: "وضعیت",
    render: (row) => (
      <Badge
        variant={
          row.status === "active"
            ? "success"
            : row.status === "pending_approval"
              ? "warning"
              : "neutral"
        }
        label={
          row.status === "active"
            ? "فعال"
            : row.status === "pending_approval"
              ? "در انتظار تصویب"
              : "پیش‌نویس"
        }
      />
    ),
  },
];

const DATA: ProjectRow[] = [
  { id: "1", code: "PRJ-01", name: "مجتمع تجاری آفتاب", progress: "۷۴.۲٪", status: "active" },
  { id: "2", code: "PRJ-02", name: "پل تقاطع غیرهم‌سطح شرق", progress: "۳۸.۵٪", status: "pending_approval" },
  { id: "3", code: "PRJ-03", name: "تصفیه‌خانه صنعتی شماره ۲", progress: "۱۲.۰٪", status: "draft" },
];

const meta = {
  title: "UI/DataTable",
  component: DataTable<ProjectRow>,
  tags: ["autodocs"],
  args: {
    columns: COLUMNS,
    data: DATA,
    rowKey: (row) => row.id,
    loading: false,
  },
} satisfies Meta<typeof DataTable<ProjectRow>>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {};

export const Loading: Story = {
  args: {
    loading: true,
    data: [],
  },
};

export const Empty: Story = {
  args: {
    loading: false,
    data: [],
    emptyMessage: "هیچ پروژه‌ای با فیلتر انتخابی یافت نشد.",
  },
};
