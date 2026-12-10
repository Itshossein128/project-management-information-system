# Feature Specification: Resolve Resource Discrepancies, Duplicate Records, Zero-vs-Unknown Semantics, and Changed-Source Integrity (`A.8.03`)

**Branch**: `067-a8-resource-discrepancies` (working branch `develop`)

**Created**: 2026-12-08

**Status**: Ready for Implementation

**Delivery Identity**: Phase `A.8` (Operations, Progress & Resources) | Task `A.8.03` | Delivery-Plan Row: `رفع اختلاف منابع و اطلاعات تکراری` (currently `remaining` until all acceptance criteria are verified with fresh evidence on the final candidate)

**Input**: User description: "A.8.03 — Resolve Resource Discrepancies, Duplicate Records, Zero-vs-Unknown Semantics, and Changed-Source Integrity (`رفع اختلاف منابع و اطلاعات تکراری`): eliminate and prevent duplicate resource rows, sync receipts, and provenance contributions; reconcile materials against project-scoped warehouse documents with advisory stock separation; deduplicate machinery by stable identity and surface hour conflicts/unknowns; aggregate labor with accurate counting labels and actual shift durations; enforce strict measured-zero vs. unset/unknown semantics; maintain changed-source and correction lineage integrity; and enforce server-side project/organization authorization and derived-row read-only protection."

---

## Scope Boundaries

### In Scope (`A.8.03`)

1. **Zero duplicate rows, sync receipts, and derived contributions across resources**: Eliminating and preventing duplicate labor, machinery, material, and activity entries, duplicate sync operation receipts, and duplicate provenance contributions during repeated online submissions, repeated daily summary rebuilds, concurrent edits or rebuilds, offline replays, and correction cycles.
2. **Resource reconciliation across materials, machinery, and labor**:
   - **Materials**: Document-anchored reconciliation against project-scoped warehouse documents (`match`, `mismatch`, `insufficient_data`) with explicit separation from advisory overall warehouse stock balance; accurate handling of receipts, consumption/issues, returns, and waste without silently fabricating matches, mixing non-receipts into the main receipt table, or duplicating stock effects.
   - **Machinery**: Identity-based deduplication when the same registered equipment item is referenced across rows or specialty units on the same project day, preventing double-counted equipment counts while preserving unknown operating/downtime/repair hours distinct from measured `0` and surfacing conflicting or mixed known/unknown hours explicitly.
   - **Labor**: Accurate multi-unit aggregation with clear distinction between unique headcount (persons), person-shifts / activity headcount sums, person-days (only when unique attendance is established), and person-hours; preserving missing shift working duration as unknown rather than assuming planned or default hours.
3. **Strict Zero vs. Unset/Unknown Preservation**: Across unit forms, daily summaries, resource reconciliation views, and exports, explicitly measured `0` / `0.00` remains numeric zero, whereas unrecorded/unset/not-measured values remain visibly labeled as unknown/unrecorded in Persian and English and are never silently coerced into `0` in totals or discrepancy calculations.
4. **Changed-Source Integrity & Discrepancy Visibility**: When a contributing specialty-unit report or referenced warehouse document changes (edited while eligible, row deleted, corrected, cancelled, rejected, soft-deleted, or superseded), rebuilding or viewing the daily summary and resource reconciliation updates totals and statuses, cleans up obsolete derived rows and stale provenance links, protects approved snapshots from silent overwrite while surfacing source drift, preserves historical provenance, and communicates genuine discrepancies clearly in Persian (FA) and English (EN).
5. **Authorization, Project/Organization Isolation & Safe Mutations**: Enforcing server-side project membership, role permissions, separation of duties, bounded administrative read-only observation rules, cross-project isolation, and read-only protection of derived summary rows across all resource reconciliation and remediation paths.

### Out of Scope

- Weighted physical progress calculation formulas and progress-weighting acceptance (`A.8.01`, covered by `064-a8-unit-report-reconciliation`).
- General offline capture, 10+ operation auto-reconnect, and approved-report offline conflict workflows (`A.8.02`, covered by `065-a8-offline-reconnect`).
- Final site-leadership operational walkthrough and employer acceptance sign-off (`A.8.04`).
- New standalone warehouse kardex or stock-management user interfaces beyond existing resource reconciliation and discrepancy views, unless explicitly required to resolve a verified discrepancy.
- Reintroducing any standalone parallel specialty-report authoring workflow or raw project-level operational daily-report entry.

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Eliminate & Prevent Duplicate Resource Rows, Receipts, and Aggregated Contributions (Priority: P1)

