import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import {
  DEPT_VISUAL_META,
  SpecialtyUnitsQuickBar,
} from "@/components/department/specialty-units-quick-bar";

const meta = {
  title: "Domain/SpecialtyUnitsQuickBar",
  component: SpecialtyUnitsQuickBar,
  tags: ["autodocs"],
  args: {
    projectId: "demo-project",
    activeSlug: "daily-reports",
  },
} satisfies Meta<typeof SpecialtyUnitsQuickBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DailyReportsActive: Story = {
  render: () => (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
      <SpecialtyUnitsQuickBar projectId="demo-project" activeSlug="daily-reports" />
    </div>
  ),
};

export const Mobile375AutoScroll: Story = {
  render: () => {
    const [slug, setSlug] = useState("warehouse");
    const slugs = [
      "daily-reports",
      "buildings",
      "electrical",
      "mechanical",
      "machinery",
      "warehouse",
      "security",
    ];

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {slugs.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setSlug(item)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                slug === item
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-muted"
              }`}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="mx-auto max-w-[375px] rounded-2xl border-2 border-border bg-card p-3 shadow-sm">
          <p className="mb-2 text-xs text-muted-foreground">
            با تغییر واحد فعال، تب انتخاب‌شده به صورت خودکار در کادر موبایل اسکرول و مرکزچین می‌شود.
          </p>
          <SpecialtyUnitsQuickBar
            projectId="demo-project"
            activeSlug={slug}
            date="2026-04-24"
          />
        </div>
      </div>
    );
  },
};

export const AllUnitsAccentPalette: Story = {
  render: () => {
    const entries = Object.entries(DEPT_VISUAL_META);
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {entries.map(([slug, metaInfo]) => {
          const Icon = metaInfo.Icon;
          return (
            <div
              key={slug}
              className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs"
            >
              <div className={`h-1.5 w-full bg-gradient-to-l ${metaInfo.topBarClass}`} />
              <div className="flex items-center justify-between gap-3 p-4">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex size-10 items-center justify-center rounded-xl border ${metaInfo.accentClass}`}
                  >
                    <Icon className="size-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="font-mono text-xs font-semibold text-foreground">{slug}</p>
                    <p className="text-[11px] text-muted-foreground">DEPT_VISUAL_META</p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${metaInfo.activePillClass}`}
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  فعال
                </span>
              </div>
            </div>
          );
        })}
      </div>
    );
  },
};
