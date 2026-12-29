/** Shared field chrome. Callers can override sizing for table cells and filters. */
export const fieldStyles = [
  "min-w-0 rounded-md border border-input bg-card px-3 text-base shadow-2xs sm:text-sm",
  "placeholder:text-muted-foreground/80 selection:bg-primary selection:text-primary-foreground",
  "outline-none transition-[border-color,box-shadow] duration-150 hover:border-brand-400/80 dark:hover:border-brand-400/50",
  "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25",
  "aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/20",
  "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-65",
];