A technical-office engineer and site supervisor submit, edit, re-sync, and rebuild daily reports containing labor, machinery, material, and activity entries across multiple specialty units on the same project day. Whether mutations arrive via rapid double-submission, offline replay of a previously processed operation, overlapping rebuild requests, or multiple units reporting on the same project day (including shared equipment identity), every valid operational entry and contribution appears strictly once with complete, auditable provenance, and derived daily summary sections reject direct manual or injected edits.

**Why this priority**: Duplicate resource rows, duplicate sync receipts, or double-counted provenance contributions inflate labor, equipment, and material totals, directly undermining operational and contractual trust.

**Independent Test**: Submit overlapping and retried unit resource entries—including repeated online submissions, replayed offline operations carrying the same operation identity, repeated and concurrent daily summary rebuilds, and same-equipment references across two specialty units—on a clearly labeled synthetic project day, then inspect persisted records, daily summary totals, provenance links, and post-reload UI state.

**Acceptance Scenarios**:

1. **Given** identical or replayed resource mutations (such as an online double-submit or an offline replay carrying the same logical operation identity), **When** processed by the system, **Then** exactly one resource row, one sync receipt, and one derived daily summary contribution exist, with zero duplicate rows or inflated totals after browser reload.
2. **Given** two specialty units reporting on the same project day, including a shared equipment item with a stable project identity and repeated or concurrent daily summary rebuilds, **When** daily aggregation runs multiple times, **Then** each eligible source row contributes strictly once, identity-based equipment deduplication prevents double-counting of the shared machine, and provenance accurately lists every contributing unit, version, and source row without last-source-wins displacement.
3. **Given** an attempt to directly create, edit, delete, or inject rows into derived daily summary resource sections (via the user interface, single-row or bulk mutation paths, offline sync, or legacy entry points), **When** submitted, **Then** the server rejects the direct mutation with a clear localized read-only error and preserves authoritative unit-report lineage untouched.

---

### User Story 2 — Reconcile Material Entries Against Warehouse Documents & Surface True Discrepancies (Priority: P1)

A project controller or warehouse reviewer inspects daily material receipts, consumption/issues, returns, and waste alongside referenced warehouse documents to identify genuine quantity or unit discrepancies versus missing documentation, without confusing overall warehouse stock balances for document proof and without exposing documents from other projects.

**Why this priority**: Material claims and site-to-warehouse accountability depend on verifying reported site quantities against concrete project-scoped warehouse documents rather than fabricating matches from general historical stock balances.

**Independent Test**: On one project day, record daily material rows covering five cases—(1) exact quantity and unit match against a project-scoped warehouse document, (2) quantity mismatch against a project-scoped warehouse document, (3) incompatible measurement unit against a project-scoped warehouse document, (4) missing or deleted warehouse document reference or an unset/unmeasured quantity, and (5) a warehouse document reference belonging to another project—alongside receipt, consumption, return, and waste rows; trigger reconciliation and verify statuses, evidence links, receipt-only main table isolation, explicitly labeled advisory stock display, and post-reload persistence in Persian and English.

**Acceptance Scenarios**:

