# تأیید A.2

نامزد محلی در شاخهٔ `develop` در ۴ دسامبر ۲۰۲۶ بررسی شد. HEAD خط مبنا `ed8c3df93371ef76f8d72d0dcc4971ebaded8fc9` است و تغییرات A.2 در درخت کاری قرار دارند. اثرانگشت SHA-256 بر پایهٔ مسیر و هش محتوای ۴۸ فایل تغییرکردهٔ `apps/` و `e2e/` برابر `7f52cf63167414f1d68737a3fce37382f52bcbbf2ad6f02a8002a9b44ea297e9` است.

## API و PostgreSQL

```bash
cd apps/api/core
TEST_DATABASE_NAME=velora_a2_pytest_1796366749_376782 ../.venv/bin/python -m pytest --reuse-db subcontractors/tests contracts/tests alerts/tests notifications/tests -q --tb=short
```

خروجی `0`، **۱۷۷ آزمون موفق** در ۱۶۰٫۳۷ ثانیه و دو هشدار وابستگی مربوط به ReportLab و PyArrow. آزمون، پیوند اتمی و رقابت حذف یا تغییر نوع، هویت و سابقه، مرز دو پروژه و نقش، نوع سلول و مبلغ دقیق XLSX، دسترسی مالی قرارداد و IPC، هشدار و اعلان پس از لغو دسترسی را پوشش داد. [ماتریس پنج بسته](reconciliation.md).

دو شکست بازتولیدشده با آزمون رگرسیون رفع شدند. پاسخ ثبت قلم قرارداد برای نقش فاقد مالی، نرخ را برمی‌گرداند و مسیر خواندن امتیاز برای نقش فاقد ارزیابی، شناسه‌ها را عرضه می‌کرد. در اجرای نهایی، نرخ و جمع قلم در همان پاسخ خالی و مسیر امتیاز `403` بود. fixture آزمون قدیمی هشدار مسیر بحرانی نیز با فیلدهای ممیزی الزامی هم‌خوان شد.

## مهاجرت کاتالوگ

در پایگاه مستقل `velora_a2_e2e_1796365969_353101`، بازگشت از `0018_a2_subcontractor_permissions` به `0017` و اعمال دوبارهٔ `0018` موفق بودند. مقایسهٔ قبل و بعد، دو ردیف یکتای کاتالوگ، سه اعطای صریح عضو، صفر اعطای خودکار نقش و همان شناسه و FK هر شش پرونده را نشان داد. runner مرورگر همچنین مهاجرت را از پایگاه تازه اعمال کرد.

## بررسی نوع

`pnpm typecheck`، شامل `react-router typegen` و `tsc`، با خروجی `0` کامل شد.

## Chromium و فایل‌ها

```bash
apps/api/.venv/bin/python e2e/a2/run.py
```

Playwright روی پایگاه مستقل `velora_a2_e2e_1796366737_376371` نتیجهٔ **۷ سناریوی موفق** در ۲٫۵ دقیقه را ثبت کرد. خروجی پوستهٔ اجرا `143` بود و فرایند مستقل runner پس از آن ادامه داد، نتیجهٔ نهایی Playwright را در گزارش ثبت کرد و پردازش‌های وب و API و فایل config موقت را جمع کرد. فیلتر `reverse order` در بررسی `--list --grep` با خروجی `0` دقیقاً یک سناریو را انتخاب کرد.

سناریوها، فارسی و انگلیسی، فیلتر صفحه‌کلید، نقش‌های نمونه، پیوند قدیمی و خطای محلی، بازخوانی، تأخیر و ترتیب معکوس پاسخ‌ها و ۱۱ فایل XLSX بازخوانده‌شده را پوشش دادند. [مقادیر مشاهده‌شده و فایل‌ها](reconciliation.md).

پایگاه‌ها و داده‌ها مصنوعی‌اند. اجرای مرورگر از اعلان درون‌برنامه‌ای و cache حافظهٔ فرایند استفاده کرد. ارسال بیرونی، cache چندپردازه و محیط عملیاتی شاهد مستقل ندارند. [وضعیت پذیرش](acceptance.md).

## Phase 9 convergence re-run (2026-12-04T07:53:15Z)

- **HEAD** — `ed8c3df9` (working tree includes Phase 9 localization/UI/test changes)
- **pytest** — `subcontractors/tests` + A.2 contracts/alerts/notifications focused set: **32 passed**
- **typecheck** — `pnpm typecheck` exit **0**
- **e2e** — `apps/api/.venv/bin/python e2e/a2/run.py`: **7 passed** (FA/EN list+dossier, contract form, reverse-order download, role isolation, identity)
- **T038–T044** — completed: Accept-Language contract/risk/XLSX sheet title; detail/list UI i18n + canEval/unavailable gates; AlertAcknowledgeView request context; expanded search/xlsx/sensitive/alert tests

## Phase 10 convergence re-run (2026-12-04T10:37:46Z)

- **HEAD** — `ed8c3df93371ef76f8d72d0dcc4971ebaded8fc9` (working tree includes Phase 10 T045–T048)
- **Tree fingerprint (SHA-256 of sorted content hashes for changed `apps/` + `e2e/` files)** — `ee59d89a01abb5c6e99f2bdee6503ad69b726df5ae4b8a2bc89db5bd293b07e5` (48 files)
- **pytest** — exit **0**, **183 passed**, 2 dependency warnings:

```bash
cd apps/api/core
TEST_DATABASE_NAME=velora_a2_pytest_1796380260_phase10 ../.venv/bin/python -m pytest \
  subcontractors/tests contracts/tests alerts/tests notifications/tests -q --tb=line --create-db
```

- **typecheck** — `pnpm typecheck` exit **0**
- **e2e** — `apps/api/.venv/bin/python e2e/a2/run.py` exit **0**, **7 passed** on isolated DB `velora_a2_e2e_1796380452_68064`
- **T045–T048** — radar/timeline/IPC/warning/activity-export FA+EN UI; serializer `Accept-Language` validation + bilingual contract-link tests; IPC `user?.id`/`canIpcs` gating; Risk KPI/column use dedicated `atRisk` (filter keeps `riskOnly`); removed shadowing `finance_manager_role` fixture in `test_subcontractors.py`

## Phase 11 convergence re-run (2026-12-04T11:45:57Z)

- **HEAD** — `ed8c3df93371ef76f8d72d0dcc4971ebaded8fc9` (working tree includes Phase 11 T049–T050)
- **Tree fingerprint (SHA-256 of sorted content hashes for changed `apps/` + `e2e/` files)** — `c5d54f042898417d0585a6cb2138ee2bcb525cd7969d4a0666f78d9e6132e983` (48 files)
- **typecheck** — `pnpm typecheck` exit **0**
- **e2e** — `apps/api/.venv/bin/python e2e/a2/run.py` exit **0**, **7 passed** on isolated DB `velora_a2_e2e_1796383790_85797` (includes FA/EN `warning-date` assertion: Jalali `1402/10/11` / Gregorian `2024-01-01`)
- **T049–T050** — `WarningTimeline` formats `warning_date`/`resolved_date` via `jalaliToIso` in English; bilingual e2e verifies timeline dates
