# Tasks: بررسی ذخیره و ارسال اطلاعات پس از قطع اینترنت

**taskId** `A.8.02` · **Phase** A.8 · **Delivery** `remaining`

**Input** [مشخصات](spec.md)، [طرح تأییدشده](plan.md)، [پژوهش](research.md)، [مدل داده](data-model.md)، [قرارداد پذیرش](contracts/acceptance-offline-sync.md) و [راهنمای اجرا](quickstart.md)

کارهای محصول مشروط به بازتولید هستند. اگر آزمون متمرکز از ابتدا قبول شد، شاهد را ثبت کنید و همان مسیر را بازاستفاده کنید. گزارش Stage 1 و آزمون‌های 037 پایه مقایسه‌اند. پذیرش به شاهد فرم عادی، شبکه کامل مرورگر و سرور واقعی نیاز دارد.

## Phase 1 — Setup

- [X] T001 فضای آزمون محلی را مطابق `specs/065-a8-offline-reconnect/quickstart.md` با PostgreSQL و Redis جدا، پورت آزاد، checkout نامزد و build انتشار آماده کنید. هویت نامزد و commandهای اجرا را در `specs/065-a8-offline-reconnect/evidence/browser.md` ثبت کنید.
- [X] T002 پروفایل Playwright انتشار با base URL و API قابل تنظیم، worker مجاز و trace حتی در اجرای موفق را در `apps/web/e2e/playwright.a8-02.config.ts` فراهم کنید. برای سرویس‌های اختصاصی از setup یا seed سراسری و reuse تصادفی Vite خودداری کنید. پروفایل توسعه `apps/web/e2e/playwright.config.ts` را برای baseline حفظ کنید.

## Phase 2 — Foundational

- [X] T003 با بازاستفاده از `apps/api/core/field_reports/management/commands/seed_a1_reference_fixture.py` و قرارداد A.1، داده مصنوعی اختصاصی برای هر سناریو را در `apps/web/e2e/fixtures/a8-02-offline-reconnect.ts` آماده کنید. گزارش قابل ویرایش با تاریخ معتبر، فعالیت، نفرات، مصالح، ردیف کنترل، کاربر ثبت، ارسال‌کننده و تأییدکننده مستقل و نقش فاقد مجوز اصلاح را فراهم کنید. تأییدکننده با ایجادکننده و ارسال‌کننده متفاوت باشد. آماده‌سازی از مسیرهای موجود سرور انجام شود و صف یا تعارض مرورگر تزریق نشود.
- [X] T004 در `apps/web/e2e/helpers/a8-02-offline-evidence.ts` مشاهده خواندنی ترافیک v2، وضعیت صف و خواندن مستقل نتیجه پایدار را برای هر سه داستان آماده کنید. مشاهده‌ها را با پروژه، واحد، تاریخ، نسخه گزارش، شناسه عملیات و هدف مرتبط کنید. تأیید ایجاد ردیف باید نگاشت شناسه محلی به شناسه سرور را ثبت کند. توکن و cookie وارد شواهد اشتراکی نشوند.

## Phase 3 — US1 ادامه ثبت و ارسال خودکار (P1، MVP)

**آزمون مستقل** گزارش موجود را با داده آماده در فرم باز کنید، شبکه مرورگر را کامل قطع کنید و حداقل ده تغییر مستقل شامل ایجاد، ویرایش و حذف در فعالیت، نفرات و مصالح انجام دهید. وصل شدن، ارسال خودکار و نتیجه پایدار هر تغییر را در همان مسیر بررسی کنید.