1. **Given** a daily material row referencing a valid same-project warehouse document with a compatible measurement unit and equal quantity, **When** reconciliation runs, **Then** the row is marked `match` with traceable evidence linking to that specific document, while overall warehouse stock balance is shown only as an explicitly labeled advisory cross-check and never as the reconciliation proof.
2. **Given** a daily material row whose reported quantity differs from the referenced same-project warehouse document, **When** reconciliation runs, **Then** the discrepancy is explicitly flagged as `mismatch` displaying both the reported quantity and the warehouse document quantity without silently overwriting either source.
3. **Given** a daily material row with no warehouse document reference, a missing or deleted document, a document belonging to another project, an unrecorded/unset quantity, or an incompatible measurement unit relative to the referenced document, **When** reconciliation runs, **Then** the row is never fabricated as a `match` and never coerced to `0`: missing/unresolvable/cross-project/unrecorded cases are marked `insufficient_data`, unit incompatibility is explicitly flagged as a discrepancy or insufficient comparison basis rather than comparing raw numeric values blindly, and cross-project document references are never resolved or disclosed.
4. **Given** a daily report containing material receipts alongside consumption/issues, returns, and waste, **When** the project daily summary is viewed, **Then** only verified real site receipts appear in the main daily materials table, while consumption/issues, returns, waste, and their reconciliation details remain traceable in visible details and reconciliation views without duplicating stock effects.
5. **Given** a referenced warehouse document or unit material row is later updated, corrected, cancelled, or deleted, **When** reconciliation or summary rebuild runs on an editable daily summary, **Then** the reconciliation status, receipt-resolution indicator, and discrepancy details refresh accurately to reflect the changed source.

---

### User Story 3 — Preserve Zero vs. Unset/Unknown Semantics Across All Resource Sections (Priority: P1)

A site engineer and QA auditor review daily activities, labor, machinery, and materials where some measurements are explicitly `0` (such as zero downtime, zero waste, or zero measured output) while others were not recorded (such as missing shift working duration, unknown machine operating hours, or unmeasured activity/material quantity). Across all screens, summaries, reconciliation views, and exports in both Persian and English, numeric zero remains `0` while unrecorded values remain visibly labeled as unknown/unrecorded and never corrupt totals or mislabel labor counts.

**Why this priority**: Silently coercing unknown operational readings into `0` hides missing field data, distorts resource utilization and reconciliation results, and creates false contractual precision.

**Independent Test**: Populate a controlled project day containing explicit `0` / `0.00` values alongside unset/unknown values across activities, labor shift durations, machinery operating/downtime/repair hours (including mixed known/unknown hours for the same equipment across units), and materials; inspect unit views, daily summary views, reconciliation panels, and exports in both Persian and English.

**Acceptance Scenarios**:

1. **Given** explicitly measured zero values (`0` / `0.00`) in activities, machinery operating/downtime/repair hours, or domain-valid material entries (such as zero waste or zero measured quantity), **When** saved, aggregated, reconciled, and rendered, **Then** they remain numeric zero (`0`) across unit forms, daily summaries, reconciliation views, and exports, while domain-invalid non-positive values (such as negative counts or zero/negative concrete pour volumes) continue to be rejected with explicit localized errors.
2. **Given** unrecorded, unset, or explicitly not-measured resource values—including unset activity quantities, missing shift working durations for person-hours, unknown machinery operating/downtime/repair hours, and unrecorded material quantities—**When** aggregated, reconciled, and displayed, **Then** they remain visibly labeled as unknown/unrecorded in Persian and English, never coerce silently into `0`, never substitute planned or default shift hours, and never misrepresent an unknown total as `0`.
3. **Given** multi-unit labor rows aggregated without unique-person attendance deduplication, **When** labor totals are displayed in summaries, resource views, or exports, **Then** summed row counts are labeled accurately (distinguishing unique headcount, person-shifts / activity headcount sums, person-days, and person-hours) and are never mislabeled as unique persons or person-days (`نفرروز`).

---

### User Story 4 — Maintain Consistency When Upstream Sources Change, Are Superseded, or Are Removed (Priority: P1)

A discipline supervisor edits an eligible unit report, deletes a previously reported resource row, opens and cancels a correction draft on an approved report, or approves a replacement correction with changed or removed resource rows; a daily reviewer and security auditor verify that the daily summary, resource reconciliation, version history, and access controls stay completely consistent after reload.

**Why this priority**: Field corrections, cancellations, and row removals are routine daily operations; leaving orphaned derived rows, stale reconciliation mismatches, unapproved draft leakage, or weak authorization breaks both auditability and tenant/project security.

**Independent Test**: Starting from an aggregated project day with contributions from two units, (a) edit a resource quantity in one eligible unit, (b) remove a resource row in a unit, (c) open and cancel a correction draft on an approved report, (d) approve a replacement correction modifying and removing resource rows, and (e) attempt read/reconcile/write operations across authorized member, unauthorized member, outside-project user, and read-only organizational observer roles; verify totals, orphan cleanup, lineage history, and role-based enforcement after browser reload.

