import type { Meta, StoryObj } from "@storybook/react-vite";

const SHADOWS = [
  { name: "--shadow-xs", desc: "Subtle button & swatch lift" },
  { name: "--shadow-card", desc: "Default card elevation (.velora-surface)" },
  { name: "--shadow-card-hover", desc: "Hovered interactive card & KPI tile" },
  { name: "--shadow-md", desc: "Elevated panels & date pickers" },
  { name: "--shadow-lg", desc: "Popovers, dropdowns & menus" },
  { name: "--shadow-xl", desc: "Modals & elevated drawers" },
  { name: "--shadow-inset", desc: "Recessed tab tracks, progress rails & sliders" },
];

const RADII = [
  { name: "--radius-sm", val: "calc(var(--radius) - 4px) ≈ 6px" },
  { name: "--radius-md", val: "calc(var(--radius) - 2px) ≈ 8px" },
  { name: "--radius-lg", val: "var(--radius) = 10px (0.625rem)" },
  { name: "--radius-xl", val: "calc(var(--radius) + 4px) ≈ 14px" },
  { name: "--radius-2xl", val: "calc(var(--radius) + 8px) ≈ 18px" },
];

const SPACING = [
  { token: "--space-xs", value: "2px", px: 2 },
  { token: "--space-sm", value: "4px", px: 4 },
  { token: "--space-md", value: "8px", px: 8 },
  { token: "--space-lg", value: "12px", px: 12 },
  { token: "--space-xl", value: "16px", px: 16 },
  { token: "--space-2xl", value: "24px", px: 24 },
  { token: "--space-3xl", value: "32px", px: 32 },
];

function ElevationAndMotionView() {
  return (
    <div className="space-y-10" dir="ltr">
      <div>
        <h2 className="text-page-title">Elevation, Radii, Architectural Motifs &amp; Motion</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Defined in <code>apps/web/src/design/tokens/effects.css</code>,{" "}
          <code>apps/web/src/app/app.css</code>, and <code>design-system/velora/MASTER.md</code>.
        </p>
      </div>

      <section className="space-y-3">
        <h3 className="text-section-title">Signature Architectural Motifs</h3>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="velora-surface relative overflow-hidden p-5 pt-6">
            <span aria-hidden="true" className="velora-structural-rule absolute inset-x-0 top-0" />
            <code className="font-mono text-xs font-semibold">.velora-structural-rule</code>
            <p className="mt-1 text-xs text-muted-foreground">
              3px two-tone steel-slate + safety-orange datum rule used on Auth cards, Modals, Drawers, and Blueprint panels.
            </p>
          </div>
          <div className="velora-surface relative overflow-hidden p-5">
            <span
              aria-hidden="true"
              className="velora-drafting-grid pointer-events-none absolute inset-0 opacity-80 [mask-image:radial-gradient(ellipse_75%_75%_at_50%_50%,black_30%,transparent_100%)]"
            />
            <div className="relative">
              <code className="font-mono text-xs font-semibold">.velora-drafting-grid</code>
              <p className="mt-1 text-xs text-muted-foreground">
                Engineering drafting-sheet dot matrix for Empty States, Auth elevations, and Blueprint headers.
              </p>
            </div>
          </div>
          <div className="velora-surface relative overflow-hidden p-5">
            <span
              aria-hidden="true"
              className="velora-blueprint-grid pointer-events-none absolute inset-0 opacity-80"
            />
            <div className="relative">
              <code className="font-mono text-xs font-semibold">.velora-blueprint-grid</code>
              <p className="mt-1 text-xs text-muted-foreground">
                Fine 24px orthogonal technical grid for structural diagrams and control-room canvases.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-section-title">Elevation Shadows</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SHADOWS.map((s) => (
            <div
              key={s.name}
              className="rounded-xl border border-border/80 bg-card p-5"
              style={{ boxShadow: `var(${s.name})` }}
            >
              <code className="font-mono text-xs font-semibold text-foreground">{s.name}</code>
              <p className="mt-1 text-xs text-muted-foreground">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-section-title">Border Radii</h3>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {RADII.map((r) => (
            <div key={r.name} className="rounded-xl border border-border bg-card p-4 text-center">
              <div
                className="mx-auto mb-3 size-14 border-2 border-primary bg-primary/10"
                style={{ borderRadius: `var(${r.name})` }}
              />
              <code className="block font-mono text-xs font-semibold">{r.name}</code>
              <span className="text-[11px] text-muted-foreground">{r.val}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-section-title">Spacing Scale (Dense Dashboard)</h3>
        <div className="space-y-2 rounded-xl border border-border bg-card p-5">
          {SPACING.map((sp) => (
            <div key={sp.token} className="flex items-center gap-4">
              <code className="w-28 shrink-0 font-mono text-xs font-semibold">{sp.token}</code>
              <span className="w-12 shrink-0 font-mono text-xs text-muted-foreground">{sp.value}</span>
              <div
                className="h-3 rounded-xs bg-brand-600 dark:bg-brand-400"
                style={{ width: `${sp.px * 4}px` }}
              />
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-section-title">Motion &amp; Keyframes (Reduced-Motion Safe)</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="animate-fade-in rounded-md bg-brand-100 p-3 text-xs font-medium text-brand-900 dark:bg-brand-900/40 dark:text-brand-100">
              .animate-fade-in
            </div>
            <p className="mt-2 font-mono text-[11px] text-muted-foreground">--duration-slow (300ms)</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="animate-fade-in-up rounded-md bg-brand-100 p-3 text-xs font-medium text-brand-900 dark:bg-brand-900/40 dark:text-brand-100">
              .animate-fade-in-up
            </div>
            <p className="mt-2 font-mono text-[11px] text-muted-foreground">--ease-emphasized</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="animate-scale-in rounded-md bg-brand-100 p-3 text-xs font-medium text-brand-900 dark:bg-brand-900/40 dark:text-brand-100">
              .animate-scale-in
            </div>
            <p className="mt-2 font-mono text-[11px] text-muted-foreground">--ease-spring</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="velora-skeleton h-9 rounded-md border border-border/50" />
            <p className="mt-2 font-mono text-[11px] text-muted-foreground">.velora-skeleton</p>
          </div>
        </div>
      </section>
    </div>
  );
}

const meta: Meta = {
  title: "Foundation/Elevation & Motion",
  parameters: {
    layout: "padded",
  },
};

export default meta;

export const Overview: StoryObj = {
  render: () => <ElevationAndMotionView />,
};
