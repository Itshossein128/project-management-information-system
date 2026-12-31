# Permission, Confidentiality & Audit Matrix: A.3 — Project Stakeholder Register

**Feature**: `070-a3-stakeholder-register` | **Date**: 2026-12-31

---

## 1. Permission Codenames

| Short Code | Codename | Scope | Default Role Allocation | Notes |
|---|---|---|---|---|
| **R** | `view_project` | Project (or scoped org observation for general read only) | Standard project roles | Required for list, detail, matrix, analytics |
| **W** | `edit_project` | Active project member ONLY | Project manager / authorized editors | Required for create, update, deactivate, delete, communication plan writes |
| **S** | `view_sensitive_contacts` | Active project member ONLY | Project manager, document controller | Required to view `phone`/`email`/`identity_number`, modify/clear sensitive fields on existing rows (with `W`), view `R03` & contact quality issues, filter by `no_contact`/`invalid_contact`, and receive 13-column export (with `R+X`) |
| **H** | `view_deleted_stakeholders` | Active project member ONLY | Project manager | Required for `deleted_history_notice` after create and explicit `/restore/` (with `W`). Never implies `S`. |
| **X** *(NEW)* | `export_stakeholders` | Active project member ONLY | **Explicit least-privilege assignment ONLY** (in `_DEFAULT_PM_EXCLUDED`) | Required alongside active membership + `R` for `GET stakeholders/export.xlsx`. Never implied by `export_subcontractors`, `admin`, `superuser`, or org observation. |

---

## 2. Operation Authorization Matrix

| Operation | Active Member Required? | Required Codenames | Org Observer (`admin`/`superuser` non-member) | Unauthorized Outcome |
|---|---|---|---|---|
| `GET stakeholders/`, `GET stakeholders/{id}/`, `GET matrix/`, `GET analytics/` | No (if scoped org observer) / Yes | `R` (`view_project`) | Allowed (general public fields ONLY; contacts null, `contacts_redacted=true`, no `R03`) | `403` |
| `GET stakeholders/?issue=no_contact` or `invalid_contact` | Yes | `R` + `S` | **DENIED (`403`)** | `403` |
| `POST stakeholders/` (including newly entered contacts per D06) | Yes | `W` (`edit_project`) | **DENIED (`403`)** | `403` (response redacts contacts if lacking `S`) |
| `PATCH stakeholders/{id}/` (public fields only) | Yes | `W` | **DENIED (`403`)** | `403` |
| `PATCH stakeholders/{id}/` (contains `phone`, `email`, `identity_number`, or changes `entity_type`) | Yes | **`W` + `S`** | **DENIED (`403`)** | **`403` ATOMIC (0 fields updated)** |
| `DELETE stakeholders/{id}/` | Yes | `W` | **DENIED (`403`)** | `403` |
| `POST stakeholders/{id}/restore/` | Yes | **`W` + `H`** | **DENIED (`403`)** | `403` |
| `GET stakeholders/export.xlsx` (11 cols) | **Yes** | **`R` + `X`** | **DENIED (`403`)** | `403` JSON + audit event |
| `GET stakeholders/export.xlsx` (13 cols) | **Yes** | **`R` + `X` + `S`** | **DENIED (`403`)** | Without `S` -> 11 cols; without `R` or `X` -> `403` |
| `POST/PATCH communication-plans/` | Yes | `W` | **DENIED (`403`)** | `403` |

---

## 3. Confidentiality & Non-Leakage Rules

1. **Zero National IDs in Exports**: `identity_number` and `normalized_identity_number` are excluded from EVERY XLSX export, even for users holding `R + W + S + H + X` or `superuser`.
2. **Zero Indirect Inference Without `S`**:
   - No `R03` contact coverage view, counts, or percentages in UI or `analytics/` response.
   - `quality_issues` on each row omits `no_contact` and `invalid_contact`.
   - `ownership_and_assessment.deficient_count` excludes contact issues so adding a phone never changes any visible count.
   - Duplicate conflict (`409`) and warning (`409`) omit `candidate_count`, `matched_channels`, candidate IDs, names, organizations, phones, emails, and national IDs.
   - Search `q` never matches `phone`, `email`, or `identity_number` for ANY user.
3. **Audit Log Hygiene**:
   - `AuditLogMiddleware` redacts `phone`, `email`, `identity_number`, and `national_id` to `'***REDACTED***'`.
   - Export audit records (`resource_type='stakeholder_export'`) store ONLY `export_id`, `outcome` (`success` | `denied` | `invalid_request` | `error`), `confidentiality_level` (`public` | `with_contacts` | `none`), `filter_keys` (list of param names, NEVER raw `q` or values), `ordering`, `format_version` (`A3-1`), and `row_count` (ONLY on `success`; `None` on denied/error).
4. **Session / Project Switch Isolation**:
   - Frontend TanStack Query keys include `[projectId, user?.id, canContacts, canExport, canDeleted]` and pass `AbortSignal`.
   - Switching projects resets component state (`key={projectId}`) and aborts in-flight requests so Project A data never flashes in Project B.
