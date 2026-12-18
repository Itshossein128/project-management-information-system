# Practice Standard for Scheduling, Third Edition (PMI, 2019)
Source: `practice-standard-for-scheduling-thirdnbsped-9781628255614-1628255617_compress.pdf`. Printed locators: §2.2 p.10, §2.4 p.29, §2.5 p.30; §3.1 p.45, §3.2 p.53, §3.3 p.67, §3.4 p.71, §3.5 p.88; §4.3 p.98; §5.1 p.137, §5.2 p.140.

## Schedule model creation and maintenance
Interpretation for Velora: the schedule model holds logic and data, presentations are views, baseline and updated forecasts should remain distinguishable. Define calendar, working periods, activity duration, relationship types, lag and status date with explicit semantics. Test missing calendars, zero-duration milestones, cycles, disconnected activities and negative lag as applicable; cross-project relations should not appear without explicit support. Validate imported Primavera/MS Project data and preserve source identity. Never silently reinterpret dates or constraints.

## Schedule analysis and communication
Review critical path and float against deterministic, documented assumptions. Test a small network with known expected dates and parallel paths; include changed durations, multiple calendars, progress updates and invalid graph edges. Separate planned, actual, remaining and forecast measures; ensure dashboards state their reference date and baseline. Physical progress, earned value, percent complete and elapsed time are distinct concepts; S-curve weighting requires an approved method. Missing EVM source means no certification of CPI/SPI/EAC formulas. Reference §3.4 p.71 and §3.5 p.88.

## Conformance and tailoring
Reference §5.1–5.2 pp.137–140. Assess model components against the intended schedule purpose; not every available field or calculation is appropriate. Record unsupported components and user-approved exceptions. Verify observed implementation and executed tests, not only documentation. Proposed artifacts: fixture networks, baseline snapshots, import mapping contract, status-update example and reporting cross-checks.
