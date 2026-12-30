import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  Skeleton,
  SkeletonCard,
  SkeletonKpiGrid,
  SkeletonTable,
  SkeletonText,
} from "@/components/ui/skeleton";

const meta = {
  title: "UI/Skeleton",
  component: Skeleton,
  tags: ["autodocs"],
} satisfies Meta<typeof Skeleton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Presets: Story = {
  render: () => (
    <div className="space-y-6">
      <section className="space-y-2">
        <p className="text-xs font-semibold text-muted-foreground">KPI Grid Skeleton</p>
        <SkeletonKpiGrid count={4} />
      </section>
      <section className="grid gap-4 md:grid-cols-2">
        <SkeletonCard />
        <div className="velora-surface p-5">
          <SkeletonText lines={4} />
        </div>
      </section>
      <section className="space-y-2">
        <p className="text-xs font-semibold text-muted-foreground">Table Skeleton</p>
        <SkeletonTable rows={4} columns={4} />
      </section>
    </div>
  ),
};
