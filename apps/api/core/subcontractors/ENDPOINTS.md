# Subcontractors Endpoints

Subcontractor registry linked to contracts, performance scorecards, warning timeline, and automated risk flags. Financial summaries derive from linked contract IPCs and deductions.

Base URL: `/api/v1/projects/{project_pk}/subcontractors/`

## Permissions

| Action | Permission |
|--------|------------|
| List, retrieve, warnings (GET), risk-summary | Active member `view_contracts`, or admin/superuser whose org unit is the project's active owning unit |
| Contact fields | Active member `view_sensitive_contacts` |
| Money fields | Active member `view_costs` and a currently eligible subcontract link |
| Scores (GET) | Active member with both `view_contracts` and `view_subcontractor_evaluations` |
| Evaluation fields in authorized dossier responses | Active member with `view_subcontractor_evaluations` |
| Create, update, contract options, POST/PATCH scores and warnings | Active member `edit_contracts` |
| `export.xlsx` | Active member `view_contracts` and `export_subcontractors` |

## Endpoints

### 1. Subcontractor Registry

*   **URL:** `/subcontractors/`
*   **Methods:** `GET`, `POST`
*   **Description:**
    *   `GET`: List with computed `risk_flag`, `risk_reasons`, `latest_score`, `financial_summary` (outstanding, retention).
    *   **Query filters:** `q`, `status`, `discipline` (icontains), `risk_only=true`
    *   Response: `{results, count}` ordered by company name then id.
    *   `POST`: Create. Fields: `company_name`, `contract` (UUID, optional), `discipline`, `responsible_person`, `phone`, `status`.

*   **URL:** `/subcontractors/{pk}/`
*   **Methods:** `GET`, `PATCH`, `DELETE`
*   **Description:**
    *   `GET`: Detail with `contract_summary`, full `financial_status`, score history metadata.
    *   `PATCH`: Omitting `contract` preserves the stored link. Send `null` to clear it.
    *   An explicit ineligible contract is rejected with `400 invalid_subcontractor_contract` and `details.contract`. A stored link that becomes ineligible is shown as `unavailable`.
    *   `DELETE`: Soft-delete (`is_deleted=true`).

### 2. Risk Summary

*   **URL:** `/subcontractors/risk-summary/`
*   **Method:** `GET`
*   **Description:** At-risk subcontractors. The response is projected for the caller and is not served from a shared cached payload.

### 2b. Contract options and Excel

*   **URL:** `/subcontractors/contract-options/`
*   **Method:** `GET`
*   **Permission:** `edit_contracts`
*   **Description:** Eligible subcontract ids, numbers, counterparties, and statuses. No amounts.

*   **URL:** `/subcontractors/export.xlsx` and `/subcontractors/{pk}/export.xlsx`
*   **Method:** `GET`
*   **Permission:** `view_contracts` and `export_subcontractors`
*   **Description:** Workbook for the current list filters, or one dossier row. `Cache-Control: private, no-store`.

### 3. Performance Scores

*   **URL:** `/subcontractors/{pk}/scores/`
*   **Methods:** `GET`, `POST`
*   **Description:**
    *   `GET`: Score history plus `average_overall` and `trend` (`improving` | `declining` | `stable`).
    *   `POST`: Create a score with `score_date`, dimension scores (0–10), and optional `notes`. The API assigns the evaluator and computes `overall_score` from the supplied scores.
    *   Successful score writes return only the score ID when the current account lacks score read access.

*   **URL:** `/subcontractors/{pk}/scores/{scid}/`
*   **Methods:** `PATCH`, `DELETE`
*   **Description:** Update or soft-delete a score.

**Overall score weights:** progress 30%, quality 25%, HSE 25%, payment compliance 10%, cooperation 10%.

### 4. Warnings

*   **URL:** `/subcontractors/{pk}/warnings/`
*   **Methods:** `GET`, `POST`
*   **Description:**
    *   `GET`: Warning timeline (newest first).
    *   `POST`: Create warning (`warning_type`, `warning_date`, `description`, etc.).

*   **URL:** `/subcontractors/{pk}/warnings/{wid}/`
*   **Method:** `PATCH`
*   **Description:** Update warning; setting `resolved=true` auto-fills `resolved_date` if empty.

## Risk flag logic (`compute_risk_flag`)

A subcontractor is flagged when any of:

1. Latest `overall_score` &lt; 6
2. Unresolved warning of type written, final, or contract suspension
3. Status is `suspended`
4. Linked contract activity progress lags plan by &gt;15%

Risk evaluation also feeds the `subcontractor_at_risk` and `subcontractor_score_low` alert types.

## Financial summary (linked contract)

For an eligible linked contract, the detail response includes exact decimal strings for available amounts. Financial totals include:

- `total_billed` — approved/paid IPC gross amounts
- `total_paid` — paid IPC net amounts
- `outstanding`, `retention_held`, `advance_paid`, `advance_recovered`, `advance_remaining`

## Cache invalidation

Create/update/delete on subcontractors, scores, or warnings invalidates project caches (`subcontractor_risk`, etc.).
