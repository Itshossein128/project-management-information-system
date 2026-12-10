import type { StorybookConfig } from "@storybook/react-vite";
import remarkGfm from "remark-gfm";
import type { PluginOption } from "vite";

function filterStorybookPlugins(plugins: PluginOption[] | undefined): PluginOption[] {
  if (!plugins) return [];
  return plugins
    .map((plugin): PluginOption | null => {
      if (!plugin) return null;
      if (Array.isArray(plugin)) {
        const nested = filterStorybookPlugins(plugin);
        return nested.length > 0 ? nested : null;
      }
      if (typeof plugin === "object" && "name" in plugin && typeof plugin.name === "string") {
        if (
          plugin.name.startsWith("react-router") ||
          plugin.name.startsWith("vite-plugin-pwa")
        ) {
          return null;
        }
      }
      return plugin;
    })
    .filter((p): p is PluginOption => p !== null);
}

const config: StorybookConfig = {
  stories: [
    "../src/stories/**/*.mdx",
    "../src/stories/**/*.stories.@(ts|tsx)",
  ],
  addons: [
    {
      name: "@storybook/addon-docs",
      options: {
        mdxPluginOptions: {
          mdxCompileOptions: {
            remarkPlugins: [remarkGfm],
          },
        },
      },
    },
    "@storybook/addon-themes",
    "@storybook/addon-a11y",
  ],
  framework: {
    name: "@storybook/react-vite",
    options: {},
  },
  core: {
    disableTelemetry: true,
  },
  typescript: {
    reactDocgen: "react-docgen-typescript",
  },
  async viteFinal(viteConfig) {
    return {
      ...viteConfig,
      plugins: filterStorybookPlugins(viteConfig.plugins),
    };
  },
};

export default config;
