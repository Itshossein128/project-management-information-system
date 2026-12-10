# Final Acceptance Evidence Reconciliation — A.8.01

- **Date**: 2026-12-07
- **Candidate Base Commit**: `40a463f3b760fc46fb1b620449233680b4638604` (dirty working tree with Waves 1–3 convergence changes)
- **Delivery-Plan Task**: `A.8.01` (`تطبیق گزارش واحدها با گزارش روزانه و پیشرفت`)
- **Current Delivery-Plan Status**: `remaining` (intentionally preserved in `apps/web/src/app/data/delivery-plan.ts` until external delivery gate & staging employer/site leadership UAT sign-off).

## Linked Evidence Records
- [Backend Regression Evidence](backend.md) — **69/69 passed** (59 core/sync/lineage/permission + 10 migration tests)
- [Migration Evidence](migration.md) — **PASSED** (`projects 0024` rollback/re-apply, DB `CheckConstraint`, 40/40 blueprint tables)
- [Typecheck Evidence](typecheck.md) — **PASSED** (`pnpm typecheck` exit 0, 0 diagnostics)
- [Browser Acceptance Evidence](browser.md) — **7/7 passed** across `a8-01-reconciliation.spec.ts`, `a8-01-offline-retry.spec.ts`, `a8-01-offline-conflict.spec.ts`

## Defect Reconciliation Against Success Criteria (`SC-001`–`SC-005`)

| Defect ID | Spec Criteria | Verification Summary | Local Verification Status | Remaining External Gate |
| --- | --- | --- | --- | --- |
| **DEF-A8-01-01** | US1, FR-001–FR-006, FR-009, **SC-001**, **SC-002**, **SC-005** | Full real-stack unit (`submitted` + `approved`) → daily rebuild/approval → official progress lineage verified in backend (22 A.8.01 tests + 26 A1-B02 tests) and browser (3 US1 Playwright tests including deep links, open/cancel/approve corrections, late-correction metadata, reload persistence, role matrix, cost/source redaction, SoD, and `AuditLog`). | **Verified locally (PASS)** | Staging deployment + employer/site UAT review on `toop-e-ghelgheli-2.ir` |
| **DEF-A8-01-02** | US1.2, US1.4, FR-004, FR-005, **SC-001**, **SC-002** | Exact Decimal formula verified: `72.50%` (default 40/60) and `75.00%` (contractual 50/50 via both progress card and `/projects/{id}/settings`), DB-level sum=100 `CheckConstraint` (`projects 0024`), zero-weight and incomplete-basis handling, four `Asia/Tehran` midnight boundaries, and Solar Hijri (`1406-03-01` / `1406/03/01`) ↔ Gregorian (`2027-05-22`) parity in FA/EN. | **Verified locally (PASS)** | Staging deployment + employer/site UAT review on `toop-e-ghelgheli-2.ir` |
| **DEF-A8-01-03** | US2, US3, FR-007–FR-009, **SC-003**, **SC-004** | Real `POST .../daily-reports/sync-operations/v2/` pre-send transport abort AND post-commit lost-response replay verified (1 receipt, 1 persisted row, 1 UI row, single `0.50` contribution → `86.25%` official progress after reload). Two-session real server `stale_target_revision` and `conflict_report_approved` verified with localized FA/EN reasons, keyboard-accessible **Use Server** and **Transfer to Correction** (with unauthorized denial), zero unintended overwrites, and reload persistence. | **Verified locally (PASS)** | Staging deployment + employer/site UAT review on `toop-e-ghelgheli-2.ir` |

## Caveats & External Gate Note
- All automated local checks (backend PostgreSQL/Redis pytest regressions, migration rollback/re-apply, `verify_blueprint_schema`, `pnpm typecheck`, and real-stack Playwright browser acceptance suites for US1/US2/US3) pass on the current candidate tree.
- Employer/site leadership UAT review on the staging environment (`https://www.toop-e-ghelgheli-2.ir/login`) is external to this local verification run; therefore `A.8.01` remains `remaining` in `apps/web/src/app/data/delivery-plan.ts` until the delivery gate promotes it.
