import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/app/lib/utils";

const codeBadgeVariants = cva(
  "inline-flex max-w-full items-center gap-1.5 rounded-md border font-mono tabular-nums tracking-normal transition-colors",
  {
    variants: {
      variant: {
        default:
          "border-border/85 bg-muted/70 text-foreground/90 dark:bg-muted/50",
        brand:
          "border-brand-300/80 bg-brand-50/90 text-brand-800 dark:border-brand-700/70 dark:bg-brand-950/65 dark:text-brand-200",
        safety:
          "border-safety-300/80 bg-safety-50/90 text-safety-800 dark:border-safety-800/75 dark:bg-safety-950/55 dark:text-safety-300",
        outline:
          "border-border bg-card text-muted-foreground",
      },
      size: {
        xs: "px-1.5 py-0.5 text-[11px] leading-4",
        sm: "px-2 py-0.5 text-xs leading-4.5",
        md: "px-2.5 py-1 text-xs leading-5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "sm",
    },
  },
);

export interface CodeBadgeProps
  extends Omit<React.ComponentProps<"span">, "children">,
    VariantProps<typeof codeBadgeVariants> {
  /** Engineering code value (e.g. "PRJ-1404-07", "1.2.4", "REV-03"). */
  code: string;
  /** Optional prefix label shown in the document font (e.g. "کد" or "WBS"). */
  prefix?: string;
  /** Allow one-click copy to clipboard with inline visual confirmation. */
  copyable?: boolean;
  /** Optional raw value copied to clipboard (defaults to `code`). */
  copyValue?: string;
  /** Accessible label for the copy button. */
  copyLabel?: string;
}

/**
 * Architectural monospace code stamp for Project IDs, WBS codes, Contract numbers,
 * Form codes, and Revisions. Always isolates code direction via `dir="ltr"`.
 */
export function CodeBadge({
  code,
  prefix,
  variant = "default",
  size = "sm",
  copyable = false,
  copyValue,
  copyLabel = "Copy code",
  className,
  ...props
}: CodeBadgeProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    void navigator.clipboard?.writeText(copyValue ?? code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  if (copyable) {
    return (
      <span
        data-slot="code-badge"
        className={cn(
          codeBadgeVariants({ variant, size }),
          "pe-1",
          className,
        )}
        {...props}
      >
        {prefix ? (
          <span className="font-sans text-[10px] font-semibold text-muted-foreground">
            {prefix}
          </span>
        ) : null}
        <bdi dir="ltr" className="truncate font-semibold">
          {code}
        </bdi>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copyLabel}
          className="inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-background/80 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {copied ? (
            <Check className="size-3 text-success-600 dark:text-success-400" aria-hidden="true" />
          ) : (
            <Copy className="size-3" aria-hidden="true" />
          )}
        </button>
      </span>
    );
  }

  return (
    <span
      data-slot="code-badge"
      className={cn(codeBadgeVariants({ variant, size }), className)}
      {...props}
    >
      {prefix ? (
        <span className="font-sans text-[10px] font-semibold text-muted-foreground">
          {prefix}
        </span>
      ) : null}
      <bdi dir="ltr" className="truncate font-semibold">
        {code}
      </bdi>
    </span>
  );
}

export { codeBadgeVariants };
