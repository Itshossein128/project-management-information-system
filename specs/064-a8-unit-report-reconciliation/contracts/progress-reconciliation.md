# Official Progress and Provenance Contract — A.8.01

## Existing entry point and proposed extension

Extend the existing project progress snapshot resource at `GET /api/v1/projects/{project_id}/progress/` with an opt-in reconciliation view, proposed as `reconciliation=true` with the existing `as_of` date parameter. Ordinary calls keep their current shape and semantics. Progress page sends its selected report date. An omitted date on the opt-in view means today in Tehran. Invalid dates produce a localized validation error. Persian or Gregorian input representing the same day resolves to the same result.

### Response semantics

- `reconciliation.report_date` is the canonical ISO Gregorian date. `calendar` is Solar Hijri for report presentation. `timezone` is `Asia/Tehran`. Show the report day in the active locale.
- `reconciliation.status` distinguishes available from incomplete inputs. `approved_physical_progress_pct` is a decimal percentage when available and null when the required basis is unavailable. Return a stable reason and authorized detail for incomplete inputs. Display precision follows existing progress display. Keep arithmetic at full decimal precision until the presentation boundary.
- The effective weight pair and origin distinguish default from contractual override. Include approved basis references, subject to access. Time and cost shares use independent project-wide denominators over the same activity population. Positive coefficient requires a valid positive denominator for that component. A component with a zero coefficient contributes zero without division if its basis is absent. An activity with approved basis and no eligible reported quantity through the cutoff has zero numerator. Existing daily rows with unset measurement remain explicitly unset and cannot supply missing measured data. A missing approved quantity denominator is an incomplete calculation basis. [Source selection](../data-model.md)
- The result is cumulative through the selected report day. For the selected day, source membership follows the inclusive local start and exclusive next midnight. Earlier approved rows are carry-in. For late approvals and corrections, use the original report date while keeping the actual event date for history and audit.
- Each authorized activity contribution exposes the derived row, logical report date, approved daily version, and existing visible unit/source report version and row references. Distinguish each unit's submission state from the daily approval state. Link to the existing date view, exact version/history, and unit deep link. Keep authorization on each followed link. Protected source metadata is omitted or redacted if the user lacks access. Use existing project report and unit authorization in addition to dashboard scope. Gated contract and budget inputs apply their respective existing permissions. Redact derived per-activity cost shares or weights where they would reveal protected cost data, with authorized basis detail available to QA.
- Sources and value come from one committed snapshot. One derived row may have multiple provenance references and contributes only its quantity once. An open current draft is excluded from official progress. Cancel restores the official predecessor, and approved replacement contributes only once.

## Project coefficient edit

Use the existing project/schedule settings surface and its project scoping. Expose the ratio as one validated pair with the contract reference and effective origin. Confirm server-side active membership and authorization before write, enforce both percentages and exact sum, and use the existing audit path. Provision the appropriate manager and controller roles through effective permissions. Read-only administrative observation provides no write authority. A conflicting or invalid update leaves the previous pair intact. Existing clients and existing projects maintain the 40/60 official default without writing on read.

## Compatibility checks

Cover approved/deleted/noncurrent/incorrect-project rows, absent and zero basis, contract override, and original versus late event date. Legacy activity-log documentation and consumers keep their current-approved contract. Check current dashboard, manual progress, S-curve, EVM, periodic reports and exports for unaffected existing calculation semantics.
