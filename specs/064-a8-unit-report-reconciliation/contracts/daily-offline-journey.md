# Unit, Daily and Offline Journey Contract — A.8.01

## Existing interfaces

- Existing department unit report entry and approve/submit workflow provide source status and explicit activity references. [Unit API contract](../../032-unit-report-source-truth/contracts/unit-report-api.md)
- Existing project daily `by-date`, detail, version, approval, correction and provenance interfaces provide the project summary and official lineage. [Daily API contract](../../032-unit-report-source-truth/contracts/daily-summary-api.md) · [Lifecycle](../../034-daily-lifecycle-lock/contracts/daily-report-lifecycle-api.md)
- Existing `POST /api/v1/projects/{project_id}/daily-reports/sync-operations/v2/` carries offline data mutations when v2 is enabled. Formal submit and approve remain explicit authorized online actions. [v2 sync contract](../../037-daily-offline-sync/contracts/sync-v2.md) · [UI recovery](../../037-daily-offline-sync/contracts/ui-recovery.md)

## Successful transfer and replay

The same user and project replay the same immutable operation ID, target and payload. A transport failure before server receipt results in a single eventual commit. A response lost after commit results in the same stored receipt and target mapping. Observe one report per intended create, one row per intended row create and one receipt per successful operation, including when header and row are separate operations. The eligible activity row contributes once after the existing submission and daily approval steps. Reload preserves the report, mapping, official result and its lineage.

## Conflicts and recovery

An authorized second session can change the target revision or supersede the source report before the queued operation syncs. Through the existing conflict surface, show the affected scoped target, localized stable error reason, and available recovery actions using actual persisted v2 operation state. Existing known codes include `stale_target_revision`, `non_current_report` and `conflict_report_approved`. Confirm actual versions against the authorized current read before showing recovery details. Preserve server data and totals until the user chooses an authorized action.

Persist the **use server** resolution and protect it from future replays. Offer the existing correction transfer only when the applicable contract permits it and retain local work until destination confirmation. Tie queue changes to the same project/actor/target scope and preserve underlying receipts. Evidence must cover reconnection and reload. Never synthesize a conflict solely for acceptance reporting.
