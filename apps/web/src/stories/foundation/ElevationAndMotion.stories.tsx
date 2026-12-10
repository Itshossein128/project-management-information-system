import type { Meta, StoryObj } from "@storybook/react-vite";

const SHADOWS = [
  { name: "--shadow-xs", cls: "shadow-[var(--shadow-xs)]", desc: "Subtle button & swatch lift" },
  { name: "--shadow-sm", cls: "shadow-[var(--shadow-sm)]", desc: "Default card elevation (--shadow-card)" },
  { name: "--shadow-md", cls: "shadow-[var(--shadow-md)]", desc: "Date pickers & active interactive cards" },
  { name: "--shadow-lg", cls: "shadow-[var(--shadow-lg)]", desc: "Popovers, dropdowns & hovered cards" },
  { name: "--shadow-xl", cls: "shadow-[var(--shadow-xl)]", desc: "Modals & elevated drawers" },
  { name: "--shadow-glow-sm", cls: "shadow-[var(--shadow-glow-sm)]", desc: "Primary button hover elevation" },
];

const RADII = [
  { name: "--radius-sm", val: "calc(var(--radius) - 4px) ≈ 8px" },
  { name: "--radius-md", val: "calc(var(--radius) - 2px) ≈ 10px" },
  { name: "--radius-lg", val: "var(--radius) = 12px (0.75rem)" },
  { name: "--radius-xl", val: "calc(var(--radius) + 4px) ≈ 16px" },
  { name: "--radius-2xl", val: "calc(var(--radius) + 8px) ≈ 20px" },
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
        <h2 className="text-page-title">Elevation, Radii, Spacing &amp; Motion</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Defined in <code>apps/web/src/design/tokens/effects.css</code>,{" "}
          <code>apps/web/src/app/app.css</code>, and <code>design-system/velora/MASTER.md</code>.
        </p>
      </div>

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
        <h3 className="text-section-title">Surface &amp; Chrome Patterns</h3>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="surface-panel p-5">
            <code className="font-mono text-xs font-semibold">.surface-panel</code>
            <p className="mt-1 text-xs text-muted-foreground">
              Standard card surface with <code>rounded-xl</code>, border, and card shadow.
            </p>
          </div>
          <div className="card-interactive rounded-xl border border-border/80 bg-card p-5 shadow-[var(--shadow-card)]">
            <code className="font-mono text-xs font-semibold">.card-interactive</code>
            <p className="mt-1 text-xs text-muted-foreground">
              Hover to preview <code>-3px</code> lift and brand border highlight.
            </p>
          </div>
          <div className="app-aurora overflow-hidden rounded-xl border border-border/80 p-5">
            <code className="font-mono text-xs font-semibold">.app-aurora</code>
            <p className="mt-1 text-xs text-muted-foreground">
              Subtle brand/accent radial ambient wash for auth &amp; overview shells.
            </p>
          </div>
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
                className="h-3 rounded-xs bg-brand-500"
                style={{ width: `${sp.px * 4}px` }}
              />
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-section-title">Motion &amp; Keyframes</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="animate-fade-in rounded-md bg-brand-100 p-3 text-xs font-medium text-brand-900 dark:bg-brand-900/40 dark:text-brand-100">
              .animate-fade-in
            </div>
            <p className="mt-2 font-mono text-[11px] text-muted-foreground">--duration-slow</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="animate-fade-in-up rounded-md bg-brand-100 p-3 text-xs font-medium text-brand-900 dark:bg-brand-900/40 dark:text-brand-100">
              .animate-fade-in-up
            </div>
            <p className="mt-2 font-mono text-[11px] text-muted-foreground">.page-enter</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="animate-scale-in rounded-md bg-brand-100 p-3 text-xs font-medium text-brand-900 dark:bg-brand-900/40 dark:text-brand-100">
              .animate-scale-in
            </div>
            <p className="mt-2 font-mono text-[11px] text-muted-foreground">--ease-spring</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div
              className="animate-shimmer h-9 rounded-md border border-border/50"
              style={{
                backgroundImage:
                  "linear-gradient(90deg, var(--muted) 0%, var(--card) 50%, var(--muted) 100%)",
                backgroundSize: "200% 100%",
              }}
            />
            <p className="mt-2 font-mono text-[11px] text-muted-foreground">.animate-shimmer</p>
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
