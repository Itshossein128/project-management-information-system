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

export const UnitIcons: Story = {
  render: () => (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {Object.entries(DEPT_VISUAL_META).map(([slug, { Icon, accentClass }]) => (
        <li key={slug} className="velora-surface flex items-center gap-3 p-4">
          <span className={`workspace-symbol ${accentClass}`}>
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <bdi className="font-mono text-sm">{slug}</bdi>
        </li>
      ))}
    </ul>
  ),
};