**Acceptance Scenarios**:

1. **Given** an eligible contributing unit report whose resource row is edited or deleted (or whose unit report is rejected or soft-deleted) while the daily summary is editable, **When** the daily summary rebuilds, **Then** updated quantities replace old values, deleted or ineligible rows and their obsolete provenance links are removed cleanly, and zero orphaned or duplicate derived rows remain.
2. **Given** an approved daily report for which an unapproved correction draft is opened and later cancelled, **When** inspected before and after cancellation, **Then** unapproved draft resource changes never alter official current totals, approved snapshots, or official reconciliation outcomes, and cancelling the draft restores the exact prior approved version, totals, and provenance cleanly.
3. **Given** an approved replacement correction that modifies or removes a resource row, **When** approved, **Then** the successor version's resource totals apply strictly once as the current official state, prior superseded rows are excluded from current totals while preserved in version history with their provenance intact, and resource discrepancies recalculate against the current approved version.
4. **Given** an upstream unit report or referenced warehouse document changes after a daily summary is already approved, **When** authorized users inspect the approved daily summary, **Then** the immutable approved snapshot is never silently overwritten and a clear changed-source / drift warning is surfaced until an authorized correction cycle is executed.
5. **Given** an unauthorized project member, an outside-project user, or a read-only organizational observer attempting to inspect restricted resource details or trigger reconciliation, rebuild, or remediation writes (through UI or direct requests), **When** evaluated by the system, **Then** server-side authorization enforces active project membership, required permissions, organization boundaries, and separation of duties, rejects all unauthorized mutations, and prevents sensitive or cross-project data disclosure.

---

### Edge Cases

- **Valid empty eligible unit report**: A specialty unit submits or approves a valid empty report (zero resource rows) on a day where another unit reports rows; summary completeness and provenance record both units accurately without dropping the empty unit's attribution or creating synthetic zero resource rows.
- **Conflicting or mixed known/unknown machinery hours across units**: Two units report the same registered equipment item on the same day with conflicting statuses, conflicting operating/downtime hours (including combined hours exceeding 24 hours in a day), or one unit recording numeric hours while the other leaves hours unknown; all unit source rows remain intact, the equipment item is counted once, and the daily summary explicitly surfaces the discrepancy or unknown-hours state rather than silently summing into an invalid total, dropping the unknown reading, or coercing unknown to `0`.
- **Incompatible measurement units in material reconciliation**: A reported material row uses a measurement unit incompatible with the unit on its referenced warehouse document (e.g., bags vs. cubic meters without a defined conversion); reconciliation flags the unit mismatch as a discrepancy / insufficient comparison basis rather than comparing raw numeric magnitudes blindly.
- **Warehouse document updated or deleted after prior reconciliation**: A previously matched receipt's warehouse document is later edited to a different quantity or deleted; re-running reconciliation or rebuilding an editable daily summary detects the upstream document change (never short-circuiting as unchanged) and transitions the row cleanly to `mismatch` or `insufficient_data` while clearing stale verified-receipt state.
- **Concurrent rebuilds, sync replays, or correction requests**: Multiple rapid concurrent summary rebuilds, concurrent offline sync replays of the same operation identity, or concurrent correction openings on the same project day serialize transactionally so the outcome converges idempotently with zero duplicate rows, zero duplicate receipts, zero duplicate provenance links, and at most one open correction draft.
- **Domain-invalid zeros vs. valid measured zeros**: Preserving measured `0` / `0.00` for valid resource quantities, zero downtime, or zero waste MUST NOT weaken positive-only validation where zero or negative numbers are physically or contractually invalid (such as negative labor/status counts, negative material quantities, or non-positive concrete pour volumes).
- **Bilingual and accessible discrepancy communication**: All discrepancy statuses (`match`, `mismatch`, `insufficient_data`), duplicate/changed-source/drift warnings, machinery conflict indicators, labor counting labels, and zero-vs-unknown badges are clearly worded in both Persian (FA) and English (EN), keyboard-accessible, and conveyed through text and structure rather than color alone.

