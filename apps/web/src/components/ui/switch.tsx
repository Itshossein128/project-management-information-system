import * as React from "react"
import { Switch as SwitchPrimitive } from "radix-ui"

import { cn } from "@/app/lib/utils"

const switchCheckedTones = {
  brand: "data-[state=checked]:bg-primary",
  safety: "data-[state=checked]:bg-safety-500",
  success: "data-[state=checked]:bg-success-600 dark:data-[state=checked]:bg-success-500",
} as const;

function Switch({
  className,
  size = "default",
  tone = "brand",
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root> & {
  size?: "sm" | "default"
  tone?: keyof typeof switchCheckedTones
}) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-size={size}
      className={cn(
        "peer group/switch inline-flex shrink-0 items-center rounded-full border border-transparent shadow-[var(--shadow-inset)] transition-[background-color,box-shadow] duration-150 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/35 disabled:cursor-not-allowed disabled:opacity-50 data-[size=default]:h-5 data-[size=default]:w-9 data-[size=sm]:h-4 data-[size=sm]:w-7 data-[state=unchecked]:bg-input dark:data-[state=unchecked]:bg-input/80",
        switchCheckedTones[tone],
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          "pointer-events-none block rounded-full bg-card shadow-xs ring-0 transition-transform duration-150 group-data-[size=default]/switch:size-4 group-data-[size=sm]/switch:size-3 data-[state=checked]:translate-x-[calc(100%)] rtl:data-[state=checked]:-translate-x-[calc(100%)] data-[state=unchecked]:translate-x-0.5 rtl:data-[state=unchecked]:-translate-x-0.5 dark:data-[state=checked]:bg-primary-foreground dark:data-[state=unchecked]:bg-foreground"
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
