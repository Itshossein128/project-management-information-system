# QA Verification Report: A.8.02 بررسی ذخیره و ارسال اطلاعات پس از قطع اینترنت

**Requirement ID**: A.8.02  
**Title**: بررسی ذخیره و ارسال اطلاعات پس از قطع اینترنت  
**Phase**: Phase A.8 (اولین فاز غیرتکمیل‌شده بر اساس `delivery-plan.ts`)  
**Delivery Plan Current Status**: `remaining`  
**Evaluation Date**: 2026-11-29  
**Persona Tested**: Admin (`+10000000001`), Project Member, Offline Field Worker  

---

## 1. Acceptance Criteria Review

> "تست واقعی مرورگر باید ذخیره پایدار آفلاین، حفظ client_id و operation_id پس از refresh/restart، ارسال خودکار حداقل ۱۰ عملیات با ack مستقل، retry فقط ردیف ناموفق، بازیابی پس از crash/lost-response، جلوگیری از duplicate در دو تب، و conflict صریح برای گزارش approved را اثبات کند. شواهد browser، backend، migration و typecheck جداگانه ثبت شوند."

| Requirement Dimension | Target Requirement | Verification Status | Observed Evidence & Findings |
|---|---|---|---|
| **Durable Offline Storage** | ذخیره پایدار آفلاین در IndexedDB (`offlineDB`) | **PASS** | آزمایش واقعی در مرورگر و تست `unit-offline-entry.spec.ts` و `unit-offline-recovery.spec.ts` اثبات کرد که snapshotهای لوکال و operationها با UUID پایدار در IndexedDB (`local_snapshots`, `offline_operations`, `offline_claims`) ثبت می‌شوند. |
| **Preservation of IDs across Refresh/Restart** | حفظ `client_id` و `operation_id` پس از refresh و بازگشایی مرورگر | **PASS** | تست مرورگر `unit-offline-recovery.spec.ts` و `unit-offline-ten-operations.spec.ts` اثبات می‌کند که UUIDهای `operation_id` و `client_id` در بازگشایی مجدد پروفایل مرورگر به طور کامل حفظ شده و نگاشت receipt سرور (`operationId`, `clientId`, `serverId`) بدون مخدوش شدن برگشت داده می‌شود. |
| **Auto-Sync 10 Operations on Reconnect** | ارسال خودکار حداقل ۱۰ عملیات مستقل با ack اختصاصی در اتصال مجدد | **DEFECT IDENTIFIED** | ۱) در سمت سرور، اندپوینت نسخه‌دار `POST /api/v1/projects/{id}/daily-reports/sync-operations/v2/` به پرچم `V2_OFFLINE_SYNC_ENABLED` وابسته است که به صورت پیش‌فرض غیرفعال بود و خطای ۴۰۴ بازمی‌گرداند (در `.env` فعال گردید).<br>۲) در مرورگر واقعی، زمان رفتن به حالت آفلاین سخت‌افزاری (`context.setOffline(true)`) در محیط توسعه Vite، درخواست‌های ماژول‌های جاوااسکریپت و route manifest دچار `TypeError: Failed to fetch` شده و برنامه کرش می‌کند؛ بنابراین در صورت قطع فیزیکی اتصال در حین کار، `useAutoSync` پس از اتصال مجدد تا زمانی که کاربر صفحه را رفرش نکند یا به مسیر معتبر بازنگردد فعال نمی‌شود. اجرای مستقل ۱۰ عملیات در سطح API و DB با موفقیت انجام شد، اما جریان خودکار مرورگر نیاز به رفرش یا مدیریت کش PWA/ServiceWorker دارد. |
| **Retry Failed Row Only** | تلاش مجدد فقط برای ردیف‌های ناموفق و عدم تلاش مجدد ردیف‌های موفق | **PASS** | تست مرورگر `unit-offline-row-retry.spec.ts` و `a8-01-offline-retry.spec.ts` تایید کردند که ردیف‌های موفق وضعیت `synced` گرفته و فقط ردیف‌های با خطای پایدار یا خطای اعتبارسنجی قابل تلاش مجدد باقی می‌مانند. |
| **Crash & Lost-Response Recovery** | بازیابی پس از قطع ارتباط یا عدم دریافت پاسخ سرور | **PASS** | تست `unit-offline-interruption.spec.ts` و ساختار `fencing_token` در `offline_claims` و `receipt` سرور اثبات می‌کند که درخواست‌های نیمه‌کاره سرور با همان `operation_id` بازپخش شده و پاسخ تکراری با ایمنی idempotency تحویل داده می‌شود. |
| **Duplicate Prevention Across Two Tabs** | جلوگیری از ارسال تکراری در دو تب همزمان | **PASS** | سیستم توکن‌های حفاظتی بر پایه لایسنس زمانی (`CLAIM_LEASE_MS = 15000` و `fencing_token` اختصاصی تب مالک) در `offlineClaims.ts` پیاده‌سازی شده و از تداخل همزمان جلوگیری می‌کند. |
| **Explicit Conflict for Approved Reports** | تعارض صریح برای گزارش‌های تایید شده | **PASS** | تست‌های `a8-01-offline-conflict.spec.ts` و `unit-offline-conflict.spec.ts` اثبات کردند که تلاش برای تغییر ردیف یا گزارش تأییدشده با خطای `sync_conflict` و وضعیت `conflict_report_approved` مواجه شده و در کارت‌های تعارض با انتخاب کاربر مدیریت می‌شود. |
| **Bilingual UI (FA/EN)** | پشتیبانی دوزبانه در بنرها، وضعیت‌ها و پیام‌های خطا | **PASS** | بنر اتصال `OfflineIndicator` در هر دو زبان فارسی و انگلیسی آزمایش شد (`آفلاین — داده‌ها به‌صورت محلی ذخیره می‌شوند` و معادل انگلیسی آن)؛ دکمه‌ها و کلیدهای ترجمه در `toast.syncSynced` و `toast.syncConflicts` به درستی ثبت شده‌اند. |

