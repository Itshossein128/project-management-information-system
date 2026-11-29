/speckit-specify

# A.8.01 — تطبیق گزارش واحدها با گزارش روزانه و پیشرفت

Carry `phase: A.8` and `taskId: A.8.01` through the specification, clarification, planning, implementation, QA, and delivery handoffs. Specify the remaining reconciliation journey for the selected delivery-plan row. Neighboring rows A.8.02–A.8.04 and the existing unit reporting and offline capabilities provide context. Reuse applicable specs, data contracts, and evidence. Identify which behavior needs a fix and which needs fresh acceptance evidence. Implement only missing work in the later implementation stage.

## DEF-A8-01-01 — Trace the daily report through to progress

- Specify how authorized unit supervisors, daily report approvers, and planning users can trace each eligible submitted or approved unit contribution through its daily aggregation and approved report to the corresponding progress result. Use the existing eligibility and approval rules. Establish the expected totals with a fixture and reconcile them against the approved activity source for the agreed metric and period.
- Distinguish draft, approved, and corrective versions and preserve their source lineage. Specify the expected effect of corrections on the official total. Verify source links, versions, and totals after browser reload.
- Verify role permissions and project isolation for the relevant view, approval, and reconciliation actions using an authorized actor, a role without the relevant permission, and a user outside the project.
- Require Stage 5 browser acceptance evidence of the full unit report → daily aggregation → approval → progress journey. Stage 1.2 browser evidence establishes the delivery-plan status. The A.1 fixture and data contract are reusable test inputs. Discovery reports no technical dependency blocker. If a required dependency is missing, identify the exact missing input and keep A.8.01 `remaining`.

## DEF-A8-01-02 — Resolve the progress measure and period

- Check authoritative product requirements for the applicable progress dimension (physical, financial, schedule, or a defined combination), reconciliation period and reporting date boundaries. Record the decision, source, and corresponding approved activity and daily report inputs. Treat code and retrieval hits as leads.
- If the contract remains undecided, include two targeted `[NEEDS CLARIFICATION]` questions covering the dimension and the period. Carry the unanswered decisions forward as blockers to planning the affected behavior. Keep expected totals conditional until the decisions are recorded.

## DEF-A8-01-03 — Verify offline retry and stale-data conflicts

- For this reconciliation journey, interrupt connectivity during a report submission, reconnect, and retry the same queued operation, including the case where the first submission succeeded and the response was lost. Use the existing sync contract to verify one logical result, no duplicate report row or receipt, and no double-counted daily or progress contribution. Check persisted results after reload.
- In a separate browser scenario, change the server version or source while an edit is queued offline. Verify that the user can see the stale-data or changed-source conflict and the available recovery action. Verify that retry preserves the current server data until the conflict is resolved under the applicable contract. Capture browser and persisted-result evidence.

## Sources and delivery gate

- Stage 1 discovery and QA: [Discovery](../../phase-a8-discovery/a8-01-discovery.json), [QA findings JSON](../../phase-a8-qa/a8-01-qa-findings.json), [QA findings report](../../phase-a8-qa/a8-01-qa-findings.md).
- Start with the discovery report’s source references and the [daily offline sync spec](../../../specs/037-daily-offline-sync/spec.md). Reuse the existing unit report, daily aggregation, and activity progress contracts where applicable. Cite primary sources for verified requirements and report discrepancies.
- Write technology-agnostic, testable requirements and measurable acceptance scenarios linked to all three defects. Record passed checks, gaps, and blockers against A.8.01 with evidence references. Missing or blocking evidence keeps this item `remaining`.
- Apply the [2026-11-24 owner decision](../../../specs/063-a1-employer-acceptance/spec.md). Velora agents own delivery-plan status based on verified evidence. Employer review occurs after deployment to https://www.toop-e-ghelgheli-2.ir/login, and feedback goes to the owner.