- [X] T005 [P] [US1] در `apps/web/e2e/tests/a8-02-offline-reconnect.spec.ts` سناریوی فرم‌محور را با قطع کامل browser context و trace ایجاد و روی build انتشار اجرا کنید. مراجع آماده، حالت انتظار، صفر صفحه خطا، صفر refresh یا اقدام دستی و صفر تغییر ناخواسته را بررسی کنید. برای هر عملیات، نتیجه واقعی v2 و هدف را با صف و خواندن مستقل مقدار سرور یا حذف هدف تطبیق دهید. ردیف کنترل باید حفظ شود. شاهد اولیه یا نخستین شکست را ثبت کنید.
- [X] T006 [P] [US1] در `apps/web/src/app/lib/__tests__/syncOperations.test.ts` پوشش 037 را برای پاسخ ناقص، تکراری، نامرتبط و خارج از ترتیب بازاستفاده کنید و موارد تأیید بدون هدف و تأیید با نگاشت متناقض را اضافه یا بازتولید کنید. نتیجه مبهم باید عملیات متناظر را برای بازیابی حفظ کند.
- [X] T007 [US1] اگر T005 شکست ثبت در فرم یا از کار افتادن مسیر را بازتولید کرد، نخستین علت را محدود کنید. برای تاریخ یا زمینه گزارش از `apps/web/src/app/hooks/queries.ts` و `apps/web/src/app/lib/offlineWrite.ts` و برای شکست منابع یا reconnect از `apps/web/vite.config.ts`، `apps/web/src/components/PwaManager.tsx` و `apps/web/src/app/hooks/useAutoSync.ts` استفاده کنید. فقط مسیر اثبات‌شده را اصلاح کنید. فرآیند موجود و دسترسی داده احرازشده را حفظ کنید.
- [X] T008 [US1] در صورت بازتولید T006، تطبیق را در `apps/web/src/app/lib/syncOperations.ts` و فراخوانی آن در `apps/web/src/app/lib/syncService.ts` به شناسه عملیات و هدف درخواست وابسته کنید. هدف و نگاشت را برحسب نوع عملیات و قرارداد 037 بررسی کنید. فقط تأیید معتبر اجازه خروج از صف فعال داشته باشد. آزمون متمرکز را دوباره اجرا کنید.
- [X] T009 [US1] T005 را پس از نتیجه T007 و T008 دوباره روی build نامزد محلی اجرا کنید. در `specs/065-a8-offline-reconnect/evidence/browser.md` trace قطع و وصل و تطبیق ۱۰۰٪ حداقل ده عملیات، ردیف کنترل و نبود تأیید کاذب، حذف نامرتبط و اثر تکراری را ثبت کنید. [SC-002]
- [X] T010 [US1] SC-001 را در محیط پذیرش مجاز در `specs/065-a8-offline-reconnect/evidence/acceptance-environment.md` بررسی کنید. برای نامزد و داده آزمایشی مجاز، وضع مؤثر `V2_OFFLINE_SYNC_ENABLED` در فرایند Django و نتیجه درخواست معتبر v2 از فرم عادی را ثبت کنید. اگر پرچم خاموش و تنظیم محیط مجاز به اصلاح بود، از override همان محیط یا عبور صریح با پیش‌فرض خاموش در مسیر `docker-compose.customer.yml` و `docker-compose.production.yml` طبق R2 و R5 استفاده و پس از راه‌اندازی مجدد همان مسیر را تأیید کنید. در صورت فقدان دسترسی، fixture، نقش یا نامزد، ورودی غایب و مانع دقیق SC-001 را ثبت کنید. نتیجه محلی مجوز بستن این معیار را ایجاد نمی‌کند.

## Phase 4 — US2 ارسال دوباره ردیف ناموفق (P1)

**آزمون مستقل** قطع و وصل جداگانه روی گزارش آزمون دیگر، با نه عملیات معتبر و یک خطای واقعی قابل انتساب به یک ردیف. در ترافیک بعد از تلاش کاربر، فقط همان ردیف دیده شود.

