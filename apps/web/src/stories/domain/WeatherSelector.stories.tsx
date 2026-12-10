import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import type { WeatherCondition } from "@/app/lib/api/daily-reports";
import { WeatherSelector } from "@/components/daily_reports/WeatherSelector";

const meta = {
  title: "Domain/WeatherSelector",
  component: WeatherSelector,
  tags: ["autodocs"],
  args: {
    value: "clear",
    onChange: () => {},
  },
} satisfies Meta<typeof WeatherSelector>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {
  render: () => {
    const [weather, setWeather] = useState<WeatherCondition | null>("clear");
    return (
      <div className="space-y-4">
        <WeatherSelector value={weather} onChange={setWeather} />
        <WeatherSelector value="rainy" onChange={() => {}} disabled />
      </div>
    );
  },
};
