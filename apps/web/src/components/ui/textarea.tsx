import { fieldStyles } from "@/components/ui/field-styles";
import * as React from "react";

import { cn } from "src/app/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        fieldStyles,
        "min-h-20 w-full resize-y py-2 leading-relaxed disabled:pointer-events-none",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
