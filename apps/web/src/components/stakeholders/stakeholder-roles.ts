import type { TFunction } from "i18next";
import { ApiRequestError } from "@/app/lib/api-client";
import type { StakeholderIssueCode } from "@/app/lib/api/central-data";

export const CANONICAL_STAKEHOLDER_ROLES = [
  "owner",
  "consultant",
  "contractor",
  "subcontractor",
  "supplier",
  "designer",
  "supervisor",
  "permitting_authority",
  "community_representative",
  "other",
] as const;

export type CanonicalStakeholderRole = (typeof CANONICAL_STAKEHOLDER_ROLES)[number];

export const EMPTY_ROLE_FILTER = "__empty__";

const ROLE_TRANSLATION_KEY: Record<CanonicalStakeholderRole, string> = {
  owner: "centralData.roleOwner",
  consultant: "centralData.roleConsultant",
  contractor: "centralData.roleContractor",
  subcontractor: "centralData.roleSubcontractor",
  supplier: "centralData.roleSupplier",
  designer: "centralData.roleDesigner",
  supervisor: "centralData.roleSupervisor",
  permitting_authority: "centralData.rolePermittingAuthority",
  community_representative: "centralData.roleCommunityRepresentative",
  other: "centralData.roleOther",
};

const ROLE_FALLBACK_FA: Record<CanonicalStakeholderRole, string> = {
  owner: "کارفرما",
  consultant: "مشاور",
  contractor: "پیمانکار",
  subcontractor: "پیمانکار فرعی",
  supplier: "تأمین‌کننده",
  designer: "طراح",
  supervisor: "ناظر",
  permitting_authority: "مرجع مجوز",
  community_representative: "نمایندهٔ جامعهٔ محلی",
  other: "سایر",
};

const ROLE_ALIAS_MAP: Record<string, CanonicalStakeholderRole> = {
  owner: "owner",
  کارفرما: "owner",
  consultant: "consultant",
  مشاور: "consultant",
  contractor: "contractor",
  پیمانکار: "contractor",
  subcontractor: "subcontractor",
  "پیمانکار فرعی": "subcontractor",
  پیمانکارفرعی: "subcontractor",
  supplier: "supplier",
  "تامین کننده": "supplier",
  تامینکننده: "supplier",
  designer: "designer",
  طراح: "designer",
  supervisor: "supervisor",
  ناظر: "supervisor",
  permitting_authority: "permitting_authority",
  "permitting authority": "permitting_authority",
  "مرجع مجوز": "permitting_authority",
  community_representative: "community_representative",
  "community representative": "community_representative",
  "نماینده جامعه محلی": "community_representative",
  other: "other",
  سایر: "other",
};

const DIGIT_MAP: Record<string, string> = {
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
  "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
};

export function toAsciiDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (ch) => DIGIT_MAP[ch] ?? ch);
}

export function normalizeRoleClientKey(value: string | null | undefined): string {
  const text = toAsciiDigits(value ?? "")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/ة/g, "ه")
    .replace(/[أإ]/g, "ا")
    .replace(/\u06c0/g, "ه")
    .replace(/[\u0640\u064b-\u065f\u0670]/g, "")
    .replace(/[\s\u200c]+/g, " ")
    .trim()
    .toLowerCase();
  return ROLE_ALIAS_MAP[text] ?? text;
}

export function getRoleOptions(t: TFunction) {
  return CANONICAL_STAKEHOLDER_ROLES.map((code) => ({
    value: code,
    label: t(ROLE_TRANSLATION_KEY[code], ROLE_FALLBACK_FA[code]),
  }));
}

export function formatRoleLabel(role: string | null | undefined, t: TFunction): string {
  const trimmed = (role ?? "").trim();
  if (!trimmed) {
    return t("stakeholderRegister.noRole", "بدون نقش");
  }
  const canonical = normalizeRoleClientKey(trimmed) as CanonicalStakeholderRole;
  if (canonical in ROLE_TRANSLATION_KEY) {
    return t(ROLE_TRANSLATION_KEY[canonical], ROLE_FALLBACK_FA[canonical]);
  }
  return trimmed;
}

