import type { Meta, StoryObj } from "@storybook/react-vite";
import { Avatar, AvatarFallback, AvatarGroup } from "@/components/ui/avatar";

const meta = {
  title: "UI/Avatar",
  component: Avatar,
  tags: ["autodocs"],
  argTypes: {
    size: { control: "select", options: ["xs", "sm", "md", "lg", "xl"] },
    shape: { control: "select", options: ["architectural", "circle"] },
    tone: { control: "select", options: ["brand", "solid", "safety", "success", "info", "neutral"] },
    status: { control: "select", options: [undefined, "online", "busy", "away", "offline"] },
  },
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ArchitecturalAndSizes: Story = {
  render: () => (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar size="xs" tone="brand"><AvatarFallback>مر</AvatarFallback></Avatar>
        <Avatar size="sm" tone="solid" status="online"><AvatarFallback>حک</AvatarFallback></Avatar>
        <Avatar size="md" tone="safety" status="busy"><AvatarFallback>سع</AvatarFallback></Avatar>
        <Avatar size="lg" tone="success" status="away"><AvatarFallback>ن‌م</AvatarFallback></Avatar>
        <Avatar size="xl" tone="info" status="offline"><AvatarFallback>AR</AvatarFallback></Avatar>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Avatar shape="circle" size="md" tone="solid" status="online">
          <AvatarFallback>V</AvatarFallback>
        </Avatar>
        <AvatarGroup max={4} size="sm">
          <Avatar size="sm" tone="solid"><AvatarFallback>مر</AvatarFallback></Avatar>
          <Avatar size="sm" tone="safety"><AvatarFallback>سع</AvatarFallback></Avatar>
          <Avatar size="sm" tone="success"><AvatarFallback>ن‌م</AvatarFallback></Avatar>
          <Avatar size="sm" tone="info"><AvatarFallback>حک</AvatarFallback></Avatar>
          <Avatar size="sm" tone="brand"><AvatarFallback>ف‌ش</AvatarFallback></Avatar>
          <Avatar size="sm" tone="neutral"><AvatarFallback>ک‌د</AvatarFallback></Avatar>
        </AvatarGroup>
      </div>
    </div>
  ),
};
