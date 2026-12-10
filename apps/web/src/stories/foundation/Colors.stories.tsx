import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState } from "react";
import {
  chartColor,
  palette,
  semantic,
  type ChartToken,
  type PaletteScale,
} from "@/design/tokens";

const SCALE_META: Record<
  PaletteScale,
  { title: string; subtitle: string; tailwindPrefix: string }
> = {
  brand: {
    title: "Brand — Steel Slate (Hue 250)",
    subtitle: "Structure, engineering authority, control-room chrome & primary actions",
    tailwindPrefix: "brand",
  },
  accent: {
    title: "Accent — Safety Orange (Hue 45)",
    subtitle: "Construction site PPE signal, high-visibility highlights & CTAs (Tailwind: safety-* / accent)",
    tailwindPrefix: "safety",
  },
  neutral: {
    title: "Neutral — Cool Concrete (Hue 250)",
    subtitle: "Surfaces, borders, muted containers & typography hierarchy",
    tailwindPrefix: "neutral",
  },
  success: {
    title: "Success — Operational Green (Hue 160)",
    subtitle: "On-track progress, approvals & cash inflows",
    tailwindPrefix: "success",
  },
  warning: {
    title: "Warning — Site Caution Amber (Hue 75)",
    subtitle: "Delays, pending review, caution states & near-limit budgets",
    tailwindPrefix: "warning",
  },
  danger: {
    title: "Danger — Safety Red (Hue 25)",
    subtitle: "Critical alerts, overdue items, destructive actions & cash outflows",
    tailwindPrefix: "danger",
  },
  info: {
    title: "Info — Steel Blue (Hue 240)",
    subtitle: "Informational callouts & in-progress indicators",
    tailwindPrefix: "info",
  },
};

function useComputedCssVar(cssVarRef: string): string {
  const [value, setValue] = useState("");
  useEffect(() => {
    const match = cssVarRef.match(/var\((--[^)]+)\)/);
    if (!match) return;
    const update = () => {
      const computed = getComputedStyle(document.documentElement)
        .getPropertyValue(match[1])
        .trim();
      setValue(computed);
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style"],
    });
    return () => observer.disconnect();
  }, [cssVarRef]);
  return value;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1200);
      }}
      className="rounded border border-border/70 bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      title={`Copy ${text}`}
    >
      {copied ? "Copied!" : text}
    </button>
  );
}

function SwatchTile({
  step,
  cssVarRef,
  tailwindClass,
}: {
  step: string;
  cssVarRef: string;
  tailwindClass: string;
}) {
  const computed = useComputedCssVar(cssVarRef);
  const varName = cssVarRef.replace(/^var\(/, "").replace(/\)$/, "");

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-border/80 bg-card shadow-[var(--shadow-xs)]">
      <div
        className="h-14 w-full border-b border-border/50"
        style={{ backgroundColor: cssVarRef }}
      />
      <div className="flex flex-col gap-1 p-2.5">
        <div className="flex items-center justify-between gap-1">
          <span className="text-xs font-semibold text-foreground">{step}</span>
          <CopyButton text={tailwindClass} />
        </div>
        <code className="truncate font-mono text-[10px] text-muted-foreground" title={varName}>
          {varName}
        </code>
        <span className="truncate font-mono text-[10px] text-muted-foreground/80" title={computed}>
          {computed || "—"}
        </span>
      </div>
    </div>
  );
}

