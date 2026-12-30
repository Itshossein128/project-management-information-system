import "../src/app/app.css";
import i18n from "../src/app/lib/i18n";

import type { Decorator, Preview } from "@storybook/react-vite";
import { DocsContainer, type DocsContainerProps } from "@storybook/addon-docs/blocks";
import { withThemeByClassName } from "@storybook/addon-themes";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Direction } from "radix-ui";
import { useEffect, useState, type PropsWithChildren } from "react";
import { MemoryRouter } from "react-router";
import { themes } from "storybook/theming";
import { ToastProvider } from "../src/components/ui/toast";
import { TooltipProvider } from "../src/components/ui/tooltip";
import { useLanguageStore } from "../src/app/store/languageStore";
import { useThemeStore } from "../src/app/store/themeStore";

function VeloraDocsContainer({
  children,
  context,
}: PropsWithChildren<DocsContainerProps>) {
  const [themeMode, setThemeMode] = useState<"light" | "dark">(() => {
    const g = (context as unknown as { store?: { userGlobals?: { globals?: { theme?: string } } } })
      ?.store?.userGlobals?.globals?.theme;
    return g === "dark" ? "dark" : "light";
  });

  useEffect(() => {
    const channel = context.channel;
    const onGlobals = ({ globals }: { globals?: { theme?: string } }) => {
      setThemeMode(globals?.theme === "dark" ? "dark" : "light");
    };
    channel?.on("globalsUpdated", onGlobals);
    return () => {
      channel?.off("globalsUpdated", onGlobals);
    };
  }, [context.channel]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", themeMode === "dark");
    document.documentElement.style.colorScheme = themeMode;
  }, [themeMode]);

  return (
    <DocsContainer
      context={context}
      theme={themeMode === "dark" ? themes.dark : themes.light}
    >
      {children}
    </DocsContainer>
  );
}

const withVeloraContext: Decorator = (Story, context) => {
  const locale = (context.globals.locale as "fa" | "en" | undefined) ?? "fa";
  const theme = (context.globals.theme as "light" | "dark" | undefined) ?? "light";
  const dir = locale === "fa" ? "rtl" : "ltr";

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: false, refetchOnWindowFocus: false },
        },
      }),
  );

  useEffect(() => {
    document.documentElement.setAttribute("lang", locale);
    document.documentElement.setAttribute("dir", dir);
    if (i18n.language !== locale) {
      void i18n.changeLanguage(locale);
    }
    if (useLanguageStore.getState().language !== locale) {
      useLanguageStore.setState({ language: locale });
    }
  }, [locale, dir]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme;
    if (useThemeStore.getState().theme !== theme) {
      useThemeStore.setState({ theme });
    }
  }, [theme]);

  return (
    <Direction.DirectionProvider dir={dir}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <TooltipProvider>
            <ToastProvider>
              <div
                dir={dir}
                lang={locale}
                className="bg-background text-foreground font-sans antialiased"
              >
                <Story />
              </div>
            </ToastProvider>
          </TooltipProvider>
        </MemoryRouter>
      </QueryClientProvider>
    </Direction.DirectionProvider>
  );
};

const preview: Preview = {
  globalTypes: {
    locale: {
      description: "Active UI language & text direction",
      toolbar: {
        title: "Language",
        icon: "globe",
        items: [
          { value: "fa", right: "RTL", title: "فارسی (Persian)" },
          { value: "en", right: "LTR", title: "English" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: {
    locale: "fa",
    theme: "light",
  },
  decorators: [
    withThemeByClassName({
      themes: {
        light: "",
        dark: "dark",
      },
      defaultTheme: "light",
      parentSelector: "html",
    }),
    withVeloraContext,
  ],
  parameters: {
    layout: "padded",
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    backgrounds: { disable: true },
    viewport: {
      options: {
        mobile375: {
          name: "Mobile Primary (375×812)",
          styles: { width: "375px", height: "812px" },
          type: "mobile",
        },
        mobile390: {
          name: "Mobile Large (390×844)",
          styles: { width: "390px", height: "844px" },
          type: "mobile",
        },
        tablet768: {
          name: "Tablet (768×1024)",
          styles: { width: "768px", height: "1024px" },
          type: "tablet",
        },
        desktop1280: {
          name: "Desktop (1280×800)",
          styles: { width: "1280px", height: "800px" },
          type: "desktop",
        },
      },
    },
    docs: {
      container: VeloraDocsContainer,
      toc: true,
    },
    options: {
      storySort: {
        order: [
          "Foundation",
          [
            "Overview",
            "Control Room Showcase",
            "Mobile & Responsive Patterns",
            "Colors",
            "Typography",
            "Elevation & Motion",
            "Icons",
          ],
          "UI",
          "Form",
          "Layout",
          "Charts",
          "Domain",
          "*",
        ],
      },
    },
  },
};

export default preview;
