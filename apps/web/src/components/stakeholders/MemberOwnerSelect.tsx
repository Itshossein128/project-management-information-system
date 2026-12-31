import { useId, useMemo, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, Check, ChevronsUpDown, Search, UserX, X } from "lucide-react";
import type { ProjectMember } from "@/app/lib/api/members";
import { isRTL } from "@/app/lib/i18n";
import { cn } from "@/app/lib/utils";
import { Field } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fieldStyles } from "@/components/ui/field-styles";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { normalizeRoleClientKey } from "./stakeholder-roles";

export interface MemberOwnerSelectProps {
  members: ProjectMember[];
  value: string;
  onChange: (userId: string) => void;
  historicalOwnerName?: string | null;
  historicalOwnerActive?: boolean | null;
  disabled?: boolean;
  error?: string;
  loading?: boolean;
  loadError?: boolean;
  onRetryLoad?: () => void;
  triggerRef?: RefObject<HTMLButtonElement | null>;
  testIdPrefix?: string;
}

export function MemberOwnerSelect({
  members,
  value,
  onChange,
  historicalOwnerName,
  historicalOwnerActive,
  disabled,
  error,
  loading,
  loadError,
  onRetryLoad,
  triggerRef,
  testIdPrefix = "stakeholder-owner",
}: MemberOwnerSelectProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const triggerId = useId();
  const listboxId = useId();

  const activeMembers = useMemo(
    () =>
      members
        .filter((m) => m.status === "active" && Boolean(m.user_id))
        .map((m) => ({
          userId: String(m.user_id),
          label: (m.full_name || "").trim() || t("stakeholderRegister.unassigned", "تعیین نشده"),
        }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [members, t],
  );

  const selectedActive = useMemo(
    () => activeMembers.find((m) => m.userId === value),
    [activeMembers, value],
  );

  const isHistoricalInactive = Boolean(value && !selectedActive);

  const filtered = useMemo(() => {
    const q = normalizeRoleClientKey(search);
    if (!q) return activeMembers;
    return activeMembers.filter((m) => normalizeRoleClientKey(m.label).includes(q));
  }, [activeMembers, search]);

  const displayLabel = selectedActive
    ? selectedActive.label
    : isHistoricalInactive
      ? (historicalOwnerName || t("stakeholderRegister.unassigned", "تعیین نشده"))
      : "";

  return (
    <Field
      name="relationship_owner"
      label={t("stakeholderRegister.relationshipOwner", "مسئول رابطه")}
      htmlFor={triggerId}
      error={error}
    >
      {({ errorId }) => (
        <div className="space-y-1.5">
          <Popover
            open={open}
            onOpenChange={(next) => {
              setOpen(next);
              if (!next) setSearch("");
            }}
          >
            <div className="flex items-center gap-1.5">
              <PopoverTrigger asChild>
                <button
                  ref={triggerRef}
                  id={triggerId}
                  type="button"
                  role="combobox"
                  aria-expanded={open}
                  aria-controls={listboxId}
                  aria-invalid={Boolean(error) || undefined}
                  aria-describedby={error ? errorId : undefined}
                  disabled={disabled}
                  data-testid={`${testIdPrefix}-select`}
                  className={cn(
                    fieldStyles,
                    "flex h-9 max-sm:h-11 w-full flex-1 items-center justify-between gap-2 text-start text-foreground hover:bg-muted/30",
                    error && "border-destructive",
                  )}
                >
                  <span className={cn("truncate", !displayLabel && "text-muted-foreground")}>
                    {displayLabel || t("stakeholderRegister.ownerSelectPlaceholder", "انتخاب از اعضای فعال پروژه")}
                  </span>
                  <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </PopoverTrigger>
              {value && !disabled ? (
                <button
                  type="button"
                  aria-label={t("stakeholderRegister.ownerClear", "بدون مسئول (رفع انتساب)")}
                  title={t("stakeholderRegister.ownerClear", "بدون مسئول (رفع انتساب)")}
                  data-testid={`${testIdPrefix}-clear-inline`}
                  onClick={() => onChange("")}
                  className={cn(
                    fieldStyles,
                    "inline-flex size-9 max-sm:size-11 shrink-0 items-center justify-center p-0 text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <PopoverContent
              dir={isRTL() ? "rtl" : "ltr"}
              align={isRTL() ? "end" : "start"}
              className="w-[var(--radix-popover-trigger-width)] min-w-64 p-2"
            >
              <div className="relative mb-2">
                <Search
                  className="pointer-events-none absolute top-1/2 start-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("stakeholderRegister.ownerSearchPlaceholder", "جست‌وجوی عضو فعال پروژه…")}
                  data-testid={`${testIdPrefix}-search`}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="ps-8"
                />
              </div>
              <ul
                id={listboxId}
                role="listbox"
                aria-label={t("stakeholderRegister.relationshipOwner", "مسئول رابطه")}
                className="max-h-56 space-y-0.5 overflow-y-auto"
              >
                <li>
                  <button
                    type="button"
                    role="option"
                    aria-selected={!value}
                    data-testid={`${testIdPrefix}-clear`}
                    onClick={() => {
                      onChange("");
                      setOpen(false);
                    }}
                    className={cn(
                      "flex min-h-9 w-full items-center justify-between rounded-md px-2.5 py-1.5 text-start text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                      !value && "bg-muted font-medium",
                    )}
                  >
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <UserX className="size-3.5" aria-hidden="true" />
                      {t("stakeholderRegister.ownerClear", "بدون مسئول (رفع انتساب)")}
                    </span>
                    {!value ? <Check className="size-4 text-primary" aria-hidden="true" /> : null}
                  </button>
                </li>
                {filtered.map((member) => {
                  const selected = member.userId === value;
                  return (
                    <li key={member.userId}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={selected}
                        data-testid={`${testIdPrefix}-option-${member.userId}`}
                        onClick={() => {
                          onChange(member.userId);
                          setOpen(false);
                        }}
                        className={cn(
                          "flex min-h-9 w-full items-center justify-between rounded-md px-2.5 py-1.5 text-start text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                          selected && "bg-primary/10 font-medium text-primary",
                        )}
                      >
                        <span className="truncate">{member.label}</span>
                        {selected ? <Check className="size-4 shrink-0" aria-hidden="true" /> : null}
                      </button>
                    </li>
                  );
                })}
                {loadError ? (
                  <li className="space-y-2 px-2.5 py-2.5 text-center text-xs text-destructive">
                    <p>{t("stakeholderRegister.membersLoadError", "بارگذاری فهرست اعضای فعال پروژه ناموفق بود.")}</p>
                    {onRetryLoad ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={onRetryLoad}
                      >
                        {t("common.retry", "تلاش مجدد")}
                      </Button>
                    ) : null}
                  </li>
                ) : loading && activeMembers.length === 0 ? (
                  <li className="px-2.5 py-3 text-center text-xs text-muted-foreground">
                    {t("common.loading", "در حال بارگذاری…")}
                  </li>
                ) : filtered.length === 0 ? (
                  <li className="px-2.5 py-3 text-center text-xs text-muted-foreground">
                    {t("stakeholderRegister.ownerNoMatches", "عضو فعالی با این نام یافت نشد.")}
                  </li>
                ) : null}
              </ul>
            </PopoverContent>
          </Popover>

          {loadError ? (
            <div
              role="alert"
              data-testid={`${testIdPrefix}-load-error`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-2.5 py-1.5 text-xs text-destructive"
            >
              <span className="flex items-center gap-1.5">
                <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {t("stakeholderRegister.membersLoadError", "بارگذاری فهرست اعضای فعال پروژه ناموفق بود.")}
                </span>
              </span>
              {onRetryLoad ? (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  data-testid={`${testIdPrefix}-retry`}
                  onClick={onRetryLoad}
                >
                  {t("common.retry", "تلاش مجدد")}
                </Button>
              ) : null}
            </div>
          ) : null}

          {isHistoricalInactive || historicalOwnerActive === false ? (
            <Badge
              variant="warning"
              size="sm"
              label={t("stakeholderRegister.ownerNeedsReview", "عضویت غیرفعال — نیازمند بازبینی")}
            />
          ) : null}
        </div>
      )}
    </Field>
  );
}