- [X] T011 [US2] در `apps/web/e2e/tests/a8-02-offline-row-retry.spec.ts` از فرم واقعی و زمینه‌ای استفاده کنید که سرور یکی از ده عملیات را رد کند. عملیات ناموفق را پیش از چند عملیات مستقل معتبر صف کنید و هر ده نتیجه همان دسته واقعی را بسنجید. تلاش بدون اصلاح و تلاش بعد از اصلاح را از کنترل همان ردیف انجام دهید. آزمون باید شناسه ثابت در محتوای یکسان، شناسه جدید با ارتباط به عملیات قبلی پس از اصلاح، و صفر ارسال مجدد عملیات‌های موفق را بررسی کند.
- [X] T012 [US2] اگر T011 وابستگی کاذب را بازتولید کرد، ساخت predecessor در `apps/web/src/app/lib/offlineWrite.ts` را به پیش‌نیازهای واقعی محدود کنید. وابستگی به ایجاد گزارش و ترتیب تغییر همان هدف را حفظ کنید. عملیات مستقل پس از شکست یک ردیف همچنان باید نتیجه مستقل بگیرد.
- [X] T013 [US2] اگر T011 شکست retry را بازتولید کرد، کنترل فرم واحد و helperهای `apps/web/src/app/lib/offlineRowRetry.ts`، `apps/web/src/app/lib/offlineWrite.ts` و `apps/web/src/app/lib/syncService.ts` را در مسیر موجود به retry هدف‌دار وصل یا اصلاح کنید. فقط ردیف انتخاب‌شده ارسال شود. محتوای یکسان همان `operation_id` را حفظ کند. محتوای اصلاح‌شده `operation_id` جدید با `supersedes_operation_id` داشته باشد. موفقیت تنها پس از تأیید معتبر نشان داده شود.
- [X] T014 [US2] T011 را با نتیجه T012 و T013 روی build جدید اجرا کنید. ترافیک هر تلاش، نه موفقیت اولیه و نتیجه پایدار همان ردیف پس از اصلاح را در `specs/065-a8-offline-reconnect/evidence/browser.md` ثبت کنید. [SC-003]

## Phase 5 — US3 تعارض با گزارش مصوب (P1)

**آزمون مستقل** یک نشست کاربر مجاز ویرایش را آفلاین ثبت کند و کاربر مستقل همان نسخه گزارش را در نشست متصل تأیید کند. سپس اتصال نشست اول برگردد و تعارض و عمل بازیابی از مسیر عادی بررسی شوند.

- [X] T015 [US3] در `apps/web/e2e/tests/a8-02-offline-approved-conflict.spec.ts` ویرایش آفلاین و submit/approve واقعی در نشست متصل را با داده مستقل اجرا کنید. هنگام reconnect، نتیجه سرور، `conflict_report_approved`، `sync_conflict`، هویت گزارش مصوب، علت و مقادیر محلی و سرور را بررسی کنید. سناریوی انتخاب صریح انتقال به اصلاحیه و رد انتقال بدون مجوز را با داده جدا پوشش دهید. ایجاد اصلاحیه از رخداد reconnect به‌تنهایی آزمون را مردود کند.
- [X] T016 [US3] اگر T015 شکاف نمایش تعارض v2 را بازتولید کرد، در `apps/web/src/app/routes/sync-conflicts.tsx` و `apps/web/src/app/lib/syncService.ts` وضعیت ثبت‌شده عملیات را در محدوده بازیگر و پروژه به UI موجود وصل کنید. نسخه فعلی و مقادیر سرور را از درخواست مجاز بگیرید. متن، علت و عمل بازیابی در `apps/web/src/app/locales/fa.json` و `apps/web/src/app/locales/en.json` قابل فهم باشند.
- [X] T017 [US3] در صورت بازتولید شکاف انتقال، رابط بازبینی در `apps/web/src/components/sync/ConflictCard.tsx` و قرارداد موجود در `apps/api/core/sub_reports/services/offline_sync.py` را مبنای مسیر v2 قرار دهید. مجوز فعلی و انتخاب صریح مقصد پیش از انتقال لازم‌اند. صف و داده محلی تا تأیید معتبر مقصد محفوظ بمانند و نسخه مصوب بازنویسی نشود. تغییر سرور فقط برای شکافی که آزمون متمرکز آن را ثابت کرده انجام شود.
- [X] T018 [US3] T015 را با نتیجه T016 و T017 در FA و EN روی build نهایی دوباره اجرا کنید. دسترسی با صفحه‌کلید، بقای داده در انتقال ردشده، تأیید مقصد مجاز، صفر تغییر نسخه مصوب و صفر اصلاحیه بدون مجوز را در `specs/065-a8-offline-reconnect/evidence/browser.md` ثبت کنید. [SC-004]

## Phase 6 — Polish & Cross-Cutting Concerns

