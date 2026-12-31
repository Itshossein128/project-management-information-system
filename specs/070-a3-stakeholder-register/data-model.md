# Data Model & Migration Strategy: A.3 — Project Stakeholder Register

**Feature**: `070-a3-stakeholder-register` | **Date**: 2026-12-31

---

## 1. Existing Models Extended (No Parallel Tables)

### 1.1 `projects.Stakeholder` (`db_table = 'stakeholders'`)

Preserves all existing fields, UUID PK, `AuditSoftDeleteModel` soft-delete/audit columns, and the `0027` conditional unique constraint `uniq_active_stakeholder_project_type_identity_role`.

| Field | Type & Constraints | Visibility / Mutability | Validation & Normalization |
|---|---|---|---|
| `id` | `UUIDField` (PK, non-editable) | Read-only; server-generated | Stable across edits, deactivation, and restore; rejected if sent in write payload |
| `project` | `ForeignKey(Project, CASCADE)` | Path-bound; read-only in payload | Rejected if sent in write payload; never transferable across projects |
| `name` | `CharField(max_length=200)` | Public, required | Trimmed non-blank (`1..200` chars); normalized into `normalized_name` |
| `organization_name` | `CharField(max_length=200, blank=True, default='')` | Public, optional | Trimmed (`0..200` chars); normalized into **`normalized_organization_name` (NEW)** |
| `entity_type` | `CharField(max_length=20, choices=['person','organization'], blank=True, default='')` | Public read; changing on existing row requires `W + S` | Required when `identity_number` is non-empty |
| `identity_number` | `CharField(max_length=20, blank=True, default='')` | Sensitive (`S` only on read; `W + S` on update; NEVER exported) | Optional; leading zeros preserved; 10-digit Iranian national ID (`person`) or 11-digit org ID (`organization`) check-digit validated; normalized into `normalized_identity_number` |
| `role` | `CharField(max_length=120, blank=True, default='')` | Public, optional | 10 canonical codes (`owner`, `consultant`, `contractor`, `subcontractor`, `supplier`, `designer`, `supervisor`, `permitting_authority`, `community_representative`, `other`); known aliases normalize to canonical code on write; unknown legacy and blank values preserved; normalized into `normalized_role` |
| `status` | `CharField(max_length=20, choices=['active','inactive'], default='active')` | Public | Reactivation (`inactive -> active`) re-runs D06 conflict & warning checks |
| `phone` | `CharField(max_length=40, blank=True, default='')` | Sensitive (`S` only on read/export; `W + S` on update) | Optional; validated on create or change (Iran prefix + 10 national digits or international `+`/`00` + 7–15 digits, optional extension); display string preserved; normalized into `normalized_phone` |
| `email` | `EmailField(max_length=254, blank=True, default='')` | Sensitive (`S` only on read/export; `W + S` on update) | Optional; single valid email address on create or change; normalized (`strip().lower()`) into `normalized_email` |
| `influence` | `PositiveSmallIntegerField(null=True, blank=True)` | Public | `None` or integer `1..5` (enforced in both consolidated `clean()` and serializer) |
| `interest` | `PositiveSmallIntegerField(null=True, blank=True)` | Public | `None` or integer `1..5` (enforced in both consolidated `clean()` and serializer) |
| `communication_need` | `TextField(blank=True, default='')` | Public (excluded from XLSX export) | Free-text communication requirement |
| `relationship_owner` | `ForeignKey(User, SET_NULL, null=True, blank=True)` | Public (display name exposed; no user contact exposed) | Create or changed assignment requires active `ProjectMember` in same project; unchanged historical inactive member preserved |
| `normalized_name` | `CharField(max_length=220, editable=False)` | Internal only | `normalize_persian_text(name)` |
| **`normalized_organization_name`** *(NEW)* | `CharField(max_length=220, blank=True, default='', editable=False)` | Internal only | `normalize_persian_text(organization_name)` |
| `normalized_role` | `CharField(max_length=120, editable=False)` | Internal only | `normalize_role_key(role)` (10-role canonical map + fallback `normalize_persian_text`) |
| `normalized_phone` | `CharField(max_length=40, editable=False)` | Internal only | `normalize_phone_key(phone)` (Iran canonical `+98...` + `#ext`) |
| `normalized_email` | `CharField(max_length=254, editable=False)` | Internal only | `normalize_email_key(email)` |
| `normalized_identity_number` | `CharField(max_length=20, editable=False)` | Internal only | `normalize_identity_number(identity_number)` |

#### Constraints & Indexes on `stakeholders`
- **Existing UniqueConstraint (Preserved)**:
  `uniq_active_stakeholder_project_type_identity_role` on `(project, entity_type, normalized_identity_number, normalized_role)` WHERE `is_deleted=False AND status='active' AND entity_type <> '' AND normalized_identity_number <> ''`.
- **Existing Indexes (Preserved)**:
  - `idx_stakeholder_proj_role_name` on `(project, is_deleted, normalized_role, normalized_name)`
  - `idx_stakeholder_proj_del_ident` on `(project, is_deleted, entity_type, normalized_identity_number, normalized_role)`
- **New Index**:
  - `idx_stakeholder_proj_del_org` on `(project, is_deleted, normalized_organization_name)`

#### Consolidated Model `clean()`
Single `clean(self)` method replacing the two duplicate definitions in `projects/models.py:657-673`:
1. Calls `super().clean()`
2. Validates `influence` and `interest` are `None` or integer in `1..5` (rejects `0`, `6`, booleans/decimals)
3. Validates `identity_error(self.entity_type, self.identity_number)`

