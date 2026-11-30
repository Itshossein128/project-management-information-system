# Quickstart — A.8.02

این راهنما دستورها و نتیجه مورد انتظار برای مرحله اجرا را ثبت می‌کند. [مشخصات](spec.md) · [قرارداد پذیرش](contracts/acceptance-offline-sync.md)

## ۱. آماده‌سازی خط مبنای مشابه انتشار

از ریشه مخزن و ترجیحاً در checkout آزمون نامزد اجرا کنید. یک پایگاه PostgreSQL آزمایشی خالی و Redis جدا داشته باشید. `DATABASE_URL`، `SECRET_KEY` و `CELERY_BROKER_URL` را از تنظیمات همین محیط بگیرید و در خروجی ثبت نکنید. Django از نشانی broker برای Redis cache نیز استفاده می‌کند. هر پورت باید آزاد و مستقل از سرویس جاری باشد. اجرای دستور مستقیم Django از بازخوانی تنظیمات محیط مشترک توسط `django.sh` جلوگیری می‌کند.

ترمینال API پس از export تنظیمات محیط جدا:

```bash
export CORS_ALLOWED_ORIGINS=http://127.0.0.1:55173
export CELERY_TASK_ALWAYS_EAGER=true AUDIT_LOG_ASYNC=false
export V2_OFFLINE_SYNC_ENABLED=true
apps/api/.venv/bin/python apps/api/core/manage.py migrate --noinput
apps/api/.venv/bin/python apps/api/core/manage.py seed_a1_reference_fixture
apps/api/.venv/bin/python apps/api/core/manage.py seed_a8_02_offline_reconnect_fixture --local-dev-passwords
apps/api/.venv/bin/python apps/api/core/manage.py runserver 127.0.0.1:58000 --noreload
```

ترمینال web از همان checkout:

```bash
VITE_API_BASE_URL=http://127.0.0.1:58000/api pnpm --filter web build
HOST=127.0.0.1 PORT=55173 pnpm --filter web start
```

پس از مقایسه با [راهنمای داده A.1](../057-a1-b01-data-contract/quickstart.md)، روی محیط جدا گزارش واحد آزمایشی قابل ویرایش، فعالیت‌ها، نفرات، مصالح، ردیف کنترل و نقش‌های مورد نیاز را فراهم کنید. تأییدکننده باید با ایجادکننده و ارسال‌کننده گزارش متفاوت باشد. در صورت نیاز از نشست آنلاین مجزای ثبت‌کننده یا نقش مجاز سوم برای submit استفاده کنید. شناسه و نسخه گزارش، نقش‌ها، مراجع مؤثر و نامزد را ثبت کنید.

پروفایل انتشار Playwright که در مرحله اجرا آماده می‌شود باید به همین origin و API قابل تنظیم وصل شود، worker مرورگر را مجاز بگذارد و trace اجرای موفق را نگه دارد. در حالت سرویس خارجی، از راه‌اندازی Vite، استفاده تصادفی از listener قبلی، seed سراسری و helper با API هاردکدشده اجتناب شود. پیکربندی فعلی برای خط مبنای توسعه به کار می‌رود. مسیر قبولی به API و DB واقعی متصل باشد. نامزد محیط پذیرش می‌تواند gateway با `/api` هم‌مبدأ و HTTPS داشته باشد. نتیجه loopback در بخش خط مبنای محلی گزارش شود.

## ۲. اجرای سناریوها و نتیجه مورد انتظار