function PaletteScalesView() {
  const scales = Object.keys(palette) as PaletteScale[];

  return (
    <div className="space-y-8" dir="ltr">
      <div>
        <h2 className="text-page-title">Velora OKLCH Color Scales</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Source of truth: <code>apps/web/src/design/tokens/palette.css</code> &amp;{" "}
          <code>apps/web/src/design/tokens/colors.ts</code>. Click any utility badge to copy.
        </p>
      </div>

      {scales.map((scale) => {
        const meta = SCALE_META[scale];
        const steps = Object.entries(palette[scale]);
        return (
          <section key={scale} className="space-y-3">
            <div>
              <h3 className="text-section-title">{meta.title}</h3>
              <p className="text-caption">{meta.subtitle}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-11">
              {steps.map(([step, cssVar]) => (
                <SwatchTile
                  key={step}
                  step={step}
                  cssVarRef={cssVar}
                  tailwindClass={`bg-${meta.tailwindPrefix}-${step}`}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

const SEMANTIC_PAIRS: Array<{
  name: string;
  bgVar: string;
  fgVar?: string;
  usage: string;
}> = [
  { name: "background / foreground", bgVar: semantic.background, fgVar: semantic.foreground, usage: "App canvas & primary body text" },
  { name: "card / card-foreground", bgVar: semantic.card, fgVar: semantic.cardForeground, usage: "Elevated surfaces, panels & tables" },
  { name: "popover / popover-foreground", bgVar: semantic.popover, fgVar: semantic.popoverForeground, usage: "Menus, select lists & date pickers" },
  { name: "primary / primary-foreground", bgVar: semantic.primary, fgVar: semantic.primaryForeground, usage: "Primary buttons, focus & active states" },
  { name: "secondary / secondary-foreground", bgVar: semantic.secondary, fgVar: semantic.secondaryForeground, usage: "Soft secondary buttons & subtle chips" },
  { name: "muted / muted-foreground", bgVar: semantic.muted, fgVar: semantic.mutedForeground, usage: "Subtle surfaces, skeletons, table headers & captions" },
  { name: "accent / accent-foreground", bgVar: semantic.accent, fgVar: semantic.accentForeground, usage: "Hover & selected menu/toggle surfaces" },
  { name: "highlight / highlight-foreground", bgVar: semantic.highlight, fgVar: semantic.highlightForeground, usage: "Safety orange attention CTAs & site highlights" },
  { name: "destructive / destructive-foreground", bgVar: semantic.destructive, fgVar: semantic.destructiveForeground, usage: "Critical errors & delete actions" },
  { name: "success / success-foreground", bgVar: semantic.success, fgVar: semantic.successForeground, usage: "On-track KPIs & approvals" },
  { name: "warning / warning-foreground", bgVar: semantic.warning, fgVar: semantic.warningForeground, usage: "Caution banners & pending review" },
  { name: "info / info-foreground", bgVar: semantic.info, fgVar: semantic.infoForeground, usage: "Informational badges & syncing" },
];

const CHROME_TOKENS = [
  { name: "border", cssVar: semantic.border, usage: "Default 1px structural borders" },
  { name: "input", cssVar: semantic.input, usage: "Form field borders" },
  { name: "ring", cssVar: semantic.ring, usage: "Keyboard focus outlines" },
  { name: "overlay", cssVar: semantic.overlay, usage: "Modal & drawer backdrops" },
  { name: "surface", cssVar: semantic.surface, usage: "Page shell background wash" },
  { name: "sidebar", cssVar: "var(--sidebar)", usage: "Navigation sidebar surface" },
  { name: "sidebar-accent", cssVar: "var(--sidebar-accent)", usage: "Active sidebar nav item" },
  { name: "sidebar-border", cssVar: "var(--sidebar-border)", usage: "Sidebar divider" },
];

function SemanticTokensView() {
  return (
    <div className="space-y-8" dir="ltr">
      <div>
        <h2 className="text-page-title">Semantic Tokens (Theme-Aware)</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Toggle Light / Dark theme in the Storybook toolbar to inspect live token adaptation.
        </p>
      </div>

      <section className="space-y-3">
        <h3 className="text-section-title">Surface &amp; Signal Pairs</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SEMANTIC_PAIRS.map((item) => (
            <div
              key={item.name}
              className="overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-xs)]"
            >
              <div
                className="flex items-center justify-between px-4 py-5"
                style={{
                  backgroundColor: item.bgVar,
                  color: item.fgVar ?? "var(--foreground)",
                }}
              >
                <span className="text-sm font-semibold">{item.name}</span>
                <span className="rounded bg-black/10 px-2 py-0.5 font-mono text-[11px] dark:bg-white/10">
                  Aa 123
                </span>
              </div>
              <div className="border-t border-border/70 px-4 py-2.5 text-xs text-muted-foreground">
                {item.usage}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-section-title">Chrome, Border &amp; Sidebar Tokens</h3>
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
          {CHROME_TOKENS.map((item) => (
            <div
              key={item.name}
              className="flex items-center gap-3 rounded-lg border border-border bg-card p-3"
            >
              <div
                className="size-10 shrink-0 rounded-md border border-border/80"
                style={{ backgroundColor: item.cssVar }}
              />
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-semibold text-foreground">
                  --{item.name}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">{item.usage}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

const CHART_TOKENS: Array<{ token: ChartToken; role: string }> = [
  { token: "chart1", role: "Primary series (--chart-1)" },
  { token: "chart2", role: "Secondary / positive series (--chart-2)" },
  { token: "chart3", role: "Accent / highlight series (--chart-3)" },
  { token: "chart4", role: "Info / cumulative series (--chart-4)" },
  { token: "chart5", role: "Warning series (--chart-5)" },
  { token: "brand", role: "chartColor('brand')" },
  { token: "brandStrong", role: "chartColor('brandStrong')" },
  { token: "brandMuted", role: "chartColor('brandMuted')" },
  { token: "success", role: "chartColor('success')" },
  { token: "successStrong", role: "chartColor('successStrong')" },
  { token: "warning", role: "chartColor('warning')" },
  { token: "warningStrong", role: "chartColor('warningStrong')" },
  { token: "danger", role: "chartColor('danger')" },
  { token: "dangerStrong", role: "chartColor('dangerStrong')" },
  { token: "info", role: "chartColor('info')" },
  { token: "accent", role: "chartColor('accent')" },
  { token: "accentStrong", role: "chartColor('accentStrong')" },
  { token: "neutral", role: "chartColor('neutral')" },
  { token: "neutralStrong", role: "chartColor('neutralStrong')" },
];

function ChartColorsView() {
  return (
    <div className="space-y-6" dir="ltr">
      <div>
        <h2 className="text-page-title">Data Visualization Palette</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Resolved via <code>chartColor()</code> and <code>chartPalette()</code> in{" "}
          <code>apps/web/src/design/tokens/chart-colors.ts</code>. Never hardcode hex colors in Recharts.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {CHART_TOKENS.map(({ token, role }) => {
          const resolved = chartColor(token);
          return (
            <div
              key={token}
              className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-[var(--shadow-xs)]"
            >
              <div
                className="size-10 shrink-0 rounded-md border border-border/60"
                style={{ backgroundColor: resolved }}
              />
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-semibold text-foreground">
                  {token}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">{role}</p>
                <p className="truncate font-mono text-[10px] text-muted-foreground/80">
                  {resolved}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const meta: Meta = {
  title: "Foundation/Colors",
  parameters: {
    layout: "padded",
  },
};

export default meta;

export const PaletteScales: StoryObj = {
  render: () => <PaletteScalesView />,
};

export const SemanticTokens: StoryObj = {
  render: () => <SemanticTokensView />,
};

export const ChartColors: StoryObj = {
  render: () => <ChartColorsView />,
};
