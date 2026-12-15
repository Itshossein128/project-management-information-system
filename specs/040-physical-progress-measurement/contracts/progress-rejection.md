# API Contract: Progress Rejection, A2 Workflow Readiness & Approval Gates (CR-040-01)

## Explicit HTTP Status & Error Code Matrix

| Endpoint / Surface | Missing Approved Measurement | Unit / Method Mismatch | Cumulative > 100% (No Clamping) | Section Schema / Scope Error |
|---|---|---|---|---|
| `POST /api/v1/projects/{project_pk}/progress/manual/` | **400** `measurement_not_approved` | **400** `incomplete_measurement_basis` | **400** `progress_exceeds_100` | **400** `validation_error` |
| `POST/PATCH /api/v1/projects/{project_pk}/daily-reports/{report_pk}/activities/` | **400** `measurement_not_approved` | **400** `measurement_unit_mismatch` | **400** `progress_exceeds_100` | **400** `validation_error` |
| `POST/PATCH /api/v1/projects/{project_pk}/units/buildings/daily-reports/{report_pk}/activities/` *(A2 scope)* | **201 / 200** saved (`pending_measurement_approval`) | **201 / 200** saved (`unit_mismatch` readiness) | **201 / 200** saved (`exceeds_ceiling` readiness; quantity preserved) | **422** fielded `SectionContractError` |
| Nested `PATCH /api/v1/projects/{project_pk}/units/buildings/daily-reports/{report_pk}/` (`activities`, *A2 scope*) | **200** saved (`pending_measurement_approval`) | **200** saved (`unit_mismatch` readiness) | **200** saved (`exceeds_ceiling` readiness; quantity preserved) | **400** `validation_error` (same scope/positivity rules) |
| Offline Sync V2 `POST /api/v1/projects/{project_pk}/daily-reports/sync-operations/v2/` (`buildings` `activity`) | **200** operation `success` (`pending_measurement_approval`) | **200** operation `success` (`unit_mismatch` readiness) | **200** operation `success` (`exceeds_ceiling` readiness) | **200** operation `error` with section code |
| Non-buildings specialty unit activity writes (`unit != 'buildings'`: section POST/PATCH, nested PATCH, offline v2) | **400** `measurement_not_approved` (offline v2: operation error) | **400** `measurement_unit_mismatch` | **400** `progress_exceeds_100` (exact `Decimal` ceiling, zero slack) | **422** / **400** |
| `POST /api/v1/projects/{project_pk}/units/{unit}/daily-reports/{report_pk}/approve/` | **400** `measurement_not_approved` | **400** `measurement_unit_mismatch` / `invalid_milestone_reference` | **400** `progress_exceeds_100` | **400** `invalid_unit_report_transition` |
| `POST /api/v1/projects/{project_pk}/daily-reports/{report_pk}/approve/` | **400** `measurement_not_approved` | **400** `measurement_unit_mismatch` / `invalid_milestone_reference` | **400** `progress_exceeds_100` | **400** `validation_error` |

> **400 vs 422 Rule**: Field-level section contract errors (e.g., invalid shift, negative quantity, out-of-scope activity/contractor/location) on `units/{unit}/daily-reports/{report_pk}/activities/` intentionally use **HTTP 422 Unprocessable Entity** per Feature 033 (`unit-report-sections-api.md`). Physical progress governance and approval gate rejections (`measurement_not_approved`, `measurement_unit_mismatch`, `invalid_milestone_reference`, `progress_exceeds_100`, `photo_not_technical_approval`) ALWAYS use **HTTP 400 Bad Request**.

---

### Row Readiness Metadata on Unit & Consolidated Activity Rows

Each serialized activity row exposes live measurement readiness metadata:
```json
{
  "measurement_readiness_status": "pending_measurement_approval",
  "measurement_readiness_label": "در انتظار تأیید روش اندازه‌گیری",
  "next_action": "تعیین و تأیید روش اندازه‌گیری فعالیت توسط دفتر فنی",
  "next_action_code": "technical_office_approve_measurement",
  "next_action_owner": "technical_office",
  "approval_blockers": [
    {
      "code": "measurement_not_approved",
      "message": "روش اندازه‌گیری این فعالیت هنوز تأیید نشده است.",
      "next_action": "تعیین و تأیید روش اندازه‌گیری فعالیت توسط دفتر فنی",
      "correction_path": "measurement_approval"
    }
  ]
}
```
Possible `measurement_readiness_status` values: `ready`, `pending_measurement_approval`, `unit_mismatch`, `invalid_milestone_reference`, `exceeds_ceiling`, `unlinked`.

---

### Approval Gate Rejection Response (400 Bad Request)

Triggered atomically inside `approve_unit_report` and `approve_report` when one or more rows fail measurement validation:
```json
{
  "error": {
    "code": "measurement_not_approved",
    "message": "روش اندازه‌گیری این فعالیت هنوز تأیید نشده است.",
    "details": {
      "code": "measurement_not_approved",
      "detail": "روش اندازه‌گیری این فعالیت هنوز تأیید نشده است.",
      "blocking_rows": [
        {
          "row_id": "uuid",
          "row_number": 1,
          "activity_id": "uuid",
          "activity_code": "FND-RBR-01",
          "activity_name": "کاشت میلگرد فونداسیون",
          "code": "measurement_not_approved",
          "message": "روش اندازه‌گیری این فعالیت هنوز تأیید نشده است.",
          "next_action": "تعیین و تأیید روش اندازه‌گیری فعالیت توسط دفتر فنی",
          "correction_path": "measurement_approval",
          "entered_quantity": 15.0,
          "entered_unit": "عدد"
        }
      ]
    }
  }
}
```

#### Behavior Invariant
- Report status remains in its trackable pre-approval state (`submitted` / `under_review`).
- Entered row quantities are preserved untouched for correction (never clamped).
- Prior approved reports and `ActivityProgress` records remain completely unchanged.
