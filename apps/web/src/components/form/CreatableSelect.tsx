import * as React from "react";
import { useTranslation } from "react-i18next";
import { Check, ChevronDown, Plus } from "lucide-react";

import { cn } from "@/app/lib/utils";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "./Button";
import { Field, type FieldProps } from "./Field";
import { Input } from "./Input";
import type { SelectOption } from "./Select";

export type CreatableSelectProps = {
  name: string;
  value?: string;
  onChange?: (value: string) => void;
  options: SelectOption[];
  label?: FieldProps["label"];
  helpText?: FieldProps["helpText"];
  error?: FieldProps["error"];
  fieldClassName?: string;
  className?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  addPlaceholder?: string;
  addLabel?: string;
  allowCustom?: boolean;
  onCreateOption?: (
    query: string,
  ) => Promise<SelectOption | string | void> | SelectOption | string | void;
  disabled?: boolean;
  required?: boolean;
  invalid?: boolean;
  ariaDescribedBy?: string;
  onBlur?: () => void;
  id?: string;
  sticky?: FieldProps["sticky"];
  onStickyChange?: FieldProps["onStickyChange"];
  stickyAriaLabel?: FieldProps["stickyAriaLabel"];
};

export function CreatableSelect({
  name,
  value = "",
  onChange,
  options,
  label,
  helpText,
  error,
  fieldClassName,
  className,
  placeholder,
  searchPlaceholder,
  addPlaceholder,
  addLabel,
  allowCustom = true,
  onCreateOption,
  disabled,
  required,
  invalid,
  ariaDescribedBy,
  onBlur,
  id,
  sticky,
  onStickyChange,
  stickyAriaLabel,
}: CreatableSelectProps) {
  const { i18n, t } = useTranslation();
  const dir = i18n.dir();

  const selectId =
    typeof id === "string" && id.trim() ? id.trim() : `select-${name}`;
  const searchInputId = `input-${name}Search`;
  const listboxId = `listbox-${name}`;

  const [open, setOpen] = React.useState(false);
  const [customOptions, setCustomOptions] = React.useState<SelectOption[]>([]);
  const [query, setQuery] = React.useState("");
  const [creating, setCreating] = React.useState(false);
  const [creationError, setCreationError] = React.useState(false);
  const mountedRef = React.useRef(false);
  React.useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const searchRef = React.useRef<HTMLInputElement>(null);

  const allOptions = React.useMemo(() => {
    const byValue = new Map<string, SelectOption>();
    for (const opt of options) {
      byValue.set(opt.value, opt);
    }
    for (const opt of customOptions) {
      if (!byValue.has(opt.value)) {
        byValue.set(opt.value, opt);
      }
    }
    if (value.trim() && !byValue.has(value)) {
      byValue.set(value, { value, label: value });
    }
    return Array.from(byValue.values());
  }, [options, customOptions, value]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredOptions = React.useMemo(() => {
    if (!normalizedQuery) return allOptions;
    return allOptions.filter(
      (opt) =>
        opt.label.toLowerCase().includes(normalizedQuery) ||
        opt.value.toLowerCase().includes(normalizedQuery),
    );
  }, [allOptions, normalizedQuery]);

  const exactMatch = React.useMemo(
    () =>
      allOptions.some(
        (opt) =>
          opt.value.toLowerCase() === normalizedQuery ||
          opt.label.toLowerCase() === normalizedQuery,
      ),
    [allOptions, normalizedQuery],
  );

  const canAddCustom = allowCustom && query.trim() !== "" && !exactMatch;

  const selectedLabel =
    allOptions.find((opt) => opt.value === value)?.label ?? value;

  const selectOption = (next: string) => {
    onChange?.(next);
    setOpen(false);
    setQuery("");
  };

  const commitCustom = async () => {
    const next = query.trim();
    if (!allowCustom || !next || exactMatch || creating) return;
    setCreationError(false);
    if (onCreateOption) {
      setCreating(true);
      try {
        const result = await onCreateOption(next);
        if (!mountedRef.current) return;
        if (result) {
          const opt: SelectOption =
            typeof result === "string"
              ? { value: result, label: result }
              : result;
          setCustomOptions((prev) =>
            prev.some((o) => o.value === opt.value) ? prev : [...prev, opt],
          );
          selectOption(opt.value);
          return;
        }
        setCreationError(true);
      } catch {
        if (mountedRef.current) setCreationError(true);
      } finally {
        if (mountedRef.current) setCreating(false);
      }
      // A server-backed option is not a free-text value. Keep the query and
      // previous selection on failure; never invent an identifier.
      return;
    }
    setCustomOptions((prev) =>
      prev.some((opt) => opt.value === next)
        ? prev
        : [...prev, { value: next, label: next }],
    );
    selectOption(next);
  };

  const isInvalid = Boolean(invalid || error != null);

  return (
    <Field
      name={name}
      label={label}
      helpText={helpText}
      error={error}
      required={required}
      htmlFor={selectId}
      className={fieldClassName}
      sticky={sticky}
      onStickyChange={onStickyChange}
      stickyAriaLabel={stickyAriaLabel}
    >
      {(ids) => {
        const describedBy = [
          helpText != null ? ids.helpId : null,
          error != null ? ids.errorId : null,
          ariaDescribedBy || null,
        ]
          .filter(Boolean)
          .join(" ");

        return (
          <Popover
            open={open}
            onOpenChange={(next) => {
              if (disabled || creating) return;
              setOpen(next);
              if (!next) {
                setQuery("");
                setCreationError(false);
                onBlur?.();
              }
            }}
          >
            <PopoverTrigger asChild>
              <button
                id={selectId}
                type="button"
                role="combobox"
                aria-expanded={open}
                aria-controls={listboxId}
                aria-haspopup="listbox"
                aria-invalid={isInvalid ? true : false}
                aria-describedby={describedBy || undefined}
                aria-required={required || undefined}
                disabled={disabled}
                dir={dir}
                className={cn(
                  "border-input bg-card hover:border-neutral-400 dark:bg-card dark:hover:border-neutral-600 flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-md border px-3 py-2 text-base shadow-xs transition-[color,box-shadow,border-color] outline-none focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:min-h-9 sm:text-sm",
                  "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:bg-danger-50/70 dark:aria-invalid:bg-destructive/15",
                  !value && "text-muted-foreground/75",
                  className,
                )}
              >
              <span className="truncate">
                {value ? selectedLabel : (placeholder ?? "")}
              </span>
              <ChevronDown className="size-4 shrink-0 opacity-50" aria-hidden />
            </button>
          </PopoverTrigger>

          <PopoverContent
            id={`popover-${name}`}
            align="start"
            collisionPadding={12}
            dir={dir}
            className="flex max-h-[min(60dvh,var(--radix-popover-content-available-height))] w-(--radix-popover-trigger-width) min-w-[min(17rem,calc(100vw-1.5rem))] flex-col overflow-hidden p-0"
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              searchRef.current?.focus();
            }}
          >
            <div className="border-b p-2">
              <Input
                ref={searchRef}
                id={searchInputId}
                name={`${name}Search`}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setCreationError(false);
                }}
                placeholder={
                  searchPlaceholder ??
                  addPlaceholder ??
                  t("form.creatableSelect.searchPlaceholder")
                }
                disabled={disabled || creating}
                autoComplete="off"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (creating) return;
                    if (canAddCustom) {
                      void commitCustom();
                      return;
                    }
                    const only = filteredOptions[0];
                    if (
                      filteredOptions.length === 1 &&
                      only &&
                      !only.disabled
                    ) {
                      selectOption(only.value);
                    }
                  }
                }}
              />
            </div>

            <ul
              id={listboxId}
              role="listbox"
              aria-label={typeof label === "string" ? label : name}
              className="max-h-48 overflow-y-auto p-1"
              // Dialog scroll-lock listens on document (bubble). Stop here so
              // the portaled list can still scroll with the mouse wheel.
              onWheel={(e) => e.stopPropagation()}
            >
              {filteredOptions.length === 0 ? (
                <li
                  id={`text-${name}NoResults`}
                  className="text-muted-foreground px-2 py-3 text-center text-sm"
                >
                  {t("form.creatableSelect.noResults")}
                </li>
              ) : (
                filteredOptions.map((opt) => {
                  const selected = opt.value === value;
                  return (
                    <li key={opt.value} role="option" aria-selected={selected}>
                      <button
                        type="button"
                        id={`option-${name}-${opt.value}`}
                        disabled={disabled || creating || opt.disabled}
                        className={cn(
                          "hover:bg-accent hover:text-accent-foreground flex min-h-10 w-full items-center gap-2 rounded-sm px-2.5 py-2 text-sm outline-none disabled:pointer-events-none disabled:opacity-50 sm:min-h-8 sm:px-2 sm:py-1.5",
                          selected && "bg-accent/60",
                        )}
                        onClick={() => selectOption(opt.value)}
                      >
                        <Check
                          className={cn(
                            "size-3.5 shrink-0",
                            selected ? "opacity-100" : "opacity-0",
                          )}
                          aria-hidden
                        />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>

            <div className="border-t p-2">
              {creationError && (
                <p role="alert" className="mb-2 text-sm text-destructive">
                  {t("form.creatableSelect.creationFailed")}
                </p>
              )}
              <Button
                id={`button-${name}AddCustom`}
                type="button"
                size="sm"
                variant="outline"
                disabled={disabled || !canAddCustom || creating}
                onClick={() => void commitCustom()}
                className="w-full justify-start"
              >
                <Plus className="size-3.5" aria-hidden />
                {canAddCustom
                  ? `${addLabel ?? t("form.creatableSelect.add")} “${query.trim()}”`
                  : (addLabel ?? t("form.creatableSelect.add"))}
              </Button>
            </div>
          </PopoverContent>
        </Popover>
        );
      }}
    </Field>
  );
}