1. **US1، SC-001 و SC-002.** از مسیر ورود و فرم عادی، گزارش موجود را باز کنید و آماده بودن مراجع را ببینید. از Playwright `BrowserContext.setOffline(true)` یا کنترل کامل معادل برای همان مرورگر استفاده کنید. ایجاد، ویرایش و حذف دست‌کم ده هدف مستقل را از فرم انجام دهید. حالت صف را به‌صورت خواندنی ثبت کنید. با `setOffline(false)` اتصال را بازگردانید و بدون reload، اقدام sync یا تغییر مسیر، پاسخ واقعی v2 را ثبت کنید. شناسه و هدف هر نتیجه را با صف و خواندن مستقل داده پایدار تطبیق دهید. ردیف کنترل و شمار اثرهای تکراری را بررسی کنید.
2. **US2 و SC-003.** روی گزارش آزمون جدا، خطای واقعی یک ردیف را پیش از آخرین تغییرهای مستقل ایجاد کنید. قواعد اعتبارسنجی واقعی و داده یا مرجع کنترل‌شده را طوری آماده کنید که خطا در سرور رخ دهد و ساخت فرم مجاز باشد. پس از اتصال، نه نتیجه موفق و یک شکست را در همان دسته اثبات کنید. فقط کنترل retry همان ردیف را به کار ببرید. شناسه یکسان در تلاش با ورودی ثابت و شناسه جدیدِ پیوندخورده پس از اصلاح را با ترافیک واقعی بررسی کنید. صفر عملیات موفق پیشین دوباره فرستاده شود.
3. **US3 و SC-004.** مسیر اول را پس از ذخیره آفلاین در حالت قطع نگه دارید. کاربر مستقل مجاز همان گزارش را از گردش کار واقعی تأیید کند. اتصال اول را بازگردانید. نتیجه واقعی و رابط بازیابی را با نسخه مصوب و صف محلی مقایسه کنید. بعد از مشاهده تعارض، اصلاحیه را با انتخاب صریح در یک اجرای مجاز و رد انتقال را در اجرای جدا با نقش فاقد مجوز بررسی کنید. مسیر بازیابی در FA و EN با صفحه‌کلید قابل استفاده باشد.
4. **SC-005 و کنترل‌های لبه.** بازیابی پس از refresh/restart، قطع دوباره، پاسخ ازدست‌رفته یا هم‌پوشانی را طبق پوشش موجود 037 بررسی و اختلاف ناشی از تغییر را بازآزمایی کنید. پاسخ ناقص، تکراری و نامرتبط با آزمون کنترل‌شده پوشش داده شود. این کنترل‌ها اجرای واقعی سه سناریوی اصلی را تکمیل می‌کنند. [راهنمای 037](../037-daily-offline-sync/quickstart.md)

## ۳. چک‌های متمرکز و ثبت شواهد

نمونه اجرای baseline توسعه در محیط اختصاصی با پورت‌های آزاد ۸۰۰۰ و ۵۱۷۳. ابتدا `.env` همان checkout را با DB و Redis جدا تطبیق دهید. global setup فعلی از `django.sh` استفاده می‌کند و همان فایل را پیش از migrate و seed می‌خواند.

```bash
pnpm exec playwright test --config apps/web/e2e/playwright.config.ts \
  unit-offline-entry.spec.ts unit-offline-ten-operations.spec.ts \
  unit-offline-row-retry.spec.ts unit-offline-conflict.spec.ts
```

از ریشه مخزن، با متغیرهای محیط آزمون و نام DB تست یکتا برای pytest:

```bash
apps/api/.venv/bin/python -m pytest -c apps/api/core/pytest.ini \
  apps/api/core/sub_reports/tests/test_sync_operations_api.py \
  apps/api/core/sub_reports/tests/test_sync_operation_idempotency.py \
  apps/api/core/sub_reports/tests/test_offline_correction_transfer.py
apps/api/.venv/bin/python apps/api/core/manage.py makemigrations --check --dry-run
pnpm typecheck
```

برای browser، backend، migration، typecheck و محیط پذیرش محیط، نسخه، مرجع، نتیجه و موارد باز را جدا ثبت کنید. برای SC-001 وضعیت مؤثر API همان محیط و درخواست معتبر ثبت شود. برای US1 تا US3 از trace و تطبیق خواندنی عملیات و نتیجه پایدار استفاده کنید. گزارش قابل اشتراک باید اسرار را حذف کند.

در محیط پذیرشِ مجاز، نامزد، فعال بودن v2، داده مصنوعی و نقش‌ها را پیش از آزمون تعیین کنید. در صورت فقدان یکی، دقیقاً نام ورودی و SC یا سناریوی مسدود را ثبت کنید. تا ثبت شواهد ضروری، A.8.02 برابر `remaining` می‌ماند.

برای محیط پذیرش، چهار گذرواژهٔ قوی و متفاوت را در یک فایل JSON خصوصی با کلیدهای `registrar`، `submitter`، `approver` و `unauthorized` آماده کنید. فایل را از stdin به فرمان `seed_a8_02_offline_reconnect_fixture --passwords-stdin` بدهید و مسیر فایل را در `A802_TEST_CREDENTIALS_FILE` به Playwright معرفی کنید. حالت `--local-dev-passwords` برای محیط دورریختنی محلی است.
