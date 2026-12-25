import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import {
  AlertCircle,
  Check,
  ChevronDown,
  CloudOff,
  ExternalLink,
  Layers,
  MapPin,
  Search,
  X,
} from "lucide-react";
import type { ExecutionLocation } from "@/app/lib/api/execution-locations";
import { PATHS } from "@/app/routeVars";

export interface ExecutionLocationSelectProps {
  id?: string;
  projectId: string | number;
  locations: ExecutionLocation[];
  value: string;
  onChange: (locationId: string, location: ExecutionLocation | null) => void;
  /** Optional fallback display label when editing a row linked to a now-deactivated location */
  selectedFallback?: {
    id: string;
    path: string;
    code?: string | null;
    isInactive?: boolean;
  } | null;
  isLoading?: boolean;
  loadError?: string | null;
  fromCache?: boolean;
  cacheUnavailable?: boolean;
  disabled?: boolean;
  canManageLocations?: boolean;
  onReturnFromManagement?: () => void;
  placeholder?: string;
  ariaInvalid?: boolean;
  ariaDescribedBy?: string;
  className?: string;
}

export function ExecutionLocationSelect({
  id = "select-executionLocation",
  projectId,
  locations,
  value,
  onChange,
  selectedFallback = null,
  isLoading = false,
  loadError = null,
  fromCache = false,
  cacheUnavailable = false,
  disabled = false,
  canManageLocations = false,
  onReturnFromManagement,
  placeholder,
  ariaInvalid = false,
  ariaDescribedBy,
  className = "",
}: ExecutionLocationSelectProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  // Management opens separately so that the report and selected files stay mounted.
  const visitedCatalog = useRef(false);
  useEffect(() => {
    const refresh = () => {
      if (!visitedCatalog.current || document.hidden) return;
      visitedCatalog.current = false;
      onReturnFromManagement?.();
    };
    if (open) refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [open, onReturnFromManagement]);

  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const mouseDownOnTriggerRef = useRef(false);

  const effectiveLocations = useMemo(
    () => (loadError ? [] : locations),
    [loadError, locations],
  );

  const selectedLocation = useMemo(
    () => effectiveLocations.find((loc) => loc.id === value) ?? null,
    [effectiveLocations, value],
  );

  const filteredLocations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return effectiveLocations;
    return effectiveLocations.filter((loc) => {
      const hay = `${loc.name} ${loc.code} ${loc.full_path} ${loc.full_code_path}`.toLowerCase();
      return hay.includes(q);
    });
  }, [effectiveLocations, search]);

  const clampedActiveIndex =
    filteredLocations.length > 0
      ? Math.min(activeIndex, filteredLocations.length - 1)
      : 0;

  useEffect(() => {
    if (!open) return;
    if (search.trim()) {
      setActiveIndex(0);
      return;
    }
    const selectedIdx = filteredLocations.findIndex((loc) => loc.id === value);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
  }, [search, open, filteredLocations, value]);

  useEffect(() => {
    if (!open) return;
    searchInputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const activeEl = optionRefs.current[clampedActiveIndex];
    if (activeEl && typeof activeEl.scrollIntoView === "function") {
      activeEl.scrollIntoView({ block: "nearest" });
    }
  }, [clampedActiveIndex, open, filteredLocations.length]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("pointerdown", handleOutside);
    return () => document.removeEventListener("pointerdown", handleOutside);
  }, [open]);

  const closeAndReturnFocus = () => {
    setOpen(false);
    setSearch("");
    window.requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  };

  const handleSelect = (loc: ExecutionLocation) => {
    onChange(loc.id, loc);
    closeAndReturnFocus();
  };

  const handleClear = () => {
    onChange("", null);
    setSearch("");
    setOpen(false);
    window.requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (
        e.key === "ArrowDown" ||
        e.key === "ArrowUp" ||
        e.key === "Enter" ||
        e.key === " "
      ) {
        e.preventDefault();
        if (!disabled) setOpen(true);
      }
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      closeAndReturnFocus();
    }
  };

  const handlePopoverKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeAndReturnFocus();
    }
  };

  const handlePopoverBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const nextTarget = e.relatedTarget as Node | null;
    if (!nextTarget || popoverRef.current?.contains(nextTarget)) {
      return;
    }
    if (mouseDownOnTriggerRef.current) {
      mouseDownOnTriggerRef.current = false;
      return;
    }
    setOpen(false);
    setSearch("");
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeAndReturnFocus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filteredLocations.length > 0 ? (prev + 1) % filteredLocations.length : 0,
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filteredLocations.length > 0
          ? (prev - 1 + filteredLocations.length) % filteredLocations.length
          : 0,
      );
    } else if (e.key === "Home") {
      if (filteredLocations.length > 0) {
        e.preventDefault();
        setActiveIndex(0);
      }
    } else if (e.key === "End") {
      if (filteredLocations.length > 0) {
        e.preventDefault();
        setActiveIndex(filteredLocations.length - 1);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filteredLocations[clampedActiveIndex]) {
        handleSelect(filteredLocations[clampedActiveIndex]!);
      }
    }
  };

  const displayLabel = selectedLocation
    ? `${selectedLocation.full_path} (${selectedLocation.code})`
    : value && selectedFallback && selectedFallback.id === value
      ? `${selectedFallback.path}${selectedFallback.code ? ` (${selectedFallback.code})` : ""}`
      : "";

  const manageUrl = `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_EXECUTION_LOCATIONS}`;
  const popoverId = `${id}-popover`;
  const listboxId = `${id}-listbox`;
  const loadErrorId = loadError ? `${id}-load-error` : undefined;
  const describedByIds = [ariaDescribedBy, loadErrorId]
    .filter(Boolean)
    .join(" ") || undefined;
  const hasVisibleOptions =
    !isLoading &&
    !loadError &&
    !cacheUnavailable &&
    effectiveLocations.length > 0 &&
    filteredLocations.length > 0;
  const activeOptionId =
    open && hasVisibleOptions && filteredLocations[clampedActiveIndex]
      ? `${id}-option-${clampedActiveIndex}`
      : undefined;

  return (
    <div ref={containerRef} className={`relative min-w-0 w-full ${className}`}>
      <div
        className={`flex min-h-11 w-full min-w-0 items-center rounded-lg border bg-background transition-colors focus-within:ring-2 sm:min-h-10 ${
          ariaInvalid || loadError
            ? "border-destructive focus-within:ring-destructive"
            : "border-input hover:border-foreground/30 focus-within:ring-ring"
        } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
      >
        <button
          ref={triggerRef}
          id={id}
          type="button"
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-controls={popoverId}
          aria-invalid={ariaInvalid || Boolean(loadError)}
          aria-describedby={describedByIds}
          disabled={disabled}
          onMouseDown={() => {
            mouseDownOnTriggerRef.current = true;
          }}
          onClick={() => {
            mouseDownOnTriggerRef.current = false;
            if (!disabled) setOpen((prev) => !prev);
          }}
          onKeyDown={handleTriggerKeyDown}
          className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg px-3 py-2 text-start text-sm focus-visible:outline-none disabled:cursor-not-allowed sm:min-h-10"
        >
          <span className="flex min-w-0 flex-1 items-center gap-2 truncate">
            <MapPin
              className="size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            {displayLabel ? (
              <span className="truncate font-medium text-foreground" dir="auto">
                {displayLabel}
              </span>
            ) : (
              <span className="truncate text-muted-foreground">
                {isLoading
                  ? t("executionLocations.picker.loading", "در حال بارگذاری موقعیت‌ها...")
                  : placeholder ||
                    t(
                      "executionLocations.picker.placeholder",
                      "انتخاب یا جستجوی موقعیت اجرای فعالیت...",
                    )}
              </span>
            )}
          </span>

          <ChevronDown
            className={`size-4 shrink-0 text-muted-foreground transition-transform ${
              open ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </button>

        {value && !disabled ? (
          <button
            id={`${id}-clear`}
            type="button"
            onClick={handleClear}
            aria-label={t("executionLocations.picker.clear", "پاک کردن موقعیت")}
            className="me-1 flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:me-1.5 sm:size-7"
          >
            <X className="size-4 sm:size-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {loadError ? (
        <p
          id={loadErrorId}
          role="alert"
          data-testid="execution-location-load-error"
          className="mt-1 flex items-center gap-1.5 text-xs font-medium text-destructive"
        >
          <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{loadError}</span>
        </p>
      ) : fromCache ? (
        <p
          role="status"
          data-testid="execution-location-cache-status"
          className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground"
        >
          <CloudOff className="size-3 shrink-0" aria-hidden="true" />
          <span>
            {cacheUnavailable
              ? t(
                  "executionLocations.picker.offlineCacheUnavailable",
                  "فهرست موقعیت‌های پروژه در حافظه آفلاین ذخیره نشده است؛ پس از اتصال به شبکه بارگذاری می‌شود.",
                )
              : t(
                  "executionLocations.picker.offlineCached",
                  "نمایش فهرست موقعیت‌ها از حافظه آفلاین ذخیره‌شده.",
                )}
          </span>
        </p>
      ) : null}

      {open ? (
        <div
          ref={popoverRef}
          id={popoverId}
          role="dialog"
          aria-label={t("executionLocations.picker.label", "موقعیت اجرای فعالیت")}
          onKeyDown={handlePopoverKeyDown}
          onBlur={handlePopoverBlur}
          className="absolute z-50 mt-1.5 w-full overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg"
        >
          {/* Search combobox (outside role="listbox" for valid WAI-ARIA) */}
          <div className="border-b border-border p-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                id={`${id}-search`}
                type="search"
                role="combobox"
                aria-expanded={open}
                aria-controls={listboxId}
                aria-autocomplete="list"
                aria-activedescendant={activeOptionId}
                aria-label={t(
                  "executionLocations.picker.searchPlaceholder",
                  "جستجو با نام، کد یا مسیر...",
                )}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder={t(
                  "executionLocations.picker.searchPlaceholder",
                  "جستجو با نام، کد یا مسیر...",
                )}
                className="w-full rounded-md border border-input bg-background py-2 pe-2.5 ps-8 text-base focus:border-primary focus:outline-none sm:py-1.5 sm:text-sm"
              />
            </div>
          </div>

          {/* Options listbox — contains strictly role="option" elements */}
          {hasVisibleOptions ? (
            <div
              id={listboxId}
              role="listbox"
              tabIndex={-1}
              aria-label={t("executionLocations.picker.label", "موقعیت اجرای فعالیت")}
              className="max-h-[min(18rem,45dvh)] overflow-y-auto overscroll-contain p-1"
            >
              {filteredLocations.map((loc, idx) => {
                const isSelected = loc.id === value;
                const isHighlighted = idx === clampedActiveIndex;
                return (
                  <button
                    key={loc.id}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    id={`${id}-option-${idx}`}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={isSelected}
                    data-active={isHighlighted ? "true" : undefined}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelect(loc)}
                    className={`flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-sm transition-colors ${
                      isSelected
                        ? "bg-primary/10 text-primary"
                        : isHighlighted
                          ? "bg-muted text-foreground"
                          : "text-foreground hover:bg-muted/70"
                    }`}
                  >
                    <div
                      className="min-w-0 flex-1 space-y-0.5"
                      style={{
                        paddingInlineStart: search.trim()
                          ? 0
                          : `${loc.depth * 14}px`,
                      }}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                          {loc.code}
                        </span>
                        <span className="truncate font-medium" dir="auto">
                          {loc.name}
                        </span>
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                          <Layers className="size-2.5" aria-hidden="true" />
                          {t(`executionLocations.types.${loc.location_type}`, loc.location_type)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                        {loc.depth > 0 ? (
                          <span className="truncate" dir="auto">
                            {loc.full_path}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    {isSelected ? (
                      <Check
                        className="mt-1 size-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              <div
                id={listboxId}
                role="listbox"
                aria-label={t("executionLocations.picker.label", "موقعیت اجرای فعالیت")}
                className="sr-only"
              />
              <div className="p-1">
                {isLoading ? (
                  <div
                    role="status"
                    className="px-3 py-4 text-center text-xs text-muted-foreground"
                  >
                    {t("executionLocations.picker.loading", "در حال بارگذاری موقعیت‌ها...")}
                  </div>
                ) : loadError ? (
                  <div
                    role="alert"
                    className="flex items-center justify-center gap-1.5 px-3 py-4 text-center text-xs font-medium text-destructive"
                  >
                    <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{loadError}</span>
                  </div>
                ) : cacheUnavailable ? (
                  <div
                    role="status"
                    className="px-3 py-4 text-center text-xs text-muted-foreground"
                  >
                    {t(
                      "executionLocations.picker.offlineCacheUnavailable",
                      "فهرست موقعیت‌های پروژه در حافظه آفلاین ذخیره نشده است؛ پس از اتصال به شبکه بارگذاری می‌شود.",
                    )}
                  </div>
                ) : effectiveLocations.length === 0 ? (
                  <div className="space-y-2 px-3 py-4 text-center text-xs text-muted-foreground">
                    <p>
                      {t(
                        "executionLocations.picker.emptyNoLocations",
                        "هنوز موقعیت اجرای فعالیتی برای این پروژه تعریف نشده است.",
                      )}
                    </p>
                    {canManageLocations ? (
                      <Link
                        to={manageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="execution-location-empty-define-link"
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onClick={() => { visitedCatalog.current = true; closeAndReturnFocus(); }}
                      >
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                        {t(
                          "executionLocations.picker.defineLink",
                          "تعریف موقعیت در بخش کارگاه",
                        )}
                      </Link>
                    ) : null}
                  </div>
                ) : (
                  <div
                    role="status"
                    className="px-3 py-4 text-center text-xs text-muted-foreground"
                  >
                    {t(
                      "executionLocations.picker.noResults",
                      "موقعیتی با این عبارت یافت نشد.",
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {!loadError && effectiveLocations.length > 0 && canManageLocations ? (
            <div className="border-t border-border bg-muted/30 px-3 py-1.5 text-end">
              <Link
                to={manageUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="execution-location-footer-manage-link"
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => { visitedCatalog.current = true; closeAndReturnFocus(); }}
              >
                <ExternalLink className="size-3" aria-hidden="true" />
                {t(
                  "executionLocations.actions.manageLocations",
                  "مدیریت موقعیت‌های اجرای فعالیت",
                )}
              </Link>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
