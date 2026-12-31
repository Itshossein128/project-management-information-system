import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, ShieldAlert } from "lucide-react";
import { useAuth } from "@/app/contexts/auth-context";
import type { StakeholderRow } from "@/app/lib/api/central-data";
import type { ProjectMember } from "@/app/lib/api/members";
import { cn } from "@/app/lib/utils";
import { Field, Input, Select, TextArea } from "@/components/form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { fieldStyles } from "@/components/ui/field-styles";
import { MemberOwnerSelect } from "./MemberOwnerSelect";
import {
  getRoleOptions,
  isValidScoreInput,
  isValidStakeholderEmail,
  isValidStakeholderPhone,
  normalizeRoleClientKey,
  toAsciiDigits,
  type StakeholderFieldKey,
} from "./stakeholder-roles";

export interface StakeholderFormProps {
  row?: StakeholderRow;
  members: ProjectMember[];
  membersLoading?: boolean;
  membersError?: boolean;
  onRetryMembers?: () => void;
  canViewSensitive: boolean;
  pending: boolean;
  serverError: string;
  serverFieldErrors?: Partial<Record<StakeholderFieldKey, string>>;
  serverErrorSeq?: number;
  onClearFieldError?: (field: StakeholderFieldKey) => void;
  onDirty?: () => void;
  submit: (body: Record<string, unknown>) => void;
  onCancel?: () => void;
}

type ClientValidatedField =
  | "name"
  | "organization_name"
  | "phone"
  | "email"
  | "influence"
  | "interest";

type FieldErrors = Partial<Record<StakeholderFieldKey, string>>;

const FIELD_FOCUS_ORDER: StakeholderFieldKey[] = [
  "name",
  "organization_name",
  "entity_type",
  "identity_number",
  "phone",
  "email",
  "influence",
  "interest",
  "relationship_owner",
];

