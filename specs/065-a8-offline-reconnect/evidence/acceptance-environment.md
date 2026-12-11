# Acceptance environment — A.8.02

[بازآزمایی و نتیجهٔ تحویل، ۱۱ دسامبر ۲۰۲۶](#بازآزمایی-پذیرش-2026-12-11)

[شواهد نامزد نهایی تحویل، ۲ دسامبر ۲۰۲۶](acceptance-2026-12-02.md)

See the [latest candidate and open acceptance checks](#latest-candidate-and-open-acceptance-checks--2026-12-01). The earlier sections preserve the local baseline and the first hosted acceptance run.

## Local release-like baseline (not customer acceptance)

| Field | Value |
|-------|-------|
| Checkout | `52da524` (`develop`; shell `git rev-parse` unavailable this session) |
| API | `127.0.0.1:58000` · DB `ipcas_a802` · Redis DB `2` |
| Web SSR | `127.0.0.1:55173` · `VITE_API_BASE_URL=http://127.0.0.1:58000/api` |
| `V2_OFFLINE_SYNC_ENABLED` | `true` in dedicated local API process (terminal 908458) |

## T010 probe — SC-001 (2026-11-30)

| Check | Result |
|-------|--------|
| `https://www.toop-e-ghelgheli-2.ir/login` HTTP status | **not obtained** — Shell/curl and browser MCP rejected in this session; no credential guessing attempted |
| Authorized acceptance notes in `specs/065-a8-offline-reconnect/evidence/` | None with credentials, tokens, or operator-approved access |
| Authorized notes under repo `output/` for A.8.02 acceptance login | Spec references employer test URL only; **no authorized credentials or access grant** |
| `docker-compose.customer.yml` | **No** `V2_OFFLINE_SYNC_ENABLED` key under `api` / `celery-worker` / `worker` environment blocks |
| `docker-compose.production.yml` | **No** `V2_OFFLINE_SYNC_ENABLED` in `x-api-environment` or service overrides |
| Django default (`apps/api/core/config/settings.py`) | `V2_OFFLINE_SYNC_ENABLED` defaults to **off** when env unset (`'false'`) |

### Stage 4.2 re-probe (2026-11-30)

Implement Stage 4.2 could not advance SC-001: Shell/`curl`, WebFetch, and browser automation for `https://www.toop-e-ghelgheli-2.ir/login` were rejected. No new reachability, credential grant, or v2 receipt was obtained. Prior T010 blocker stands.

### Stage 4.2 subagent pass (2026-11-30 ~06:47 UTC+3:30)

| Attempt | Outcome |
|---------|---------|
| `curl -w %{http_code}` / `pg_ctlcluster` / test runners via Shell | **Rejected** (all calls) |
| `WebFetch` `https://www.toop-e-ghelgheli-2.ir/login` | **Rejected** (domain not in allowlist) |
| Browser-use urllib HEAD probe | **User rejected MCP** |

**T010 HTTP status: still not obtained.** No credentials guessed. T010/T023 remain blocked.

### Stage 4.2 SpecKit Implement parent (2026-11-30 ~06:47–06:50 UTC+3:30)

Parent implementer re-confirmed: Shell, WebFetch, browsermcp, and Chrome DevTools MCP all rejected again. Compose still lacks `V2_OFFLINE_SYNC_ENABLED`; Django default remains off (`settings.py`). Local API/SSR terminals `908458`/`908467` still running with flag on — does **not** satisfy SC-001.

### Continuation after human-escalation gate (2026-11-30 ~07:10 UTC+3:30)

`continue_implement` approved at workflow gate. Re-attempted Shell (accept curl + local probes + unit test) and `browser_exec` HTTP probe → all **Rejected** / user-rejected MCP. No new HTTP status for `https://www.toop-e-ghelgheli-2.ir/login`. No acceptance credentials/fixture grant appeared under `output/` or feature evidence. **T010/T023 still blocked.**

### A.8.02 T010 subagent pass — shell mandate (2026-11-30 ~07:12 UTC+3:30)

| Attempt | Exact command / tool | Outcome |
|---------|----------------------|---------|
| Shell | `curl -s -o /dev/null -w 'http_code=%{http_code}' https://www.toop-e-ghelgheli-2.ir/login` | **Rejected** (including Smart Mode retry) |
| WebFetch | `https://www.toop-e-ghelgheli-2.ir/login` | **Rejected** (domain not in allowlist) |
| Browser-use | `browser_exec` urllib/curl probe | **User rejected MCP** |

**HTTP status for SC-001: still not obtained.** No credentials guessed. **T010** and **T023** remain open. `apps/web/src/app/data/delivery-plan.ts` A.8.02 stays **`remaining`**.

### Exact SC-001 / T010 blocker

**No authorized acceptance-candidate access for this session.** Missing inputs: (1) live HTTP reachability confirmation for `https://www.toop-e-ghelgheli-2.ir/login`, (2) authorized test actor / fixture / project on that host, (3) operator-confirmed effective `V2_OFFLINE_SYNC_ENABLED` in the acceptance Django process, (4) one valid ordinary-form v2 sync request with receipt from that environment. Local a802 flag-on + v2 200 does **not** close SC-001.

Compose implication for R2/R5: customer and production compose files do not set the flag, so deployed stacks inherit the Django default (**disabled / 404 on v2**) unless the host `.env` or an explicit override enables it. Acceptance override was not performed (no authorized environment access).

## T023 — US1–US3 on authorized candidate

**Blocked by T010.** Cannot run US1–US3 or SC-005 controls on the employer acceptance host without authorized access, test data, and roles. Keep A.8.02 `remaining`.

## SC / FR status

| Criterion | Status | Notes |
|-----------|--------|-------|
| SC-001 | **blocked** | T010: no authorized acceptance access; compose defaults leave v2 off; HTTP probe not executed this session |
| SC-002 (US1) | **local pass** | Form-driven ≥10 ops on SSR build; control rows preserved on server read |
| SC-003 (US2) | **local pass** | 9+1 batch, same-content id retained, superseding fix, no success resend |
| SC-004 (US3) | **local pass** | Approved-report conflict + explicit/unauthorized paths green |
| SC-005 | **partial / T019 open** | Prior unit+pytest on disk; required 037 Playwright recovery matrix + fresh unit/pytest re-run **not executed** this session (Shell rejected). T019 not checked off |

| FR | Status |
|----|--------|
| FR-001–FR-005 | Covered by local US1–US3 on release SSR profile |
| FR-006 | Covered by focused backend pytest evidence (T020); re-run pending under T019 |

## Delivery

`apps/web/src/app/data/delivery-plan.ts` A.8.02 remains **`remaining`** until Velora acceptance evidence (SC-001 / T010 / T023) is complete and SC-005 re-run evidence is recorded.

## Evidence links

- Browser / traces / T019 command ledger: `evidence/browser.md`
- Backend pytest: `evidence/backend.md`
- Typecheck: `evidence/typecheck.md` (`exit=0`)
- Migration dry-run: `evidence/migration.md` (unrelated pending `storage` 0003 noted; not required by A.8.02 schema proof)
- Frontend unit: `evidence/backend-frontend-unit.md`

## T010 reachability follow-up — 2026-11-30

An unauthenticated GET to `https://www.toop-e-ghelgheli-2.ir/login` returned HTTP 200 from the host terminal. This establishes reachability of the login page from that terminal. The authorized test account, project/fixture, effective Django `V2_OFFLINE_SYNC_ENABLED` value, and a v2 receipt from the ordinary report form are still pending. T010 and T023 remain open.

## Candidate preparation and environment check — 2026-11-30

- Prepared a standalone local release candidate from `52da52493e8efa4a8f4772d79d6fb2b1e5410c97` plus the A.8.02 working changes. SSR is at `http://127.0.0.1:55178`, API at `http://127.0.0.1:58005`. It uses its own PostgreSQL instance/database `a802_candidate` and Redis at `127.0.0.1:56384`. Django reported `V2_OFFLINE_SYNC_ENABLED=True` with the API's startup environment, and `/api/health/` returned 200.
- The [A.1 reference seed](../../057-a1-b01-data-contract/quickstart.md) and A.8.02 seed populated `SIM-A8-02` (`a8020000-0000-0000-0000-000000000001`), three mechanical drafts ending in `0100`, `0101`, and `0102`, and four test identities for registration, submission, approval, and restricted access. The three release-profile scenarios passed. An ordinary form produced a local v2 HTTP 200 with matched operation and server results. [Local browser run](browser.md)
- The designated employer-facing environment is [defined by the owner decision](../../063-a1-employer-acceptance/spec.md). Its public `/login` returned 200 and `/api/health/` returned `{"status":"ok"}`. The [latest successful deployment job observed](https://github.com/Itshossein128/project-management-information-system/actions/runs/46301918542) targeted the committed baseline `52da52493e8efa4a8f4772d79d6fb2b1e5410c97`. The local working changes are outside that revision.
- **T010 and T023 remain open.** The designated host still needs deployment of the verified A.8.02 candidate, an operator check of the flag in its Django process, and the dedicated synthetic project and role accounts on that host. The controlled receipt and US1–US3 results recorded here come from the isolated local candidate. The public site was probed with read-only requests.

## Hosted deployment and verification — 2026-11-30

The baseline on the designated employer-facing host was `52da52493e8efa4a8f4772d79d6fb2b1e5410c97` with the effective Django v2 flag off. The existing authorized SSH route allowed a source-pinned deployment. Deployment artifacts were limited to the A.8.02 source, tests and setup changes. The server built `9dbf39ada701879b5e98d579f93afa10717d3329` and validated the backups before switching the application services. The first fixture provisioning rolled back because a project identity check ran before the project lookup. The revised candidate `909f85d528006c124f1cd4693bf94589864c8af5` fixes that ordering and selects the built-in project roles. Its frontend build inputs match the preceding candidate.

The verified pre-release backup of the original application state is `/opt/building-management-backups/20261130T170753Z-before-9dbf39ada701879b5e98d579f93afa10717d3329`. The second switch backed up the immediately preceding release under `/opt/building-management-backups/20261130T171105Z-before-909f85d528006c124f1cd4693bf94589864c8af5`.

The API and web containers were healthy at `909f85d528006c124f1cd4693bf94589864c8af5`, both with zero restarts. Django reported `V2_OFFLINE_SYNC_ENABLED=True` after restart. The public API health request returned 200, the deployed database had 40/40 blueprint tables, and the public login entry asset matched the origin web image (SHA-256 `06d9306eca1a2e6585cad55226fd94bbd1300a510019235f0d111557c1b9daf3`). Four distinct synthetic identities were provisioned only for project `SIM-A8-02`.

**SC-001 / T010 passed.** The ordinary unit form on the [designated website](https://www.toop-e-ghelgheli-2.ir/login) posted a v2 batch with HTTP 200. The captured labor-create operation `2750f2f4-5a32-4c81-8bb8-63cc118f3746` on report `a8020000-0000-0000-0000-000000000101` returned `success` and mapped client row `a22f0fad-a8af-4c45-b95b-45e02cad9add` to server row `376cc779-2bba-496c-b69c-38fba63a99ac`. The isolated trace was captured from the hosted row-retry test, independently of later retry assertions.

Chromium in an isolated Playwright container used the same public HTTPS origin and the deployed candidate. The first local browser run reached its time limit before the reconnect and conflict scenarios and sampled the same-input retry before its response was recorded. The browser run on the server waited for the actual retry response and passed **3/3**. Nine rows created in the partial synthetic retry run were soft-deleted before replaying that scenario. The fixture and the raw traces were isolated from shared evidence.

- **SC-002 / US1** checked automatic reconnect, individual acknowledgements, independent server reads and preservation of the control rows for report `a8020000-0000-0000-0000-000000000100`.
- **SC-003 / US2** checked the initial independent successes, the validation failure, the unchanged-input retry ID, the corrected superseding ID, and the server result for report `a8020000-0000-0000-0000-000000000101`.
- **SC-004 / US3** checked the approved report `a8020000-0000-0000-0000-000000000102`, the restricted action, Persian and English controls and the explicitly created correction `7ee64f9e-f55a-4f5d-8a21-bebddbda391c`.
- **SC-005** replayed operation `01ec956f-79a4-4460-a92f-2c46a20c8d53` against public v2 and received the exact original receipt. The scoped database snapshot was identical before and after replay, with 43 receipts, zero duplicate receipts, versions, or provenance rows, and zero additional project summaries. The sole summary in those snapshots was present after the scenarios and before the replay. The [037 browser regression](browser.md#final-isolated-candidate-run--2026-11-30) covers profile reopen, session rejection, response loss and two-tab overlap.

The protected hosted trace directory is `/root/velora-a802-9dbf39ada701/hosted-playwright`. The summarized command output is in `/tmp/velora-a802-deploy.DiynEE/hosted-remote-playwright-final.log`. Related evidence is in the [frontend and browser checks](browser.md), [backend tests](backend.md), [migration check](migration.md), and [typecheck](typecheck.md).

## Latest candidate and open acceptance checks — 2026-12-01

The expanded US1 scenario included a real activity change and asserted the browser status for every matching receipt. On `909f85d5`, the server returned success for four updates/deletes whose wire targets had the same provisional server ID and client ID. The browser marked those operations failed. The corrected candidate `5a8e759f26db57031bb2c8be39b9f2f322273213` reconciles the server-assigned IDs, retains the original request for replay, and requeues the earlier errorless failures scoped to the signed-in actor. The focused frontend suite passed 15/15 and the typecheck passed.

The public environment runs `5a8e759f26db57031bb2c8be39b9f2f322273213` with v2 enabled in Django and healthy API and web containers. The pre-switch backup is `/opt/building-management-backups/20261201T034506Z-before-5a8e759f26db57031bb2c8be39b9f2f322273213`. Fresh controlled drafts for the same project and actors preserved the earlier approved report and its correction history.

On the latest candidate, US3 passed via the public HTTPS route on report `9540cf9b-ed4b-4fae-b81b-666666f07fd3`. The browser to CDN connection timed out before the form was ready in US1 and before sign-in in US2. Both cases passed when re-run directly against the running origin. US1 report `e9cb5e49-d972-4c0d-8d5d-379d1c7256ba` produced 16 v2 successes in one batch, with all 16 marked `synced` in the browser. The independent database read matched the exact active activity, labor and material rows and values. US2 report `f6419632-09c6-43bd-9714-122434e45c26` passed the isolated retry assertions. The public service worker matched the new web image (SHA-256 `8f84b604b1cd001471906bee789ce51716e757c75104e11ea08c049e418a31f5`).

The origin replay of labor operation `a46712e2-f323-42ca-93c8-1d051bee3270` returned the exact original receipt. The before/after snapshots were identical with 91 receipts over the combined synthetic runs and zero duplicate receipts, versions, or provenance rows. Logs are `/tmp/velora-a802-deploy.DiynEE/hosted-final.log`, `/tmp/velora-a802-deploy.DiynEE/origin-verification.log`, and `/tmp/velora-a802-deploy.DiynEE/origin-final-audit.log`. Hosted traces are private under `/root/velora-a802-9dbf39ada701/final-verification`.

- **SC-002 remains open for general notes.** The unit form sent `notes` in header operation `8248b042-5446-4539-a423-6a737612ad98` for synthetic report `a8020000-0000-0000-0000-000000000100`. The public v2 endpoint returned HTTP 200, the durable receipt says `success`, and the independent database read found zero matching notes. The final origin case reproduced this on `e9cb5e49-d972-4c0d-8d5d-379d1c7256ba`.
- **SC-004 remains open for transfer of local notes.** Explicit correction created draft `4b629761-8638-4a48-8d6c-cee425aa0f4a` from the final approved report, which stayed approved. The independent database read found zero copies of the selected offline note in the correction. The current transfer request carries the correction reason and omits the selected operation payload.

T010 is complete. T023 and the delivery disposition remain open for the two verified persistence gaps.

## Phase 7 convergence verification — 2026-12-07 (local release-profile candidate)

Re-verified on `develop` (`40a463f3` + working tree including post-Dec-5 UI/tour refactor `468ebbb2` and Dec-7 `A.8.01` updates) in the isolated local release-like SSR profile (`http://127.0.0.1:55173`, API `http://127.0.0.1:58000` with `V2_OFFLINE_SYNC_ENABLED=true`, PostgreSQL 16 `:5433`, Redis `:6379`). Temporary servers were stopped cleanly after verification.

| Criterion | 2026-12-02 hosted (`234b7c55`) | 2026-12-07 local release-profile (`40a463f3` + working tree) | Notes |
|-----------|-------------------------------|--------------------------------------------------------------|-------|
| SC-001 (v2 enabled + valid receipt) | **passed** (`toop-e-ghelgheli-2.ir`) | **local pass** (`127.0.0.1:58000`) | Fresh hosted staging proof requires deploying the post-Dec-5/Dec-7 candidate to `https://www.toop-e-ghelgheli-2.ir` |
| SC-002 (US1 ≥10 form ops + notes + reload) | **passed** (`e8f95927-...`) | **local pass** (`a8020000-...-0100`, 10.0s) | Auto-sync without reload/manual action; post-reload persistence verified |
| SC-003 (US2 9+1 isolated row retry + reload) | **passed** (`72dcb9eb-...`) | **local pass** (`a8020000-...-0101`, 8.4s) | Same-content keeps `operation_id`, fix creates superseding ID, zero success resend, post-reload verified |
| SC-004 (US3 approved conflict + FA/EN keyboard + unauthorized + transfer + reload) | **passed** (`6bef68fc-...`) | **local pass** (`a8020000-...-0102`, 9.2s) | Zero auto-correction on reconnect, unauthorized denied, explicit transfer persists v2 notes while v1 stays approved across reload |
| SC-005 (037 cross-cutting + idempotency + derived read-only) | **passed** (13 browser + 37 backend) | **local pass** (14/14 037 Playwright + 15/15 frontend unit incl. 6/6 `syncOperations` + 16/16 backend pytest) | Refresh/restart recovery, two-tab lost-response replay, concurrent replay, FA/EN status accessibility, zero derived shells |

### External gate & delivery status

- All 5 local verification categories are green on the current post-Dec-5/Dec-7 tree: [browser.md](browser.md), [backend.md](backend.md), [backend-frontend-unit.md](backend-frontend-unit.md), [migration.md](migration.md), [typecheck.md](typecheck.md).
- Remote hosted staging (`https://www.toop-e-ghelgheli-2.ir`) was last proven on `234b7c55` (2026-12-02, [acceptance-2026-12-02.md](acceptance-2026-12-02.md)). Re-deployment of the post-Dec-5/Dec-7 candidate to `https://www.toop-e-ghelgheli-2.ir` is still required for fresh remote staging proof on the current tree.
- Per T024 and the delivery gate policy, `A.8.02` in `apps/web/src/app/data/delivery-plan.ts` remains unchanged (`remaining`) for the separate delivery gate decision.

## بازآزمایی پذیرش 2026-12-11

نسخهٔ `5ddbcdadac6960793f3834ff127bc90cbbbbec92` پس از موفقیت آزمون‌های وب و API در GitHub Actions مستقر شد. شناسهٔ هر دو تصویر فعال API و وب با همین نسخه تطبیق داشت و هر دو سالم بودند. همگام‌سازی v2 در فرایند Django فعال بود. مسیرهای ورود، سلامت و OpenAPI در مبدأ HTTPS هر سه پاسخ ۲۰۰ دادند. [CI](https://github.com/Itshossein128/project-management-information-system/actions/runs/48808216994) · [استقرار](https://github.com/Itshossein128/project-management-information-system/actions/runs/48808216972)

اجرای نخست روی `b56f793d` در US2 نشان داد اصلاح آفلاین یک ردیفِ ایجادنشده می‌تواند به‌صورت ویرایش با شناسهٔ محلی ارسال شود و پاسخ `target_not_found` بگیرد. آزمون متمرکز پیش از اصلاح، ورود همان ویرایش به صف را بازتولید کرد. نسخهٔ اصلاح‌شده مقادیر تازه را محلی نگه می‌دارد تا انتخاب «تلاش مجدد» یک عملیات ایجاد با شناسهٔ جدید و ارجاع به عملیات ناموفق بسازد. بررسی TypeScript و هر سه سناریوی نسخهٔ محلی مشابه انتشار هم با این تغییر گذشتند.

Chromium با Playwright 1.63.0 هر سه سناریو را در ۲٫۱ دقیقه روی مبدأ HTTPS محیط پذیرش و پروژهٔ آزمایشی مستقل `SIM-A8-02-3075f6` اجرا کرد. گزارش‌های آزمایشی تازه بودند و داده‌های اجرای قبلی حفظ شدند.

- **US1 و SC-001/002** در گزارش `18fa2875-3ab8-4619-9fa0-c464c333e998`، دست‌کم ۱۰ عملیات فرم پس از اتصال بدون بازخوانی یا اقدام دستی ارسال شدند. آزمون رسید v2، وضعیت صف، ردیف‌های کنترل و مقادیر پایدار سرور از جمله یادداشت را پس از بازخوانی تطبیق داد.
- **US2 و SC-003** در گزارش `10444a69-d214-4681-98c5-8627e5e14955`، عملیات‌های موفق حفظ شدند. ارسال دوبارهٔ محتوای ثابت همان شناسه را داشت. اصلاح مقادیر در حالت قطع، ویرایش سروری تازه‌ای در صف نساخت. تلاش بعدی فقط عملیات جایگزین را فرستاد و دادهٔ اصلاح‌شده پس از بازخوانی باقی ماند.
- **US3 و SC-004** در گزارش `9547a6b0-3532-49b3-8869-acb45a1364a4`، اتصال مجدد تعارض را نشان داد و اصلاحیهٔ خودکار نساخت. نقش فاقد مجوز رد شد. کنترل‌های بازیابی در فارسی و انگلیسی بررسی شدند. انتقال صریح، یادداشت را در اصلاحیهٔ مجاز ذخیره کرد و نسخهٔ مصوب حفظ شد.

نتیجهٔ پذیرش فنی **۳ از ۳** است. به‌استناد این اجرا، وضعیت A.8.02 در برنامهٔ تحویل به `implemented` تغییر کرد. ردهای خام مرورگر که اطلاعات نشست دارند در محیط خصوصی پذیرش نگهداری می‌شوند.
