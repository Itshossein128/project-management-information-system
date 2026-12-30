import * as React from "react"
import { Slider as SliderPrimitive } from "radix-ui"

import { cn } from "@/app/lib/utils"

const rangeTones = {
  brand: "bg-primary",
  safety: "bg-safety-500",
  success: "bg-success-600 dark:bg-success-500",
  warning: "bg-warning-500",
  danger: "bg-danger-600 dark:bg-danger-500",
} as const;

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  tone = "brand",
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root> & {
  tone?: keyof typeof rangeTones;
}) {
  const _values = React.useMemo(
    () =>
      Array.isArray(value)
        ? value
        : Array.isArray(defaultValue)
          ? defaultValue
          : [min, max],
    [value, defaultValue, min, max]
  )

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      className={cn(
        "relative flex w-full touch-none items-center select-none data-[disabled]:opacity-50 data-[orientation=vertical]:h-full data-[orientation=vertical]:min-h-44 data-[orientation=vertical]:w-auto data-[orientation=vertical]:flex-col",
        className
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className={cn(
          "relative grow overflow-hidden rounded-full bg-muted shadow-[var(--shadow-inset)] data-[orientation=horizontal]:h-2 data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-2"
        )}
      >
        <SliderPrimitive.Range
          data-slot="slider-range"
          className={cn(
            "absolute data-[orientation=horizontal]:h-full data-[orientation=vertical]:w-full",
            rangeTones[tone]
          )}
        />
      </SliderPrimitive.Track>
      {Array.from({ length: _values.length }, (_, index) => (
        <SliderPrimitive.Thumb
          data-slot="slider-thumb"
          key={index}
          className="block size-4.5 shrink-0 rounded-full border-2 border-primary bg-card shadow-sm ring-ring/35 transition-[box-shadow,transform,border-color] duration-150 hover:scale-105 hover:ring-4 focus-visible:ring-4 focus-visible:outline-hidden active:scale-95 disabled:pointer-events-none disabled:opacity-50"
        />
      ))}
    </SliderPrimitive.Root>
  )
}

export { Slider }
