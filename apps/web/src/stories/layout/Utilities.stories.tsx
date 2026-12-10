import type { Meta, StoryObj } from "@storybook/react-vite";
import { AppPreferencesBar } from "@/components/AppPreferencesBar";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import SlidingText from "@/components/slidingText/SlidingText";

const meta = {
  title: "Layout/Utilities",
  component: AppPreferencesBar,
  tags: ["autodocs"],
} satisfies Meta<typeof AppPreferencesBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PreferencesAndTour: Story = {
  render: () => (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-card p-4">
        <AppPreferencesBar />
        <ProductTourButton onClick={() => {}} />
      </div>
      <div className="sliding-card-demo max-w-xs rounded-xl border border-border bg-card p-4">
        <p className="mb-1 text-xs text-muted-foreground">SlidingText (hover to scroll):</p>
        <SlidingText
          text="اجرای عملیات خاک‌برداری، نیلینگ و پایدارسازی گود فاز دوم برج میلاد"
          hoverSelector=".sliding-card-demo"
          animationDuration={4}
          className="text-sm font-medium"
        />
      </div>
    </div>
  ),
};