---

## Requirements *(mandatory)*

### Functional Requirements

#### Duplicate Prevention, Idempotency & Derived-Row Protection

- **FR-001**: Repeated or replayed resource mutations—including online double-submissions, offline replays carrying the same logical operation identity, and repeated row creations carrying the same client row identity—MUST result in at most one persisted resource record (across activities, labor, machinery, and materials), one sync receipt, and one derived summary contribution, with zero duplicate rows or inflated totals after reload. [US1.1]
- **FR-002**: Daily summary aggregation for a given project and report date MUST be atomic, deterministic, and idempotent under repeated or concurrent execution: unchanged eligible sources MUST yield identical derived resource rows, totals, completeness metadata, and provenance with zero duplicate contributions while preserving authorized project-level overrides and management opinion. [US1.2, Edge Cases]
- **FR-003**: Every derived resource row and multi-source aggregated total in the project daily summary MUST preserve complete provenance identifying every contributing specialty unit, unit report, version, and source row; combining contributions from multiple units MUST retain the full set of contributors and MUST NOT overwrite earlier contributors with the latest source. [US1.2]
- **FR-004**: Derived operational resource rows in the project daily summary MUST remain strictly read-only across all entry points (user interface, single-row updates, bulk/batch mutations, offline sync, and legacy paths); any direct attempt to create, modify, delete, or inject rows into derived summary resource sections MUST be rejected server-side with a localized read-only error while preserving unit-report lineage. [US1.3]

#### Material Reconciliation & Warehouse-Document Integrity

- **FR-005**: Daily material records MUST independently preserve receipts, consumption/issues, returns, and waste as distinct transaction types; the project daily summary's main materials table MUST display only verified real site receipts, while consumption/issues, returns, waste, and reconciliation details MUST remain accessible in visible details and reconciliation views without duplicating stock effects or silently converting generic rows into receipts. [US2.4]
- **FR-006**: Material reconciliation MUST evaluate each daily material row against the specific project-scoped warehouse document referenced by that row and produce one of three stable, language-independent statuses—`match` (same-project document resolved with compatible unit and equal quantity), `mismatch` (same-project document resolved with compatible unit and differing quantity, displaying both reported and document quantities without silently overwriting either source), or `insufficient_data` (missing reference, unresolvable or deleted document, cross-project reference, unrecorded/unset quantity, or document lacking usable quantity)—with traceable evidence linking to the resolved document when present. [US2.1, US2.2, US2.3]
- **FR-007**: Overall warehouse inventory balance MAY be presented ONLY as an explicitly labeled advisory cross-check; global stock balance MUST NEVER serve as the reconciliation basis or fabricate a `match` when a specific referenced warehouse document is missing, deleted, or incompatible. [US2.1, US2.3]
- **FR-008**: When a daily material row and its referenced warehouse document have incompatible measurement units, reconciliation MUST NOT compare raw numeric quantities blindly and MUST explicitly flag the unit incompatibility as a discrepancy or insufficient comparison basis with clear localized feedback. [US2.3, Edge Cases]
- **FR-009**: A warehouse document reference belonging to another project MUST NEVER be resolved, matched, or disclosed (including revealing its existence); reconciliation MUST treat cross-project references strictly as `insufficient_data` within the authorized project boundary. [US2.3]

#### Machinery Deduplication & Labor Counting Semantics

- **FR-010**: When the same equipment item with a declared stable project identity is referenced across multiple rows or specialty units on the same project day, daily aggregation MUST deduplicate by equipment identity so the machine is counted strictly once in daily status counts while preserving provenance links to every contributing unit and source row; equipment rows declared by type only (without a stable identity) MUST continue to aggregate by type without false deduplication. [US1.2]
- **FR-011**: When the same registered equipment item is reported across rows or units on the same project day with conflicting status classifications, conflicting operating/downtime/repair hours (including combined hours exceeding 24 hours in a day), or mixed recorded and unrecorded/unknown hours, the system MUST preserve all underlying unit source rows intact and explicitly surface the discrepancy or unknown-hours state in the daily summary rather than silently summing into an invalid total, discarding the unknown reading, or coercing unknown hours to `0`. [US3.2, Edge Cases]
- **FR-012**: Multi-unit labor aggregation MUST sum eligible labor contributions accurately by job title, category, and contractor while preserving multi-source provenance; labor totals across unit views, daily summaries, resource views, and exports MUST clearly distinguish unique headcount (persons), person-shifts / activity headcount sums, person-days (only when unique attendance deduplication is established), and person-hours in both Persian and English, and MUST NEVER mislabel multi-unit row sums as unique persons or person-days (`نفرروز`). [US3.3]
- **FR-013**: Labor person-hours MUST be calculated strictly from recorded actual working durations of worked shifts; whenever a worked shift's actual working duration is missing or unrecorded, the system MUST preserve both the duration and resulting person-hours as unknown/unrecorded and MUST NEVER assume planned or default shift hours. [US3.2]