export function getRoleBadgeVariant(role: string | null | undefined) {
  const canonical = normalizeRoleClientKey(role);
  switch (canonical) {
    case "owner":
      return "brand" as const;
    case "contractor":
    case "subcontractor":
      return "safety" as const;
    case "consultant":
    case "designer":
    case "supervisor":
      return "info" as const;
    case "supplier":
      return "success" as const;
    case "permitting_authority":
    case "community_representative":
      return "warning" as const;
    default:
      return "neutral" as const;
  }
}

export function formatIssueLabel(issue: StakeholderIssueCode, t: TFunction): string {
  return t(`stakeholderRegister.issues.${issue}`, issue);
}

const EXT_MARKER_RE = /(?:داخلی|ext\.?|x|#)/i;
const EXT_SUFFIX_RE = /(?:داخلی|ext\.?|x|#)\s*([0-9]{1,8})\s*$/i;
const MULTI_NUMBER_RE = /[,;/\\،]|\sو\s/;
const ALLOWED_BASE_RE = /^[0-9\s().+-]+$/;

export function isValidStakeholderPhone(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > 40) return false;
  const text = toAsciiDigits(trimmed);
  if (MULTI_NUMBER_RE.test(text)) return false;

  const markerMatch = EXT_MARKER_RE.exec(text);
  let base = text;
  if (markerMatch) {
    const suffixMatch = EXT_SUFFIX_RE.exec(text);
    if (!suffixMatch || suffixMatch.index !== markerMatch.index) return false;
    base = text.slice(0, suffixMatch.index).trim();
  }
  if (!base || !ALLOWED_BASE_RE.test(base)) return false;
  if (base.slice(1).includes("+")) return false;

  const compact = base.replace(/[\s().-]/g, "");
  if (!compact) return false;
  if (compact.startsWith("+98")) return /^\+98[1-9][0-9]{9}$/.test(compact);
  if (compact.startsWith("0098")) return /^0098[1-9][0-9]{9}$/.test(compact);
  if (compact.startsWith("+")) return /^\+[1-9][0-9]{6,14}$/.test(compact);
  if (compact.startsWith("00")) return /^00[1-9][0-9]{6,14}$/.test(compact);
  if (compact.startsWith("0")) return /^0[1-9][0-9]{9}$/.test(compact);
  if (compact.startsWith("98")) return /^98[1-9][0-9]{9}$/.test(compact);
  return false;
}

const EMAIL_LOCAL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const EMAIL_LABEL_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const EMAIL_TLD_RE = /^(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9]{2,59})$/;

/** Shared strict single-address email validation matching backend stakeholder_identity.py. */
export function isValidStakeholderEmail(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > 254) return false;
  if (/[\s,;،]/.test(trimmed)) return false;
  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 0 || atIndex !== trimmed.lastIndexOf("@")) return false;
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (
    !local ||
    local.length > 64 ||
    local.startsWith(".") ||
    local.endsWith(".") ||
    local.includes("..")
  ) {
    return false;
  }
  if (!EMAIL_LOCAL_RE.test(local)) return false;
  if (
    !domain ||
    domain.length > 253 ||
    !domain.includes(".") ||
    domain.startsWith(".") ||
    domain.endsWith(".") ||
    domain.includes("..")
  ) {
    return false;
  }
  const labels = domain.split(".");
  if (labels.some((label) => !EMAIL_LABEL_RE.test(label))) return false;
  return EMAIL_TLD_RE.test(labels[labels.length - 1]);
}

export function isValidScoreInput(raw: string): boolean {
  const trimmed = toAsciiDigits(raw).trim();
  if (!trimmed) return true;
  if (!/^[1-5]$/.test(trimmed)) return false;
  return true;
}

