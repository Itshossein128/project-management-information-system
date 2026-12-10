import type { Meta, StoryObj } from "@storybook/react-vite";
import { Field, PasswordInput } from "@/components/form";

const meta = {
  title: "Form/PasswordInput",
  component: PasswordInput,
  tags: ["autodocs"],
} satisfies Meta<typeof PasswordInput>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <div className="max-w-sm">
      <Field name="password" label="رمز عبور" required>
        {() => (
          <PasswordInput
            id="input-password"
            placeholder="••••••••"
            defaultValue="Velora@2026"
          />
        )}
      </Field>
    </div>
  ),
};