export function StakeholderForm({
  row,
  members,
  membersLoading,
  membersError,
  onRetryMembers,
  canViewSensitive,
  pending,
  serverError,
  serverFieldErrors,
  serverErrorSeq = 0,
  onClearFieldError,
  onDirty,
  submit,
  onCancel,
}: StakeholderFormProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const headingId = useId();
  const entityTypeId = useId();
  const identityId = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const orgRef = useRef<HTMLInputElement>(null);
  const entityTypeRef = useRef<HTMLSelectElement>(null);
  const identityRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const influenceRef = useRef<HTMLInputElement>(null);
  const interestRef = useRef<HTMLInputElement>(null);
  const ownerTriggerRef = useRef<HTMLButtonElement>(null);

  const isEditing = Boolean(row);
  const isRedactedEdit = isEditing && (!canViewSensitive || Boolean(row?.contacts_redacted));

  const label = (key: string) => t(`stakeholderIdentity.${key}`);

  const initialDefaultOwner = () => {
    if (row) return row.relationship_owner ?? "";
    const currentId = user?.id ? String(user.id) : "";
    const isActiveMember = members.some((m) => m.status === "active" && String(m.user_id) === currentId);
    return isActiveMember ? currentId : "";
  };

  const [name, setName] = useState<string>(row?.name ?? "");
  const [org, setOrg] = useState<string>(row?.organization_name ?? "");
  const [entityType, setEntityType] = useState<string>(row?.entity_type ?? "");
  const [identity, setIdentity] = useState<string>(
    isRedactedEdit ? "" : (row?.identity_number ?? ""),
  );
  const [role, setRole] = useState<string>(row?.role ?? "");
  const [status, setStatus] = useState<string>(row?.status ?? "active");
  const [influence, setInfluence] = useState<string>(row?.influence?.toString() ?? "");
  const [interest, setInterest] = useState<string>(row?.interest?.toString() ?? "");
  const [communicationNeed, setCommunicationNeed] = useState<string>(row?.communication_need ?? "");
  const [email, setEmail] = useState<string>(isRedactedEdit ? "" : (row?.email ?? ""));
  const [phone, setPhone] = useState<string>(isRedactedEdit ? "" : (row?.phone ?? ""));
  const [relationshipOwner, setRelationshipOwner] = useState<string>(initialDefaultOwner);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  // T055: Immediately clear stale sensitive values from mounted edit controls if permission is revoked mid-session.
  useEffect(() => {
    if (isRedactedEdit) {
      setIdentity("");
      setPhone("");
      setEmail("");
      setFieldErrors((prev) => {
        if (!prev.entity_type && !prev.identity_number && !prev.phone && !prev.email) return prev;
        const next = { ...prev };
        delete next.entity_type;
        delete next.identity_number;
        delete next.phone;
        delete next.email;
        return next;
      });
    }
  }, [isRedactedEdit]);

  // T053: Focus the first invalid control in DOM order when API validation rejects a submission, preserving draft.
  useEffect(() => {
    if (!serverErrorSeq || !serverFieldErrors) return;
    const refs: Record<StakeholderFieldKey, HTMLElement | null> = {
      name: nameRef.current,
      organization_name: orgRef.current,
      entity_type: entityTypeRef.current,
      identity_number: identityRef.current,
      phone: phoneRef.current,
      email: emailRef.current,
      influence: influenceRef.current,
      interest: interestRef.current,
      relationship_owner: ownerTriggerRef.current,
    };
    for (const key of FIELD_FOCUS_ORDER) {
      if (serverFieldErrors[key] && refs[key]) {
        refs[key]?.focus();
        break;
      }
    }
  }, [serverErrorSeq, serverFieldErrors]);

  const mergedErrors: FieldErrors = {
    ...serverFieldErrors,
    ...fieldErrors,
  };

  const markDirty = (field?: StakeholderFieldKey) => {
    onDirty?.();
    if (field) {
      onClearFieldError?.(field);
      if (fieldErrors[field]) {
        setFieldErrors((prev) => {
          const next = { ...prev };
          delete next[field];
          return next;
        });
      }
    }
  };

  const validateSingle = (field: ClientValidatedField, val: string): string | undefined => {
    switch (field) {
      case "name": {
        const trimmed = val.trim();
        if (!trimmed) return t("stakeholderRegister.nameRequired", "نام ذی‌نفع الزامی است.");
        if (trimmed.length > 200) return t("stakeholderRegister.nameTooLong", "نام ذی‌نفع حداکثر ۲۰۰ نویسه است.");
        return undefined;
      }
      case "organization_name": {
        if (val.trim().length > 200) {
          return t("stakeholderRegister.orgTooLong", "نام سازمان حداکثر ۲۰۰ نویسه است.");
        }
        return undefined;
      }
      case "phone": {
        if (isRedactedEdit) return undefined;
        if (row && val.trim() === (row.phone ?? "").trim()) return undefined;
        if (!isValidStakeholderPhone(val)) {
          return t("stakeholderRegister.phoneInvalid", "شماره تلفن معتبر وارد کنید.");
        }
        return undefined;
      }
      case "email": {
        if (isRedactedEdit) return undefined;
        if (row && val.trim() === (row.email ?? "").trim()) return undefined;
        if (!isValidStakeholderEmail(val)) {
          return t("stakeholderRegister.emailInvalid", "یک نشانی ایمیل معتبر وارد کنید.");
        }
        return undefined;
      }
      case "influence":
      case "interest": {
        if (!isValidScoreInput(val)) {
          return t("stakeholderRegister.scoreRangeError", "امتیاز باید عدد صحیح بین ۱ تا ۵ باشد.");
        }
        return undefined;
      }
    }
  };

  const handleBlur = (field: ClientValidatedField, val: string) => {
    // Only clear an already-displayed field error on blur; inserting new errors on mousedown-blur
    // shifts the submit button below the cursor before click completes.
    if (!fieldErrors[field]) return;
    const err = validateSingle(field, val);
    if (!err) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;

    const errors: FieldErrors = {};
    const checks: Array<[ClientValidatedField, string, React.RefObject<HTMLInputElement | null>]> = [
      ["name", name, nameRef],
      ["organization_name", org, orgRef],
      ["phone", phone, phoneRef],
      ["email", email, emailRef],
      ["influence", influence, influenceRef],
      ["interest", interest, interestRef],
    ];

    let firstInvalidRef: React.RefObject<HTMLInputElement | null> | null = null;
    for (const [key, val, ref] of checks) {
      const err = validateSingle(key, val);
      if (err) {
        errors[key] = err;
        if (!firstInvalidRef && ref.current) firstInvalidRef = ref;
      }
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      firstInvalidRef?.current?.focus();
      return;
    }

    const parsedInfluence = toAsciiDigits(influence).trim();
    const parsedInterest = toAsciiDigits(interest).trim();

    const body: Record<string, unknown> = {
      name: name.trim(),
      organization_name: org.trim(),
      role: role === "__none__" ? "" : role,
      status,
      influence: parsedInfluence ? Number(parsedInfluence) : null,
      interest: parsedInterest ? Number(parsedInterest) : null,
      communication_need: communicationNeed,
      relationship_owner: relationshipOwner || null,
    };

    if (!isRedactedEdit) {
      body.entity_type = entityType;
      body.identity_number = identity;
      body.email = email.trim();
      body.phone = phone.trim();
    }

    submit(body);
  };

  const roleOptions = [
    { value: "__none__", label: t("stakeholderRegister.noRole", "بدون نقش") },
    ...getRoleOptions(t),
  ];
  const currentRoleValue = role || "__none__";
  const normalizedCurrentRole = normalizeRoleClientKey(role);
  const matchingCanonical = roleOptions.find((o) => o.value === normalizedCurrentRole);
  const effectiveSelectRole =
    !role ? "__none__" : matchingCanonical ? matchingCanonical.value : role;
  if (role && !matchingCanonical && !roleOptions.some((o) => o.value === role)) {
    roleOptions.push({ value: role, label: role });
  }

  const statusOptions = [
    { value: "active", label: t("centralData.statusActive", "فعال") },
    { value: "inactive", label: t("centralData.statusInactive", "غیرفعال") },
  ];

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-labelledby={!isEditing ? headingId : undefined}
      className="space-y-5"
      data-testid={isEditing ? "stakeholder-edit-form" : "stakeholder-create-form"}
    >
      {!isEditing ? (
        <div className="border-b border-border/60 pb-3">
          <h2 id={headingId} className="text-section-title">
            {t("collab.addStakeholder", "افزودن ذی‌نفع")}
          </h2>
        </div>
      ) : null}

      {/* Sections 1 & 2: Identity, Role, Contact & Official Identity */}
      <div
        className="space-y-5"
        {...(!isEditing ? { "data-tour": "stakeholders-form-identity" } : {})}
      >
      {/* Section 1: Identity & Role */}
      <fieldset className="space-y-3 rounded-xl border border-border/80 bg-muted/15 p-4 dark:bg-muted/10">
        <legend className="px-2 text-xs font-semibold text-foreground/80">
          {t("stakeholderRegister.sectionIdentity", "مشخصات و نقش")}
        </legend>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            name={isEditing ? "edit_stakeholder_name" : "stakeholder_name"}
            label={t("centralData.name", "نام")}
            required
            htmlFor={isEditing ? "edit-stakeholder-name" : "create-stakeholder-name"}
            error={mergedErrors.name}
          >
            {({ errorId }) => (
              <Input
                ref={nameRef}
                id={isEditing ? "edit-stakeholder-name" : "create-stakeholder-name"}
                name="name"
                value={name}
                required
                maxLength={205}
                aria-invalid={Boolean(mergedErrors.name) || undefined}
                aria-describedby={mergedErrors.name ? errorId : undefined}
                onChange={(e) => {
                  setName(e.target.value);
                  markDirty("name");
                }}
                onBlur={() => handleBlur("name", name)}
                data-testid="stakeholder-name"
              />
            )}
          </Field>

          <Field
            name={isEditing ? "edit_stakeholder_org" : "stakeholder_org"}
            label={t("centralData.organization", "سازمان")}
            htmlFor={isEditing ? "edit-stakeholder-org" : "create-stakeholder-org"}
            error={mergedErrors.organization_name}
          >
            {({ errorId }) => (
              <Input
                ref={orgRef}
                id={isEditing ? "edit-stakeholder-org" : "create-stakeholder-org"}
                name="organization_name"
                value={org}
                maxLength={205}
                aria-invalid={Boolean(mergedErrors.organization_name) || undefined}
                aria-describedby={mergedErrors.organization_name ? errorId : undefined}
                onChange={(e) => {
                  setOrg(e.target.value);
                  markDirty("organization_name");
                }}
                onBlur={() => handleBlur("organization_name", org)}
                data-testid="stakeholder-organization"
              />
            )}
          </Field>

          <Select
            id={isEditing ? "stakeholder-edit-role" : "stakeholder-create-role"}
            name={isEditing ? "editStakeholderRole" : "stakeholderRole"}
            data-testid="stakeholder-role"
            label={t("centralData.role", "نقش")}
            value={effectiveSelectRole}
            onChange={(e) => {
              const v = e.target.value;
              setRole(v === "__none__" ? "" : v);
              markDirty();
            }}
            options={roleOptions}
          />

          <Select
            id={isEditing ? "stakeholder-edit-status" : "stakeholder-create-status"}
            name={isEditing ? "editStakeholderStatus" : "stakeholderStatus"}
            data-testid="stakeholder-status"
            label={t("centralData.status", "وضعیت")}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              markDirty();
            }}
            options={statusOptions}
          />
        </div>
      </fieldset>

      {/* Section 2: Contact & Official Identity */}
      <fieldset className="space-y-3 rounded-xl border border-border/80 bg-muted/15 p-4 dark:bg-muted/10">
        <legend className="px-2 text-xs font-semibold text-foreground/80">
          {t("stakeholderRegister.sectionContact", "اطلاعات تماس و هویت رسمی")}
        </legend>

        {isRedactedEdit ? (
          <Alert variant="info" data-testid="stakeholder-redacted-edit-notice">
            <ShieldAlert className="size-4" aria-hidden="true" />
            <AlertDescription>
              {t(
                "stakeholderRegister.redactedEditNotice",
                "اطلاعات تماس و شناسهٔ رسمی این ذی‌نفع محرمانه هستند و بدون مجوز مشاهدهٔ تماس قابل تغییر نیستند.",
              )}
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            name="entity_type"
            label={label("entity_type")}
            htmlFor={entityTypeId}
            error={mergedErrors.entity_type}
          >
            {({ errorId }) => (
              <select
                ref={entityTypeRef}
                className={cn(
                  fieldStyles,
                  "h-9 max-sm:h-11 w-full text-foreground",
                  mergedErrors.entity_type && "border-destructive",
                )}
                id={entityTypeId}
                name="entity_type"
                data-testid="stakeholder-entity-type"
                value={entityType}
                disabled={isRedactedEdit}
                aria-invalid={Boolean(mergedErrors.entity_type) || undefined}
                aria-describedby={mergedErrors.entity_type ? errorId : undefined}
                onChange={(e) => {
                  setEntityType(e.target.value);
                  markDirty("entity_type");
                  onClearFieldError?.("identity_number");
                }}
              >
                <option value="">{label("entity_type")}</option>
                <option value="person">{label("person")}</option>
                <option value="organization">{label("organization")}</option>
              </select>
            )}
          </Field>

          <Field
            name="identity_number"
            label={label(entityType ? entityType + "_id" : "identity_number")}
            htmlFor={identityId}
            error={mergedErrors.identity_number}
          >
            {({ errorId }) => (
              <Input
                ref={identityRef}
                id={identityId}
                name="identity_number"
                dir="ltr"
                data-testid="stakeholder-identity-number"
                inputMode="numeric"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                disabled={isRedactedEdit}
                aria-invalid={Boolean(mergedErrors.identity_number) || undefined}
                aria-describedby={mergedErrors.identity_number ? errorId : undefined}
                value={identity}
                onChange={(e) => {
                  setIdentity(e.target.value);
                  markDirty("identity_number");
                  onClearFieldError?.("entity_type");
                }}
              />
            )}
          </Field>

          <Field
            name="phone"
            label={t("common.phoneNumber", "تلفن")}
            htmlFor={isEditing ? "edit-stakeholder-phone" : "create-stakeholder-phone"}
            error={mergedErrors.phone}
          >
            {({ errorId }) => (
              <Input
                ref={phoneRef}
                id={isEditing ? "edit-stakeholder-phone" : "create-stakeholder-phone"}
                name="phone"
                type="tel"
                dir="ltr"
                autoComplete="tel"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                disabled={isRedactedEdit}
                data-testid="stakeholder-phone"
                aria-invalid={Boolean(mergedErrors.phone) || undefined}
                aria-describedby={mergedErrors.phone ? errorId : undefined}
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  markDirty("phone");
                }}
                onBlur={() => handleBlur("phone", phone)}
              />
            )}
          </Field>

          <Field
            name="email"
            label={t("common.email", "ایمیل")}
            htmlFor={isEditing ? "edit-stakeholder-email" : "create-stakeholder-email"}
            error={mergedErrors.email}
          >
            {({ errorId }) => (
              <Input
                ref={emailRef}
                id={isEditing ? "edit-stakeholder-email" : "create-stakeholder-email"}
                name="email"
                type="email"
                dir="ltr"
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                disabled={isRedactedEdit}
                data-testid="stakeholder-email"
                aria-invalid={Boolean(mergedErrors.email) || undefined}
                aria-describedby={mergedErrors.email ? errorId : undefined}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  markDirty("email");
                }}
                onBlur={() => handleBlur("email", email)}
              />
            )}
          </Field>
        </div>
      </fieldset>
      </div>

      {/* Section 3: Assessment, Communication Need & Relationship Owner */}
      <fieldset
        className="space-y-3 rounded-xl border border-border/80 bg-muted/15 p-4 dark:bg-muted/10"
        {...(!isEditing ? { "data-tour": "stakeholders-form-owner" } : {})}
      >
        <legend className="px-2 text-xs font-semibold text-foreground/80">
          {t("stakeholderRegister.sectionAssessment", "ارزیابی، نیاز ارتباطی و مسئول رابطه")}
        </legend>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            name="influence"
            label={t("centralData.influence", "نفوذ (۱–۵)")}
            htmlFor={isEditing ? "edit-stakeholder-influence" : "create-stakeholder-influence"}
            error={mergedErrors.influence}
          >
            {({ errorId }) => (
              <Input
                ref={influenceRef}
                id={isEditing ? "edit-stakeholder-influence" : "create-stakeholder-influence"}
                name="influence"
                dir="ltr"
                inputMode="numeric"
                data-testid="stakeholder-influence"
                aria-invalid={Boolean(mergedErrors.influence) || undefined}
                aria-describedby={mergedErrors.influence ? errorId : undefined}
                value={influence}
                onChange={(e) => {
                  setInfluence(e.target.value);
                  markDirty("influence");
                }}
                onBlur={() => handleBlur("influence", influence)}
              />
            )}
          </Field>

          <Field
            name="interest"
            label={t("collab.interest", "علاقه (۱–۵)")}
            htmlFor={isEditing ? "edit-stakeholder-interest" : "create-stakeholder-interest"}
            error={mergedErrors.interest}
          >
            {({ errorId }) => (
              <Input
                ref={interestRef}
                id={isEditing ? "edit-stakeholder-interest" : "create-stakeholder-interest"}
                name="interest"
                dir="ltr"
                inputMode="numeric"
                data-testid="stakeholder-interest"
                aria-invalid={Boolean(mergedErrors.interest) || undefined}
                aria-describedby={mergedErrors.interest ? errorId : undefined}
                value={interest}
                onChange={(e) => {
                  setInterest(e.target.value);
                  markDirty("interest");
                }}
                onBlur={() => handleBlur("interest", interest)}
              />
            )}
          </Field>
        </div>

        <TextArea
          id={isEditing ? "edit-stakeholder-need" : "create-stakeholder-need"}
          name="communication_need"
          label={t("stakeholderRegister.communicationNeed", "نیاز ارتباطی")}
          placeholder={t(
            "stakeholderRegister.communicationNeedPlaceholder",
            "مثلاً گزارش هفتگی پیشرفت سازه (شماره یا کد ملی وارد نکنید)",
          )}
          data-testid="stakeholder-communication-need"
          value={communicationNeed}
          onChange={(e) => {
            setCommunicationNeed(e.target.value);
            markDirty();
          }}
        />

        <MemberOwnerSelect
          members={members}
          value={relationshipOwner}
          onChange={(uid) => {
            setRelationshipOwner(uid);
            markDirty("relationship_owner");
          }}
          historicalOwnerName={row?.relationship_owner_name}
          historicalOwnerActive={row?.relationship_owner_active}
          error={mergedErrors.relationship_owner}
          loading={membersLoading}
          loadError={membersError}
          onRetryLoad={onRetryMembers}
          triggerRef={ownerTriggerRef}
          testIdPrefix={isEditing ? "stakeholder-edit-owner" : "stakeholder-owner"}
        />
      </fieldset>

      {serverError ? (
        <Alert
          variant="destructive"
          role="alert"
          aria-live="assertive"
          data-testid="stakeholder-duplicate-error"
        >
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        {onCancel ? (
          <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
            {label("cancel")}
          </Button>
        ) : null}
        <Button
          type="submit"
          variant="default"
          loading={pending}
          disabled={pending}
          data-testid={isEditing ? "stakeholder-edit-submit" : "stakeholder-create-submit"}
        >
          {isEditing ? label("save") : t("common.add", "افزودن")}
        </Button>
      </div>
    </form>
  );
}