#### Strict Zero vs. Unset/Unknown Semantics

- **FR-014**: Explicitly measured numeric zero values (`0` / `0.00`) in activities, machinery operating/downtime/repair hours, and domain-valid material entries (such as zero downtime, zero waste, or zero measured quantity) MUST be accepted and preserved as numeric zero (`0`) across unit forms, daily summaries, resource reconciliation views, and exports, while continuing to reject domain-invalid non-positive values (such as negative counts, negative material quantities, or non-positive concrete pour volumes). [US3.1]
- **FR-015**: Unrecorded, unset, or explicitly not-measured resource values—including unset activity quantities, missing shift working durations, unknown machinery operating/downtime/repair hours, and unrecorded material quantities—MUST remain visibly labeled as unknown/unrecorded in both Persian and English across unit forms, daily summaries, reconciliation views, and exports, MUST NEVER silently coerce into `0`, and MUST NOT cause an unknown or incomplete aggregate total to be misrepresented as `0`. [US3.2]

#### Changed-Source Integrity, Lineage & Discrepancy Refresh

- **FR-016**: When an eligible contributing unit report is edited, has a resource row deleted, is rejected, or is soft-deleted while the daily summary is editable, rebuilding the daily summary MUST update affected resource totals, cleanly remove obsolete derived rows and stale provenance links, and update completeness metadata with zero orphaned or duplicate rows remaining. [US4.1]
- **FR-017**: When a referenced warehouse document is updated, corrected, cancelled, or deleted after a prior reconciliation or summary build, re-running reconciliation or rebuilding an editable daily summary MUST detect the changed warehouse source (never falsely treating the summary as unchanged) and refresh reconciliation status, verified-receipt state, and discrepancy details accurately. [US2.5, Edge Cases]
- **FR-018**: Opening an unapproved correction draft on an approved report MUST NEVER alter or corrupt official current totals, approved snapshots, or official reconciliation outcomes. Cancelling an unapproved correction draft MUST atomically restore the exact prior approved version, totals, and provenance. Approving a replacement correction MUST apply the successor version's resource rows strictly once in current totals, exclude superseded rows from current totals while preserving prior versions and provenance in version history, and recalculate discrepancies against the current approved version. [US4.2, US4.3]
- **FR-019**: A valid eligible unit report containing zero operational rows alongside another contributing unit report MUST remain represented in completeness and provenance records without losing attribution or fabricating synthetic zero resource rows. [Edge Cases]
- **FR-020**: Modifying a contributing unit report or referenced warehouse source after a daily summary is approved MUST NOT silently alter the immutable approved snapshot; the system MUST surface a clear changed-source / drift warning until an authorized correction cycle is performed. [US4.4]

#### Authorization, Isolation & Bilingual Accessibility

- **FR-021**: All resource reads, discrepancy inspections, reconciliation executions, summary rebuilds, and correction/remediation mutations MUST enforce server-side authentication, active project membership, required project permissions, strict project and organization boundaries, and separation of duties between preparer/submitter and approver. Any bounded read-only administrative observation MUST remain strictly inside the administrator's organization, MUST NEVER authorize mutations or reconciliation writes, and MUST NEVER disclose restricted sensitive information without its own explicit permission. [US4.5]
- **FR-022**: All discrepancy statuses (`match`, `mismatch`, `insufficient_data`), duplicate/changed-source/drift warnings, machinery conflict indicators, labor counting labels, and zero-versus-unknown badges MUST be localized clearly in both Persian (FA) and English (EN) while keeping underlying status and error codes language-independent; all status indicators and interactive controls MUST be keyboard-accessible and MUST NOT rely on color alone. [US2, US3, Edge Cases]

