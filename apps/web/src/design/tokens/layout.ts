/**
 * Velora layout, spacing, elevation, radius, and typography tokens (TS references).
 * CSS custom properties in `effects.css`, `typography.css`, and `app.css` remain
 * the single source of truth.
 */

export const spacing = {
  xs: "var(--space-xs)",
  sm: "var(--space-sm)",
  md: "var(--space-md)",
  lg: "var(--space-lg)",
  xl: "var(--space-xl)",
  "2xl": "var(--space-2xl)",
  "3xl": "var(--space-3xl)",
} as const;

export const radius = {
  sm: "var(--radius-sm)",
  md: "var(--radius-md)",
  lg: "var(--radius-lg)",
  xl: "var(--radius-xl)",
  "2xl": "var(--radius-2xl)",
  "3xl": "var(--radius-3xl)",
} as const;

export const elevation = {
  xs: "var(--shadow-xs)",
  sm: "var(--shadow-sm)",
  md: "var(--shadow-md)",
  lg: "var(--shadow-lg)",
  xl: "var(--shadow-xl)",
  card: "var(--shadow-card)",
  cardHover: "var(--shadow-card-hover)",
  inset: "var(--shadow-inset)",
  popover: "var(--shadow-popover)",
  glowSm: "var(--shadow-glow-sm)",
  glow: "var(--shadow-glow)",
} as const;

export const motion = {
  duration: {
    fast: "var(--duration-fast)",
    normal: "var(--duration-normal)",
    slow: "var(--duration-slow)",
  },
  easing: {
    standard: "var(--ease-standard)",
    emphasized: "var(--ease-emphasized)",
    spring: "var(--ease-spring)",
  },
} as const;

export const typography = {
  fontFamily: {
    persian: "var(--font-persian)",
    latin: "var(--font-latin)",
    sans: "var(--font-sans)",
  },
  size: {
    display: "var(--text-display)",
    kpi: "var(--text-kpi)",
    authTitle: "var(--text-auth-title)",
    pageTitle: "var(--text-page-title)",
    pageTitleLg: "var(--text-page-title-lg)",
    sectionTitle: "var(--text-section-title)",
    body: "var(--text-body)",
    table: "var(--text-table)",
    caption: "var(--text-caption)",
    overline: "var(--text-overline)",
    code: "var(--text-code)",
  },
  leading: {
    tight: "var(--leading-tight)",
    normal: "var(--leading-normal)",
    relaxed: "var(--leading-relaxed)",
  },
} as const;

export const zIndex = {
  sticky: "var(--z-sticky)",
  sidebar: "var(--z-sidebar)",
  overlay: "var(--z-overlay)",
  popover: "var(--z-popover)",
  toast: "var(--z-toast)",
} as const;

export type SpacingToken = keyof typeof spacing;
export type RadiusToken = keyof typeof radius;
export type ElevationToken = keyof typeof elevation;
