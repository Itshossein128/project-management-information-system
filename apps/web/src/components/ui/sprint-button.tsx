import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { Button as ShadcnButton } from "src/components/ui/button";

const sprintButtonVariants = cva("", {
  variants: {
    variant: {
      primary: "",
      secondary: "",
      ghost: "",
      danger: "",
    },
  },
  defaultVariants: { variant: "primary" },
});

type SprintVariant = NonNullable<VariantProps<typeof sprintButtonVariants>["variant"]>;

const variantMap: Record<SprintVariant, React.ComponentProps<typeof ShadcnButton>["variant"]> = {
  primary: "default",
  secondary: "secondary",
  ghost: "ghost",
  danger: "destructive",
};

export interface SprintButtonProps extends Omit<React.ComponentProps<typeof ShadcnButton>, "variant"> {
  variant?: SprintVariant;
}

/**
 * Backward-compatible alias wrapper around `@/components/ui/button`.
 * Prefer importing `Button` directly with `loading` and `variant` props.
 */
export function SprintButton({
  variant = "primary",
  ...props
}: SprintButtonProps) {
  return <ShadcnButton variant={variantMap[variant]} {...props} />;
}

export { SprintButton as Button };