### Key Entities *(include if feature involves data)*

- **Unit Resource Entry**: An authoritative operational record owned by a specialty-unit daily report for a specific project and report date—covering executed activities, labor (category, job title, contractor, counts, overtime), machinery (equipment type, optional stable equipment identity, five status counts, optional operating/downtime/repair hours, controlled stoppage reason), and materials (transaction kind: receipt, consumption/issue, return, or waste; quantity; unit; supplier/location; optional warehouse document reference)—carrying a stable source identity and explicit measured-zero versus unset/unknown state.
- **Sync Operation Receipt**: An idempotent server-recorded acknowledgement binding a logical client operation identity and stable row identity to its persisted server outcome so repeated submissions or offline replays never create duplicate rows, versions, or summary contributions.
- **Derived Summary Resource Row & Multi-Source Provenance**: A strictly read-only operational row in a project daily summary derived from eligible current unit reports, linked to a complete multi-source provenance set naming every contributing unit, unit report, version, source row, and contribution value.
- **Material Reconciliation Record**: A traceable comparison result pairing a daily material row with its referenced project-scoped warehouse document (when resolvable), recording the reconciliation status (`match`, `mismatch`, or `insufficient_data`), unit compatibility, reported versus document quantities, document evidence reference, check timestamp, and a strictly separate advisory global stock balance cross-check.
- **Equipment Identity & Conflict State**: A project-scoped registered equipment identity used to deduplicate daily machine counts across rows and units, paired with conflict/unknown-hours visibility when contributing sources disagree on statuses, exceed 24 combined daily hours, or mix known and unknown hour readings.
- **Worked Shift Duration & Labor Metric**: The actual recorded working duration for each worked shift (treated as unknown if missing) together with bilingually distinguished labor metrics (unique headcount, person-shifts / activity headcount sum, person-days, and person-hours).
- **Correction Lineage & Source-Drift State**: The versioned relationship between an immutable approved daily summary, any open or cancelled correction draft, and an approved successor revision, together with source-drift detection signaling when an upstream unit report or warehouse document has changed after approval.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001 (Zero Duplicates)**: Across repeated online submissions, offline/online replays of identical operation identities, concurrent rebuilds, and multi-unit daily aggregations (including shared registered equipment) on the test dataset, **0** duplicate resource rows (labor, machinery, materials, activities), **0** duplicate sync receipts, and **0** duplicate provenance contributions are persisted or rendered after browser reload. [US1, FR-001–FR-004, FR-010]
- **SC-002 (Resource Reconciliation Accuracy)**: **100%** of tested material reconciliation cases (`match`, `mismatch`, `insufficient_data`, incompatible measurement units, cross-project document rejection, receipt-only main table separation from consumption/returns/waste, and upstream document/row updates) resolve accurately against project-scoped warehouse documents, with advisory stock balance strictly separated from document proof and **0** cross-project document disclosures. [US2, FR-005–FR-009, FR-017]
- **SC-003 (Zero vs. Unknown Fidelity)**: **100%** of explicit measured `0` / `0.00` entries remain numeric zero and **100%** of unset/unmeasured entries (including unknown machinery operating/downtime hours, conflicting/mixed machinery hours, missing shift working durations, and unrecorded material/activity quantities) remain visibly labeled as unknown/unrecorded without silent coercion to `0`—and **0** multi-unit labor row sums are mislabeled as unique persons or `نفرروز`—across unit forms, daily summaries, reconciliation views, and exports in both Persian and English. [US3, FR-011–FR-015, FR-022]
- **SC-004 (Changed-Source Consistency)**: After eligible unit-report edits, resource row deletions, unit rejections/soft-deletions, cancelled correction drafts, and approved replacement corrections, **100%** of current resource totals match independent recalculation from eligible current sources, **0** orphaned derived rows or stale provenance links remain, **0** approved snapshots are silently overwritten on upstream changes, and historical version provenance remains auditable after browser reload. [US4, FR-016–FR-020]
- **SC-005 (Governance & Access Control)**: **100%** of tested authorization scenarios (authorized project member, unauthorized project member, outside-project actor, bounded read-only organizational observer, separation-of-duties conflict, and direct mutation of derived summary rows) enforce server-side project/organization isolation and derived read-only protection with **0** unauthorized writes or sensitive/cross-project disclosures. [US1.3, US4.5, FR-004, FR-021]
- **SC-006 (Evidence-Based Verification)**: Separate, reproducible verification evidence on the final changed candidate is recorded for server-side automated regression tests, schema/migration preservation checks (if any schema change is required), client static type verification, and real-stack bilingual browser end-to-end scenarios covering all acceptance criteria before updating `A.8.03` delivery status from `remaining`. [FR-001–FR-022]

