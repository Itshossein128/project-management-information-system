# A.8.03 Phase 12 acceptance

Verified on 2026-12-10 on the isolated A.8.03 candidate with both review fixes. Categories A–D passed, including reporting schema checks and migration preservation and rollback.

| Criterion | Status | Evidence |
|---|---|---|
| SC-001 Duplicate prevention | Pass | Online and offline replay, canonical create receipts after later edits, concurrent rebuilds, one shared-machine contribution and persisted identity after browser reload. [Backend](backend.md) · [Browser](browser.md) |
| SC-002 Material reconciliation | Pass | Scoped live and stored document evidence, advisory balance, shared receipt and grouped totals, and matching warehouse digest during refresh, rebuild, initial approval, and correction approval. [Backend](backend.md) · [Browser](browser.md) |
| SC-003 Zero and unknown fidelity | Pass | Explicit numeric zero, unrecorded quantities, localized exports, and unknown shift person-hours when attendance is unassigned. [Backend](backend.md) · [Browser](browser.md) |
| SC-004 Source and correction integrity | Pass | Edited and removed sources, preservation of historical evidence, stale legacy correction rejection, and one official replacement after rebuild and resubmission. [Backend](backend.md) · [Browser](browser.md) |
| SC-005 Authorization and isolation | Pass | Safe date reads, scoped observation, separation of duties, project-scoped snapshot redaction, and derived-row mutation protection. [Backend](backend.md) · [Browser](browser.md) |
| SC-006 Verification evidence | Pass | 323 backend tests including the migration round-trip and both review regressions, 40 blueprint tables, frontend typecheck, and 2 bilingual Chromium scenarios. Existing repository-wide storage metadata drift is recorded with its exit code. [Schema](migration.md) · [Backend](backend.md) · [Typecheck](typecheck.md) · [Browser](browser.md) |
