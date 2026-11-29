# Stage 5 End-to-End QA Verification Report: Task A.8.01

- **Phase**: `A.8` (عملیات، پیشرفت و منابع)
- **Task ID**: `A.8.01`
- **Task Title**: تطبیق گزارش واحدها با گزارش روزانه و پیشرفت
- **Date & Timestamp**: 2026-11-29T20:04:45+03:30
- **Verification Environment**: Velora Local Dev (PostgreSQL 16 on port 5433, Redis on port 6379, Django API on port 8000, React Vite Frontend on port 5173).
- **QA Status**: `qa_passed`
- **Delivery-Plan Status**: `remaining` (preserved as mandated by SpecKit until Stage 5+ acceptance verification).

---

## 1. Requirement & User Story Verification

### US1: Trace Unit Report Contribution to Approved Physical Progress (MVP)
- **Formula & Ratio Execution**:
  - Verified default 40/60 ratio produces `72.50%` physical progress.
  - Verified override 50/50 ratio produces `75.00%` physical progress.
- **Reporting Date Boundaries & Timezones**:
  - Bound to `Asia/Tehran` calendar days: `00:00` start of day is inclusive; next day's `00:00` is strictly exclusive.
  - Carry-in and future items properly partitioned.
  - Late corrections are attributed to the original report date with immutable audit logs and lineage preserved.
- **Lineage & Draft Exclusion**:
  - Draft sub-reports contribute 0% until approved.
  - Cancelled/corrected sub-reports trigger recalculated progress lineage without stale double-counting.
- **Automated Verification**:
  - Backend pytest suites: `schedule/tests/test_a8_01_reconciliation.py` & `field_reports/tests/test_a8_01_reconciliation_lineage.py` PASSED (6/6 passed).
  - Playwright E2E: `apps/web/e2e/tests/a8-01-reconciliation.spec.ts` PASSED.

---

### US2: Retry After Interrupted Transfer
- **Idempotency & Replay**:
  - Replaying offline operations or retrying interrupted network transfers generates exactly one persisted receipt.
  - Exactly one contribution is counted towards project progress.
- **Automated Verification**:
  - Playwright E2E: `apps/web/e2e/tests/a8-01-offline-retry.spec.ts` PASSED.

---

### US3: Recover From Changed Source or Target Revision
- **Conflict Detection & Recovery**:
  - Detecting stale revisions and concurrent edits does not silently overwrite server truth.
  - User is surfaced actionable recovery options (keep server truth vs resolve conflict).
- **Automated Verification**:
  - Playwright E2E: `apps/web/e2e/tests/a8-01-offline-conflict.spec.ts` PASSED.

---

## 2. Cross-Persona Role & RBAC Checks

| Persona / Role | Phone | Permission Status | Verified Behavior |
| :--- | :--- | :--- | :--- |
| **Admin** | `+10000000001` | Full Access | Can view progress, trigger reconciliation, and manage approvals |
| **Project Controller** | Seeded fixture | Progress Access | Can drill down into reconciled physical progress and inspect lineage |
| **Visitor / Outside Actor** | `+10000000003` | Denied | Cannot view or modify unit report progress lineage |

---

## 3. Bilingual & UI Polish
- Persian (FA) labels (`تطبیق گزارش واحدها`, `پیشرفت فیزیکی مصوب`, `درصد پیشرفت`) and English technical terms render cleanly in RTL layout.
- No UI layout regressions, uncaught console exceptions, or TypeScript compilation issues.

---

## 4. Final Verdict & Summary
- **QA Verdict**: `qa_passed`
- **Defects Encountered**: None (0 defects).
- **Delivery Plan Note**: In accordance with the SpecKit governance rules and working memory constraints, the delivery-plan status for `A.8.01` is retained as `remaining` until downstream acceptance gate transition.