---

## Assumptions

- **Existing Domain Foundations Reused**: The existing specialty-unit source-of-truth workflow (`032`), structured daily sections and aggregation engine (`033`), unset-quantity validation codes (`036`), versioned idempotent offline sync (`037`, `065`), ratified `A.1` data contract (`057`), revision/lineage lock (`058`), and reference-form parity (`059`) are extended in place rather than replaced by parallel implementations.
- **Synthetic Reference-Day Test Data**: Acceptance and verification scenarios build on clearly labeled synthetic project-day data compatible with the `A.1` reference-day contract (`SIM-A1-001` / `1406-03-01` or dedicated clearly labeled synthetic `A.8.03` test fixtures) and never rely on destructive actions against production records.
- **No Unapproved Warehouse Redesign**: Reconciliation resolves against existing project-scoped warehouse document records and advisory stock balances; building a brand-new warehouse kardex or stock-management module is outside `A.8.03` unless a specific verified discrepancy proves an unavoidable gap.
- **Independent Unit vs. Daily Approval (`C09`)**: Unit-report `submitted`/`approved` eligibility and daily-summary approval remain independent per the ratified `A.1` data contract; `A.8.03` preserves this contract without altering approval semantics.
- **Delivery Status Governance**: `A.8.03` remains marked `remaining` in the delivery plan until fresh verification evidence across all required categories (SC-001 through SC-006) passes on the final candidate.

---

## Reference Sources & Governance

- **Delivery Plan & Work-Package Definition**: `apps/web/src/app/data/delivery-plan.ts` (`A.8.03` — `رفع اختلاف منابع و اطلاعات تکراری`), `output/delivery-plan-2026-11-03/delivery-plan.md`, `output/delivery-plan-2026-11-03/work-packages.csv`.
- **Controlling Upstream Specifications & Domain Contracts**:
  - `specs/032-unit-report-source-truth/spec.md` — Canonical six-unit taxonomy, unit-page source of truth, eligibility rules, and deterministic summary rebuild.
  - `specs/033-daily-sections-grid/spec.md` — Structured unit sections, machinery identity deduplication, receipt-only main materials table, and document-anchored material reconciliation.
  - `specs/036-validation-codes-unset-semantics/spec.md` — Stable validation codes and explicit zero vs. unset presentation.
  - `specs/037-daily-offline-sync/spec.md` & `specs/065-a8-offline-reconnect/spec.md` — Idempotent operation receipts, duplicate prevention, and conflict recovery.
  - `specs/057-a1-b01-data-contract/spec.md` — Ratified `C01`–`C10` decisions including measured zero vs. unset (`C02`), worked-shift durations and labor counting semantics (`C03`, `D07`), and independent unit/summary approval (`C09`).
  - `specs/058-a1-b02-version-integrity/spec.md` — Derived-row read-only lock, correction lineage cloning, multi-source provenance preservation, and historical snapshot immutability.
  - `specs/059-a1-b03-reference-parity/spec.md` — Legacy machinery unknown hours vs. explicit zero (`D10`) and material receipt/reconciliation fidelity (`D11`, `D12`).
  - `specs/064-a8-unit-report-reconciliation/spec.md` — Unit-to-daily-to-progress reconciliation and provenance (neighboring `A.8.01` boundary).
  - `.specify/memory/constitution.md` — Project Constitution v1.1.0 (Principles I–VII).
