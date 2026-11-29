# Implementation Plan: تطبیق گزارش واحدها با گزارش روزانه و پیشرفت

**Branch** `develop` | **Feature** `064-a8-unit-report-reconciliation` | **Date** 2026-11-29 | **Task** `A.8.01` | **Input** [Approved specification](spec.md)

## Summary

Complete the trace from the existing specialty-unit report through the approved project daily version to the official weighted physical progress for a Tehran reporting day. Build the official calculation as a project-scoped read through the existing progress surface. Reuse daily aggregation, lineage, measurement approval, and offline sync. Change their behavior only where a focused reproduction shows that A.8.01 cannot be satisfied by the existing path.

## Technical Context

- **Language and framework** — Python 3.12+, Django 4.2.11 and DRF, TypeScript, React Router 7 and Vite.
- **Storage** — PostgreSQL reports, provenance, receipts and approved project inputs. Existing browser IndexedDB queue and Redis for incumbent flows. The official calculation is derived, with no new persisted day totals.
- **Testing** — pytest on PostgreSQL, existing web test runner where applicable, and real-stack Playwright with two browser sessions. [Validation guide](quickstart.md)
- **Platform** — existing API and browser application, including the current unit and daily routes. Offline behavior uses the existing versioned sync contract.
- **Performance** — calculate for one project and one report day per request. Query approved versions and inputs in sets, filter by project and cutoff before aggregation, and inspect the plan on multi-day fixture data. The spec defines no new latency target.
- **Scope** — FR-001 through FR-009 for A.8.01. The broader reviews in A.8.02–A.8.04 retain their own acceptance scope.

## Constitution Check

Pre-design and post-design review pass for the proposed approach. Runtime checks are listed in the validation guide.

1. **Authorization** — scope resources at the server by project, membership, effective permission, and organization. Apply the named administrator observation exception only to general operational reads. Use existing sensitive-field checks for cost bases and unit-level source links. Enforce separation of duties on the existing approval path.
2. **Integrity** — derive the result from one effective approved date version and immutable source lineage. Preserve legitimate historical records and trace input changes through schedule, activity log, imports, existing reports, and exports. Test an additive settings change against existing project data.
3. **Locale** — use one logical report date, Tehran midnight boundaries, Persian/English display, and localized conflict and missing-data messages. Exercise both locales in the browser.
4. **Safe mutations** — project settings and report approvals use existing authorization and audit paths. Correction and offline recovery preserve the last approved evidence and limit changes to explicit permitted actions.
5. **Minimal architecture** — extend existing services and views. Keep the new read separate from legacy KPI meanings and reuse one version selector for the new value and its drill-down.
6. **Evidence** — preserve the distinction between design review, focused tests, migration checks, and full browser acceptance. Keep the item `remaining` while verification is outstanding.
7. **Accessibility** — reuse existing navigation, provenance disclosure, form, and conflict controls with keyboard and text feedback.

## Project Structure

- [Research and decisions](research.md)
- [Data model and lifecycle](data-model.md)
- [Progress and provenance contract](contracts/progress-reconciliation.md)
- [Unit, daily, and offline journey contract](contracts/daily-offline-journey.md)
- [Quickstart and acceptance evidence](quickstart.md)

```text
apps/api/core/
├── field_reports/     # version selection, daily summary and provenance
├── schedule/          # progress read, measurement and baseline inputs
├── cost_control/      # approved activity-level planned cost
├── projects/          # project-scoped configuration and authorization
└── sub_reports/       # existing unit lifecycle, offline sync and receipts
apps/web/src/
├── app/routes/        # daily report and project progress entry points
├── app/lib/           # API bindings and existing sync and offline recovery
└── components/       # unit forms, daily provenance and progress view
apps/web/e2e/          # browser acceptance on a labeled synthetic fixture
```

## Implementation approach

1. Extend the isolated A.1-derived fixture with explicit activity identifiers, financial and schedule bases, unit and approval actors, approved and corrective report versions, and neighboring days. Verify what works through the current routes and capture focused failing tests for demonstrated gaps.
2. Add the official project/day read and an authorized provenance projection. Source only approved unit-derived quantities on the effective daily versions through the selected day. Resolve approved schedule, measurement, cost and ratio inputs in one consistent read. Use decimal arithmetic and represent unavailable inputs explicitly.
3. Wire the value and source chain into existing project progress and daily report views. Use current project settings for the contractual ratio, with an audit log for changes. Preserve existing request/response fields through additive changes.
4. Run the connected unit, daily, progress, correction, permission and offline journeys. A demonstrated offline gap uses the existing v2 receipt or recovery path. [Acceptance guide](quickstart.md)

## Delivery evidence

- **DEF-A8-01-01** — FR-001–FR-006 and FR-009. Test complete source navigation, correction and authorization in the real stack.
- **DEF-A8-01-02** — FR-004 and FR-005. Prove 72.5% and 75% examples, cumulative carry-in, date cutoff, and late correction attribution.
- **DEF-A8-01-03** — FR-007–FR-009. Prove same-operation replay, persisted receipts, and conflicts from real concurrent source changes.

Phase 1 ends at design review. Stage 5 owns browser acceptance and records product status against the delivery plan. [Stage 1.2 findings](../../output/phase-a8-qa/a8-01-qa-findings.md)