- [X] T019 [P] پوشش مرتبط 037 را در `specs/037-daily-offline-sync/quickstart.md` و `specs/037-daily-offline-sync/verification/` با نامزد نهایی تطبیق دهید. برای کاستی یا تغییر مرتبط، داده و شناسه بعد از refresh/restart، پاسخ ازدست‌رفته، قطع مجدد، نشست یا مجوز نامعتبر و دو تب را از suiteهای موجود بازآزمایی کنید. مسیر وضعیت‌ها و عملیات بازیابی FA/EN را تأیید و مرجع را در `specs/065-a8-offline-reconnect/evidence/browser.md` ثبت کنید. [SC-005]
- [X] T020 [P] pytest متمرکزِ قرارداد v2، مجوز و انتقال، یکتایی replay و منع تغییر derived را بر اساس `apps/api/core/sub_reports/tests/test_sync_operations_api.py`، `apps/api/core/sub_reports/tests/test_sync_operation_idempotency.py`، `apps/api/core/sub_reports/tests/test_offline_correction_transfer.py` و `apps/api/core/field_reports/tests/test_daily_report_derived_readonly.py` روی DB تست یکتا اجرا کنید. صفر پوسته گزارش پروژه و صفر رسید، نسخه و contribution تکراری را برای سناریوهای مربوط احراز کنید. در صورت ناکافی بودن پوشش موجود، فقط assertion لازم را اضافه کنید. نتیجه را در `specs/065-a8-offline-reconnect/evidence/backend.md` ثبت کنید. [FR-006، SC-005]
- [X] T021 [P] دستور بررسی migration و وضعیت DB نامزد طبق `specs/065-a8-offline-reconnect/quickstart.md` را در محیط جدا اجرا کنید و نتیجه را در `specs/065-a8-offline-reconnect/evidence/migration.md` ثبت کنید. اگر اثبات نقص به تغییر schema نیاز داشت، apply و حفظ داده قبلی و مسیر بازیابی را طبق 037 نیز اثبات کنید.
- [X] T022 [P] `pnpm typecheck` را روی همان checkout اجرا کنید و نتیجه، command و نامزد را در `specs/065-a8-offline-reconnect/evidence/typecheck.md` ثبت کنید.
- [X] T023 روی نامزد مجازِ T010، US1 تا US3 و کنترل‌های مرتبط SC-005 را با داده آزمایشی و نقش‌های مورد نیاز اجرا کنید. برای هر SC نسخه، URL یا شناسه محیط، شناسه گزارش و اجرای trace یا مانع دقیق را در `specs/065-a8-offline-reconnect/evidence/acceptance-environment.md` ثبت کنید. یافته‌های باز را به همان سناریو پیوند دهید. در صورت نبودن ورودی یا نامزد، وضعیت A.8.02 را `remaining` نگه دارید.
- [X] T024 پوشش FR-001 تا FR-006 و SC-001 تا SC-005 را روی همان نامزد در `specs/065-a8-offline-reconnect/evidence/acceptance-environment.md` جمع‌بندی کنید و به پنج دسته شاهد پیوند دهید. وضعیت `apps/web/src/app/data/delivery-plan.ts` برای A.8.02 برابر `remaining` بماند تا Velora در مرحله تحویل با شواهد کامل تصمیم بگیرد. ردیف‌های همسایه در این تصمیم دخیل نیستند.

## Dependencies & Execution Order

- **مشترک** — T001 → T002 → T003 → T004.
- **US1** — پس از T004، T005 و T006 مستقل‌اند. T007 ← T005 و T008 ← T006. T009 پس از جمع شدن هر دو مسیر اجرا می‌شود. T010 به نامزد مجاز و داده آماده وابسته است و می‌تواند هم‌زمان با آزمون محلی انجام شود. اگر T010 مسدود است، آزمون محلی ادامه دارد و پذیرش باز می‌ماند.
- **US2** — T011 ← T004. سپس T012، T013 و T014 به همین ترتیب. اگر هر دو داستان به `offlineWrite.ts` یا `syncService.ts` نیاز داشتند، تغییرهای US1 و US2 در آن فایل‌ها پشت‌سرهم ادغام شوند.
- **US3** — T015 ← T004. سپس T016، T017 و T018 به همین ترتیب. پیش از نتیجه‌گیری، اجرای کامل را با تغییرهای مشترک نتیجه‌گیری‌شده تکرار کنید.
- **نهایی** — T019 تا T022 بعد از T009، T014 و T018 روی نامزد مشترک. T023 پس از احراز SC-001 در T010 و آماده بودن سناریوهای نامزد. T024 پس از ثبت خروجی T019 تا T023، با ذکر موارد مسدود.

