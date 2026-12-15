# API Contract: Measurement Method Configuration & Approval

## Endpoints

### 1. `GET /api/v1/projects/{project_pk}/activities/{activity_id}/measurement/`
Retrieves or auto-creates draft measurement definition for the activity.

#### Response 200 OK
```json
{
  "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "activity_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "method": "quantity_based",
  "status": "draft",
  "total_quantity": 1500.0,
  "unit_id": "8b9c0d1e-2f3a-4b5c-6d7e-8f9a0b1c2d3e",
  "milestones": [],
  "evidence_rules": "",
  "pending_change_reason": "",
  "current_version_id": null,
  "approved_at": null,
  "approved_by": null,
  "versions": []
}
```

---

### 2. `PATCH /api/v1/projects/{project_pk}/activities/{activity_id}/measurement/`
Updates draft measurement fields. Locked once approved (`measurement_locked`).

#### Request Body
```json
{
  "method": "weighted_milestones",
  "milestones": [
    {"name": "Earthwork excavation", "weight": 0.25},
    {"name": "Lean concrete blinding", "weight": 0.15},
    {"name": "Reinforcement steel fixing", "weight": 0.35},
    {"name": "Concrete casting and curing", "weight": 0.25}
  ]
}
```

---

### 3. `POST /api/v1/projects/{project_pk}/activities/{activity_id}/measurement/approve/`
Validates basis and freezes snapshot as immutable `ActivityMeasurementVersion`.

#### Permissions Required (CR-040-01)
- `IsAuthenticated`
- `IsProjectMember`
- Dedicated project-level permission: `approve_measurement` (assignable to Technical Office / `technical_office` members and roles without granting `approve_reports` or global admin access).
- Editing draft measurement definitions (`PATCH /measurement/` and `POST /measurement/change/`) requires `edit_activities`.
- Approving measurement methods records `approved_by` and `approved_at` on both `ActivityMeasurementDefinition` and immutable `ActivityMeasurementVersion`.

#### Validation Rules
1. `quantity_based`: `total_quantity > 0` and `unit_id != null`. Error if missing: `incomplete_measurement_basis`.
2. `weighted_milestones`: at least 1 milestone; weights must sum to 1.0 (100%) within `±0.01%`. Error if missing or unbalanced: `incomplete_measurement_basis`.
3. `evidence_based`: non-empty `evidence_rules`. Error if missing: `incomplete_measurement_basis`.
4. If already approved, return 409 Conflict: `measurement_already_approved`.

#### Error Response: Incomplete Basis (`incomplete_measurement_basis`)
```json
{
  "error": {
    "code": "incomplete_measurement_basis",
    "message": "مجموع وزن milestoneها باید برابر ۱ باشد."
  }
}
```

### Measurement units and report navigation

- The Buildings activity form and quantity-based measurement editor use the same reference catalogue at `GET /api/v1/measurement-units/`. The report retains its stored unit text and the measurement definition retains its unit UUID.
- Catalogue stewards can add units and update `is_active` through `PATCH /api/v1/measurement-units/{unit_id}/availability/`. Inactive units are hidden from new selections in these forms. Existing rows and definitions can still display their saved units.
- For a pending row, authorized users can open the same activity in the project measurement editor and return to the original report. The measurement endpoint remains scoped to the current project.