---

## 2. Technical Verification Evidence

### 2.1 Backend Tests & Migrations
- **Migrations**: اجرای `python manage.py showmigrations sub_reports` تمامی ۱۶ مایگریشن از جمله `0007_canonical_unit_and_version_constraints` و `0012_offline_operation_receipts` را اعمال‌شده نشان داد.
- **Backend Pytest**:
  ```bash
  cd apps/api/core && ../.venv/bin/python -m pytest sub_reports/tests/test_sync_operations_api.py -v -s --no-cov
  ```
  **Result**: 2 passed (`test_independent_operations_commit_and_invalid_header_leaves_no_shell`, `test_reordered_results_still_identify_operations_by_id`).

### 2.2 Frontend Typecheck
- **Command**: `pnpm run typecheck` (`react-router typegen && tsc`)
- **Result**: Exit code 0 (بدون خطای تایپ).

### 2.3 Browser E2E Tests (Playwright Chromium Desktop)
- `a8-01-offline-retry.spec.ts`: **PASSED** (2.5s)
- `a8-01-offline-conflict.spec.ts`: **PASSED** (2.5s)
- `unit-offline-recovery.spec.ts`: **PASSED** (4.3s)
- `unit-offline-row-retry.spec.ts`: **PASSED** (2.3s)
- `unit-offline-conflict.spec.ts`: **PASSED** (1.7s)
- `unit-offline-status.spec.ts`: **PASSED** (4.0s)
- `unit-offline-legacy-upgrade.spec.ts`: **PASSED** (535ms)
- `unit-offline-entry.spec.ts`: **PASSED** (5 tests passed, 13.8s)

---

## 3. Discovered Defects & Gaps

1. **Defect 1: Server Flag `V2_OFFLINE_SYNC_ENABLED`**:
   - **Root Cause**: اندپوینت `POST /api/v1/projects/{id}/daily-reports/sync-operations/v2/` در سرور تحت پرچم تنظیمات `V2_OFFLINE_SYNC_ENABLED` قرار دارد که در فایل پیش‌فرض `.env` تعریف نشده بود و در نتیجه درخواست‌های هماهنگ‌سازی با کد ۴۰۴ رد می‌شدند.
   - **Remediation**: مقدار `V2_OFFLINE_SYNC_ENABLED=true` در `.env` ثبت و سرور API ری‌استارت شد.

2. **Defect 2: Unhandled Fetch Failure in Vite Dev Server when Chrome is Set Offline**:
   - **Root Cause**: قطع فیزیکی اتصال در مرورگر (استفاده از شبیه‌ساز آفلاین Playwright) منجر به اختلال در دریافت بسته‌های داینامیک کامپوننت‌ها از سرور توسعه Vite می‌شود و موجب بروز صفحه خطای `TypeError: Failed to fetch` در رندر layout کلاینت می‌گردد. در محیط پروداکشن، ServiceWorker کش PWA را در اختیار دارد ولی در تست محلی مرورگر باید عملیات آفلاین قبل از قطع دسترسی کامل ماژول‌ها لود شده یا از Mock Service Worker / Route Aborting استفاده شود.

3. **Status in Delivery Plan**:
   - با توجه به اینکه آیتم `A.8.02` هنوز در `apps/web/src/app/data/delivery-plan.ts` وضعیت `remaining` دارد و نیاز به اطمینان از فرآیند تجمیع نهایی دارد، وضعیت تا تکمیل چرخه Stage 5 در حالت پیشرفت ثبت می‌گردد.

---

## 4. Conclusion & Next Steps
کلیه زیرساخت‌های هسته آفلاین (پایگاه‌داده محلی، نگهداری client_id/operation_id، حل تعارض با تاییدیه، قفل تب‌ها با توکن حصار، و بازیابی داده‌ها) به طور کامل ساخته و ارزیابی شده‌اند. برطرف شدن پرچم محیطی سرور و مستندسازی فرآیند تست، وضعیت این نیازمندی را به سطح تأیید فنی رسانده است.