export type StakeholderFieldKey =
  | "name"
  | "organization_name"
  | "entity_type"
  | "identity_number"
  | "phone"
  | "email"
  | "influence"
  | "interest"
  | "relationship_owner";

const KNOWN_STAKEHOLDER_FIELDS = new Set<StakeholderFieldKey>([
  "name",
  "organization_name",
  "entity_type",
  "identity_number",
  "phone",
  "email",
  "influence",
  "interest",
  "relationship_owner",
]);

const CODE_TO_FIELD: Record<string, StakeholderFieldKey> = {
  entity_type_required_for_identity: "entity_type",
  invalid_national_id: "identity_number",
  invalid_organization_national_id: "identity_number",
  invalid_phone: "phone",
  invalid_email: "email",
  invalid_relationship_owner: "relationship_owner",
};

const KNOWN_IDENTITY_CODES = new Set([
  "entity_type_required_for_identity",
  "invalid_national_id",
  "invalid_organization_national_id",
  "invalid_phone",
  "invalid_email",
  "invalid_relationship_owner",
  "stakeholder_duplicate_identity",
  "server_controlled_field",
]);

function extractDetailString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === "string" && item.trim()) return item.trim();
    }
  }
  return "";
}

function localizeFieldDetail(field: StakeholderFieldKey, raw: string, t: TFunction): string {
  if (raw && KNOWN_IDENTITY_CODES.has(raw)) {
    return t(`stakeholderIdentity.${raw}`, raw);
  }
  switch (field) {
    case "entity_type":
      return raw || t("stakeholderIdentity.entity_type_required_for_identity");
    case "phone":
      return t("stakeholderIdentity.invalid_phone", raw);
    case "email":
      return t("stakeholderIdentity.invalid_email", raw);
    case "relationship_owner":
      return t("stakeholderIdentity.invalid_relationship_owner", raw);
    case "influence":
    case "interest":
      return t("stakeholderRegister.scoreRangeError", raw);
    case "name":
      if (!raw || /blank|required/i.test(raw)) {
        return t("stakeholderRegister.nameRequired", raw);
      }
      return raw;
    default:
      return raw;
  }
}

export interface MappedStakeholderApiError {
  summary: string;
  fieldErrors: Partial<Record<StakeholderFieldKey, string>>;
}

/** Map structured backend validation errors to localized form summary + per-control errors. */
export function mapStakeholderApiError(err: unknown, t: TFunction): MappedStakeholderApiError {
  const fieldErrors: Partial<Record<StakeholderFieldKey, string>> = {};
  if (!(err instanceof ApiRequestError)) {
    return {
      summary: err instanceof Error ? err.message : t("common.error", "خطا"),
      fieldErrors,
    };
  }

  const code = err.code;
  const codeSummary = code ? t(`stakeholderIdentity.${code}`, err.message) : err.message;

  if (code && code in CODE_TO_FIELD) {
    const targetField = CODE_TO_FIELD[code];
    fieldErrors[targetField] = codeSummary;
  }

  if (err.details && typeof err.details === "object" && !Array.isArray(err.details)) {
    for (const [key, value] of Object.entries(err.details as Record<string, unknown>)) {
      if (!KNOWN_STAKEHOLDER_FIELDS.has(key as StakeholderFieldKey)) continue;
      const field = key as StakeholderFieldKey;
      // Backend emits {'identity_number': 'entity_type_required_for_identity'}; bind to entity_type control.
      if (code === "entity_type_required_for_identity" && field === "identity_number") {
        continue;
      }
      if (fieldErrors[field]) continue;
      const rawMsg = extractDetailString(value);
      if (rawMsg) {
        fieldErrors[field] = localizeFieldDetail(field, rawMsg, t);
      }
    }
  }

  const firstFieldMsg = Object.values(fieldErrors)[0];
  return {
    summary: code ? codeSummary : (firstFieldMsg || err.message),
    fieldErrors,
  };
}
