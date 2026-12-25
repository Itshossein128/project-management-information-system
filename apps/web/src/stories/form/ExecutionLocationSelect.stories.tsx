import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import type { ExecutionLocation } from "@/app/lib/api/execution-locations";
import { ExecutionLocationSelect } from "@/components/form/ExecutionLocationSelect";

const MOCK_LOCATIONS: ExecutionLocation[] = [
  {
    id: "parcel-1",
    project: "proj-1",
    parent: null,
    code: "P-01",
    name: "قطعه ۱ — برج اصلی",
    location_type: "parcel",
    grid_axis: "",
    elevation: "",
    description: "",
    sort_order: 1,
    is_active: true,
    is_effectively_active: true,
    depth: 0,
    full_path: "قطعه ۱ — برج اصلی",
    full_code_path: "P-01",
    spatial_breakdown: { parcel: "P-01", block: null, floor: null, zone: null },
    children_count: 2,
    usage_count: 14,
    created_at: "2026-01-01T08:00:00Z",
    updated_at: "2026-01-01T08:00:00Z",
  },
  {
    id: "block-a",
    project: "proj-1",
    parent: "parcel-1",
    code: "BLK-A",
    name: "بلوک A",
    location_type: "block",
    grid_axis: "A1-D4",
    elevation: "+0.00",
    description: "",
    sort_order: 1,
    is_active: true,
    is_effectively_active: true,
    depth: 1,
    full_path: "قطعه ۱ — برج اصلی / بلوک A",
    full_code_path: "P-01/BLK-A",
    spatial_breakdown: { parcel: "P-01", block: "BLK-A", floor: null, zone: null },
    children_count: 2,
    usage_count: 9,
    created_at: "2026-01-01T08:00:00Z",
    updated_at: "2026-01-01T08:00:00Z",
  },
  {
    id: "floor-1",
    project: "proj-1",
    parent: "block-a",
    code: "FL-01",
    name: "طبقه اول",
    location_type: "floor",
    grid_axis: "A1-B2",
    elevation: "+3.50",
    description: "",
    sort_order: 1,
    is_active: true,
    is_effectively_active: true,
    depth: 2,
    full_path: "قطعه ۱ — برج اصلی / بلوک A / طبقه اول",
    full_code_path: "P-01/BLK-A/FL-01",
    spatial_breakdown: { parcel: "P-01", block: "BLK-A", floor: "FL-01", zone: null },
    children_count: 1,
    usage_count: 5,
    created_at: "2026-01-01T08:00:00Z",
    updated_at: "2026-01-01T08:00:00Z",
  },
  {
    id: "unit-101",
    project: "proj-1",
    parent: "floor-1",
    code: "U-101",
    name: "واحد ۱۰۱ (شرقی)",
    location_type: "unit",
    grid_axis: "A1-A2",
    elevation: "+3.50",
    description: "",
    sort_order: 1,
    is_active: true,
    is_effectively_active: true,
    depth: 3,
    full_path: "قطعه ۱ — برج اصلی / بلوک A / طبقه اول / واحد ۱۰۱ (شرقی)",
    full_code_path: "P-01/BLK-A/FL-01/U-101",
    spatial_breakdown: { parcel: "P-01", block: "BLK-A", floor: "FL-01", zone: null },
    children_count: 0,
    usage_count: 2,
    created_at: "2026-01-01T08:00:00Z",
    updated_at: "2026-01-01T08:00:00Z",
  },
  {
    id: "outdoor-yard",
    project: "proj-1",
    parent: null,
    code: "OUT-01",
    name: "محوطه و رمپ ورودی کارگاه",
    location_type: "outdoor",
    grid_axis: "",
    elevation: "-0.50",
    description: "",
    sort_order: 2,
    is_active: true,
    is_effectively_active: true,
    depth: 0,
    full_path: "محوطه و رمپ ورودی کارگاه",
    full_code_path: "OUT-01",
    spatial_breakdown: { parcel: null, block: null, floor: null, zone: "OUT-01" },
    children_count: 0,
    usage_count: 3,
    created_at: "2026-01-01T08:00:00Z",
    updated_at: "2026-01-01T08:00:00Z",
  },
];

const meta = {
  title: "Form/ExecutionLocationSelect",
  component: ExecutionLocationSelect,
  tags: ["autodocs"],
  args: {
    projectId: "proj-1",
    locations: MOCK_LOCATIONS,
    value: "",
    onChange: () => {},
    canManageLocations: true,
  },
} satisfies Meta<typeof ExecutionLocationSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {
  render: (args) => {
    const [value, setValue] = useState("floor-1");
    return (
      <div className="max-w-md pb-56">
        <ExecutionLocationSelect
          {...args}
          value={value}
          onChange={(id) => setValue(id)}
        />
      </div>
    );
  },
};

export const EmptyWithManageLink: Story = {
  render: (args) => {
    const [value, setValue] = useState("");
    return (
      <div className="max-w-md pb-40">
        <ExecutionLocationSelect
          {...args}
          locations={[]}
          value={value}
          onChange={(id) => setValue(id)}
          canManageLocations
        />
      </div>
    );
  },
};

export const OfflineCached: Story = {
  render: (args) => {
    const [value, setValue] = useState("unit-101");
    return (
      <div className="max-w-md pb-56">
        <ExecutionLocationSelect
          {...args}
          value={value}
          onChange={(id) => setValue(id)}
          fromCache
        />
      </div>
    );
  },
};

export const Mobile375Container: Story = {
  render: (args) => {
    const [value, setValue] = useState("unit-101");
    return (
      <div className="mx-auto max-w-[343px] overflow-x-clip rounded-2xl border border-border bg-card p-3.5 pb-64 shadow-xs">
        <p className="mb-2 text-xs text-muted-foreground">
          نمای موبایل (۳۷۵px) با ارتفاع لمسی ۴۴px و جستجوی ضدزوم iOS (`text-base sm:text-sm`)
        </p>
        <ExecutionLocationSelect
          {...args}
          id="story-mobile-exec-loc"
          value={value}
          onChange={(id) => setValue(id)}
        />
      </div>
    );
  },
};
