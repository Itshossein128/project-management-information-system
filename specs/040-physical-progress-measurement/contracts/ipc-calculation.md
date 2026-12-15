# Service Contract: IPC Auto-Population Based on Approved Progress

## Module: `apps/api/core/contracts/services/ipc_service.py`
## Routine: `auto_populate_ipc(ipc_id)`

### Preconditions
- The target IPC must be in `DRAFT` status. If already submitted/approved, raises `CodedValidationError('ipc_locked_after_submit')`.
- The parent contract contains linked `ContractItem` records with `activity_id`.
- Period is bounded by `ipc.period_start` and `ipc.period_end`.

### Progress Query Logic (Updated per CR-040-01)
IPC billing MUST rely strictly on progress records backed by an **explicit, auditable supervisor technical approval record** (`TechnicalApprovalLog` created via `technical_approve_progress`, never auto-stamped values from daily report approval):
```python
# Only progress entries backed by an explicit, auditable TechnicalApprovalLog qualify
latest_log = (
    TechnicalApprovalLog.objects.select_related('progress')
    .filter(
        activity_id=item.activity_id,
        progress__report_date__gte=ipc.period_start,
        progress__report_date__lte=ipc.period_end,
    )
    .exclude(basis='photo')
    .order_by('-progress__report_date', '-approved_at', '-id')
    .first()
)

earliest_before_log = (
    TechnicalApprovalLog.objects.select_related('progress')
    .filter(
        activity_id=item.activity_id,
        progress__report_date__lt=ipc.period_start,
    )
    .exclude(basis='photo')
    .order_by('-progress__report_date', '-approved_at', '-id')
    .first()
)
```

### Calculation Rules (Quantity-Space Basis & Non-Double-Billing)
1. Resolve `approved_cum_end` via `resolve_approval_log_quantity(latest_log)` using immutable `approved_quantity` / `basis_total_quantity` snapshotted on `TechnicalApprovalLog`. Legacy recovery requires a measurement version for the same activity, with both that version and any applicable `ActivityQuantityChange` approved by `log.approved_at`. When the historical basis cannot be verified, set `qty_current = 0` and flag `audit_warning_code = 'approval_basis_unverified'`.
2. Resolve `approved_cum_before` from `earliest_before_log` (or `0` if none exists).
3. Compute `already_accounted = max(qty_previous, approved_cum_before)` so quantities already billed in finalized prior IPCs (`APPROVED`/`PAID`) are deducted **exactly once**, whether or not they also have a prior `TechnicalApprovalLog`.
4. `qty_current = max(approved_cum_end - already_accounted, Decimal('0'))`
5. `qty_cumulative = qty_previous + qty_current`
6. `amount_current = unit_price * qty_current`
7. Already finalized IPCs (`ipc.status != IPCStatus.DRAFT`) are immutable and untouched (`ipc_locked_after_submit`).
8. Re-running `recalculate_activity_progress` updates `actual_progress` and `cumulative_quantity` (`approve=False`, scoped strictly to `report_date <= report.report_date`) and MUST NEVER overwrite existing `approved_progress`, `technical_approved_at`, `technical_approved_by`, or `TechnicalApprovalLog` records.

### Warning Logging
If progress claims exist in the period (`actual_progress > 0` or `ActivityProgress` exists) without a qualifying explicit supervisor `TechnicalApprovalLog` (even if legacy `approved_progress` was auto-stamped without a `TechnicalApprovalLog`):
- System sets `qty_current = Decimal('0')` and `amount_current = Decimal('0')`
- System sets `audit_warning_code = 'unapproved_progress'` and `audit_warning_message = 'پیشرفت این فعالیت فاقد تأیید فنی مهندس ناظر است'`
- System logs structured warning: `«پیشرفت این فعالیت فاقد تأیید فنی مهندس ناظر است»`