## Parallel Examples

- **US1** — پس از آماده‌سازی مشترک، T005 روی مرورگر و T006 روی آزمون تطبیق در فایل‌های جدا.
- **US2** — در زمانی که US1 روی خط مبنای خود اجرا می‌شود، T011 با گزارش و نشست جدا قابل اجراست. تغییر کد مشترک بعد از تعیین شکست‌ها هماهنگ شود.
- **US3** — T015 را مستقل از T011 با گزارش و دو نشست جدا اجرا کنید. اصلاح‌های مشترک در `syncService.ts` را سری کنید.
- **شواهد نهایی** — T019 تا T022 با گزارش‌های جدا و محیط آزمون مستقل قابل اجرا هستند.

## Implementation Strategy

ابتدا US1 را به‌عنوان MVP ثبت و ارسال خودکار ثابت کنید. سپس retry تک‌ردیفی و تعارض مصوب را مستقل اضافه کنید. هر سه داستان و تأیید محیط پذیرش برای تصمیم تحویل A.8.02 لازم‌اند.

## Phase 7: Convergence

- [X] T025 Update `apps/web/e2e/tests/a8-02-offline-reconnect.spec.ts`, `apps/web/e2e/tests/a8-02-offline-row-retry.spec.ts`, and `apps/web/e2e/tests/a8-02-offline-approved-conflict.spec.ts` to suppress the post-Dec-5 auto-starting department product tour (`department-mechanical`) and add post-reload persistence assertions on the current specialty-unit UI per FR-002, SC-002, SC-003, and SC-004
- [X] T026 Build the production-like SSR web bundle (`pnpm --filter web build` + `start`) and run a dedicated isolated local API (`V2_OFFLINE_SYNC_ENABLED=true`, seeded with `seed_a1_reference_fixture` and `seed_a8_02_offline_reconnect_fixture --local-dev-passwords`), then execute all three release-profile Playwright specs via `apps/web/e2e/playwright.a8-02.config.ts` (US1 10+ ops auto-reconnect + general notes, US2 9+1 isolated row retry + superseding ID, US3 approved-report conflict + FA/EN keyboard + unauthorized denial + authorized notes transfer) per FR-001, FR-002, FR-003, FR-004, FR-005, and SC-001–SC-004
- [X] T027 Fix any real product, offline-sync, UI, or PWA/reconnect defect reproduced by T026 or T028 on the current post-refactor tree (minimal scoped changes only) and re-run the affected release-profile and unit/backend suites to green per FR-002–FR-006 and Constitution V
- [X] T028 Re-run the cross-cutting 037 offline browser regressions (`unit-offline-entry`, `unit-offline-recovery`, `unit-offline-ten-operations`, `unit-offline-row-retry`, `unit-offline-interruption`, `unit-offline-conflict`, `unit-offline-status`, `unit-offline-legacy-upgrade`) and `apps/web/src/app/lib/__tests__/syncOperations.test.ts` on the current changed tree to verify refresh/restart survival, lost-response replay idempotency, two-tab fencing, and FA/EN status accessibility per FR-006 and SC-005
- [X] T029 Run backend pytest regressions (`sub_reports/tests/test_sync_operations_api.py`, `test_sync_operation_idempotency.py`, `test_sync_concurrent_replay.py`, `test_offline_target_isolation.py`, `test_offline_correction_transfer.py`, `field_reports/tests/test_daily_report_derived_readonly.py`), `makemigrations --check --dry-run`, `verify_blueprint_schema`, and `pnpm typecheck` on the final changed tree per FR-006, SC-005, and Constitution VI
- [X] T030 Update `specs/065-a8-offline-reconnect/evidence/{browser,backend,backend-frontend-unit,migration,typecheck,acceptance-environment}.md` with 2026-12-07 current-tree verification evidence (distinguishing local release-profile proof from external hosted staging deployment), update `apps/web/src/app/data/delivery-plan.ts` only if warranted by verified gates (otherwise clearly document remaining external gate), and run `graphify update .` per Constitution VI and T024
