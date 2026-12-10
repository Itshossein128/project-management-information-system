import type { Meta, StoryObj } from "@storybook/react-vite";
import { ICONS, type IconName } from "@/components/icons";
import {
  WEATHER_CALENDAR_COLORS,
  WeatherIcon,
} from "@/components/weather/weather-icons";
import type { WeatherCondition } from "@/app/lib/api/daily-reports";

const WEATHER_CONDITIONS: WeatherCondition[] = [
  "clear",
  "cloudy",
  "rainy",
  "stormy",
  "snowy",
];

function IconsGallery() {
  const entries = Object.entries(ICONS) as Array<[IconName, (typeof ICONS)[IconName]]>;

  return (
    <div className="space-y-8" dir="ltr">
      <div>
        <h2 className="text-page-title">Iconography</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Navigation &amp; domain icons from <code>@/components/icons</code> (backed by{" "}
          <code>lucide-react</code>) and custom weather SVGs from{" "}
          <code>@/components/weather/weather-icons</code>.
        </p>
      </div>

      <section className="space-y-3">
        <h3 className="text-section-title">System Icons (ICONS Registry)</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
          {entries.map(([name, Icon]) => (
            <div
              key={name}
              className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card p-4 text-center shadow-[var(--shadow-xs)]"
            >
              <div className="flex size-10 items-center justify-center rounded-lg bg-muted text-foreground">
                <Icon className="size-5" aria-hidden />
              </div>
              <code className="font-mono text-xs font-medium text-foreground">{name}</code>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-section-title">Weather Icons &amp; Calendar Tokens</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {WEATHER_CONDITIONS.map((cond) => (
            <div
              key={cond}
              className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card p-4 text-center"
            >
              <div
                className={`flex size-11 items-center justify-center rounded-lg ${WEATHER_CALENDAR_COLORS[cond]}`}
              >
                <WeatherIcon condition={cond} className="size-5" />
              </div>
              <code className="font-mono text-xs font-medium">{cond}</code>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

const meta: Meta = {
  title: "Foundation/Icons",
  parameters: {
    layout: "padded",
  },
};

export default meta;

export const Registry: StoryObj = {
  render: () => <IconsGallery />,
};