---

### 1.2 `projects.CommunicationPlan` (`db_table = 'communication_plans'`)
- No schema change required.
- Write validation tightened in `CommunicationPlanSerializer.validate_stakeholder()`:
  - `stakeholder=None` remains allowed (free-text `audience`).
  - Non-null `stakeholder` must pass `assert_same_project(project_pk, value.project_id)`.
  - On create OR when changing `stakeholder` to a different ID: `value.is_deleted` MUST be `False` and `value.status` MUST be `'active'`.

---

### 1.3 `master_data.Permission` Catalog Addition
- New codename: `export_stakeholders` (`label = 'Export stakeholders'`).
- Added to `permissions/constants.py` (`PERMISSIONS` and `_DEFAULT_PM_EXCLUDED`).
- Registered via migration `master_data/0024_a3_03_export_stakeholders_permission.py` (catalog entry only; explicit assignment via role/member permissions).

---

## 2. Canonical Role Normalization Table

| Canonical Code | Persian Label | English Label | Recognized Write & Filter Aliases (Normalized) |
|---|---|---|---|
| `owner` | کارفرما | Owner | `owner`, `کارفرما` |
| `consultant` | مشاور | Consultant | `consultant`, `مشاور` |
| `contractor` | پیمانکار | Contractor | `contractor`, `پیمانکار` |
| `subcontractor` | پیمانکار فرعی | Subcontractor | `subcontractor`, `پیمانکار فرعی`, `پیمانکارفرعی` |
| `supplier` | تأمین‌کننده | Supplier | `supplier`, `تامین کننده`, `تامینکننده` |
| `designer` | طراح | Designer | `designer`, `طراح` |
| `supervisor` | ناظر | Supervisor | `supervisor`, `ناظر` |
| `permitting_authority` | مرجع مجوز | Permitting Authority | `permitting_authority`, `permitting authority`, `مرجع مجوز` |
| `community_representative` | نمایندهٔ جامعهٔ محلی | Community Representative | `community_representative`, `community representative`, `نماینده جامعه محلی` |
| `other` | سایر | Other | `other`, `سایر` |

Unrecognized legacy role strings (e.g., `"legal_advisor"`) keep their original `role` text and normalize via `normalize_persian_text()` for `normalized_role`. Blank roles (`""`) stay `""` (never silently converted to `"other"`).

---

## 3. State Transitions & Lifecycle Rules

```text
[Not Created] --(POST + W + valid + D06 pass)--> [Active (is_deleted=False, status='active')]
                                                    |    ^
                         (PATCH status='inactive')  v    |  (PATCH status='active' + D06 active conflict/warn check)
                                                [Inactive (is_deleted=False, status='inactive')]
                                                    |
                         (DELETE + W)               v   (also reachable from Active)
                                                [Soft-Deleted (is_deleted=True, deleted_at=ts)]
                                                    |
                         (POST /restore/ + W + H + lock + D06 active conflict check)
                                                    v
                                                [Restored to prior status with original UUID]
```

- Deleting never transfers UUIDs or historical contractor/plan references.
- Re-creating after soft delete always creates a new UUID and emits `deleted_history_notice` ONLY to holders of `view_deleted_stakeholders`.
- No automatic merge or automatic restore path exists.

---

## 4. Computed Data-Quality Indicators (No DB Column Added)

Computed dynamically per non-deleted stakeholder in `stakeholder_query.py` using one batched query of `ProjectMember.objects.filter(project_id=project_id, status='active').values_list('user_id', flat=True)`:

| Issue Code | Condition | Audience |
|---|---|---|
| `missing_role` | `(role or '').strip() == ''` | All viewers (`R`) |
| `missing_owner` | `relationship_owner_id is None or relationship_owner_id not in active_member_ids` | All viewers (`R`) |
| `missing_scores` | `influence is None or interest is None` | All viewers (`R`) |
| `missing_need` | `(communication_need or '').strip() == ''` | All viewers (`R`) |
| `no_contact` | `not has_valid_phone and not has_valid_email` | Sensitive viewers (`S`) ONLY |
| `invalid_contact` | `(phone_trimmed and not valid_phone) or (email_trimmed and not valid_email)` | Sensitive viewers (`S`) ONLY |

---

## 5. Migrations & Rollback Procedure

1. **Apply Forward**:
   - `master_data/0024_a3_03_export_stakeholders_permission.py` -> inserts `export_stakeholders` catalog row idempotently.
   - `projects/0029_stakeholder_a3_register.py` -> adds `normalized_organization_name`, index `idx_stakeholder_proj_del_org`, backfills `normalized_organization_name`, and updates `normalized_role` only where no active unique-constraint collision occurs (logging colliding UUIDs per project without touching raw `role`).
2. **Pre-Migration Role Audit Command**:
   - `python manage.py audit_stakeholder_roles` prints per-project role counts, unknown legacy roles, and any active D06 collisions under the 10-role normalization map (dry-run, read-only).
3. **Rollback**:
   - `python manage.py migrate projects 0028` cleanly drops `idx_stakeholder_proj_del_org` and `normalized_organization_name`, keeping all user data and `0027` D06 unique constraint intact.
   - `master_data/0024` reverse is a safe no-op (`keep_catalog`) to avoid revoking explicit grants made after release.
