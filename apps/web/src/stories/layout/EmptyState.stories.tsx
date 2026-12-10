import type { Meta, StoryObj } from "@storybook/react-vite";
import { FolderKanban } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AccessDenied,
  EmptyState,
  NotFoundState,
} from "@/components/layout/empty-state";

const meta = {
  title: "Layout/EmptyState",
  component: EmptyState,
  tags: ["autodocs"],
  args: {
    title: "هیچ گزارشی ثبت نشده است",
    description: "برای شروع، اولین گزارش روزانه این پروژه را ایجاد کنید.",
  },
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    icon: <FolderKanban />,
    action: <Button size="sm">ایجاد گزارش جدید</Button>,
  },
};

export const AccessDeniedState: Story = {
  render: () => <AccessDenied />,
};

export const NotFound: Story = {
  render: () => (
    <NotFoundState description="شناسه پروژه یا گزارش درخواستی یافت نشد." />
  ),
};
