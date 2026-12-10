import { addons } from "storybook/manager-api";
import { create } from "storybook/theming";

const veloraTheme = create({
  base: "light",
  brandTitle: "Velora Design System",
  brandTarget: "_self",
  colorPrimary: "#334155",
  colorSecondary: "#ea580c",
  appBg: "#f8fafc",
  appContentBg: "#ffffff",
  appBorderColor: "#e2e8f0",
  appBorderRadius: 10,
  fontBase: '"Inter", "Vazirmatn", system-ui, sans-serif',
  barSelectedColor: "#ea580c",
  barHoverColor: "#334155",
});

addons.setConfig({
  theme: veloraTheme,
});
