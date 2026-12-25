# Quickstart & Validation Guide: A.3.02 — کنترل ثبت و ویرایش اطلاعات تکراری ذی‌نفعان

**Feature**: `069-a3-02-stakeholder-dedup`  
**Policy Reference**: [`docs/delivery/A3-01-stakeholder-identity-policy.md`](../../docs/delivery/A3-01-stakeholder-identity-policy.md)  
**Contracts**: [API Contract](contracts/stakeholders-api.md) · [UI Contract](contracts/stakeholders-ui.md) · [Data Model](data-model.md)

---

## ۱. پیش‌نیازهای محیط اجرا

1. فعال بودن سرویس‌های PostgreSQL (پورت `5433`) و Redis (پورت `6379`) و تنظیم متغیرهای `.env` (شامل `DATABASE_URL`).
2. نصب وابستگی‌های API در `apps/api/.venv` (با نسخهٔ تثبیت‌شدهٔ Django 4.2.11) و وابستگی‌های وب با `pnpm`.
3. اعمال migrationهای جدید پیش از اجرای آزمون‌ها و سرور:
   ```bash
   cd apps/api/core && set -a && source ../../../.env && set +a
   ../.venv/bin/python manage.py migrate
   ```

---

## ۲. دستورات اعتبارسنجی (پس از پیاده‌سازی)

### ۲.۱ آزمون‌های Backend و Migration (`pytest` روی PostgreSQL)
```bash
cd apps/api/core && set -a && source ../../../.env && set +a
../.venv/bin/python -m pytest \
  projects/tests/test_stakeholder_identity_dedup.py \
  projects/tests/test_stakeholder_contacts_acl.py \
  projects/tests/test_contractor_stakeholder_filter.py \
  projects/tests/test_central_data_stakeholders.py \
  projects/tests/test_nested_export_redaction.py \
  permissions/tests/test_redaction.py
```

بررسی برگشت و اعمال مجدد migration روی دیتابیس تست جداگانه:
```bash
cd apps/api/core && set -a && source ../../../.env && set +a
../.venv/bin/python manage.py migrate projects 0026
../.venv/bin/python manage.py migrate projects 0027
../.venv/bin/python manage.py verify_blueprint_schema
```

### ۲.۲ Typecheck رابط وب
```bash
pnpm typecheck
```

### ۲.۳ آزمون مرورگر دوزبانه (Playwright)
```bash
pnpm --filter web test:e2e -- e2e/tests/a3-02-stakeholder-dedup.spec.ts
```

---

## ۳. ماتریس اعتبارسنجی سناریوهای مصوب `D06`

| گروه آزمون | سناریوهای پوششی (`A3-01`) | لایهٔ اثبات | نتیجهٔ مورد انتظار |
| --- | --- | --- | --- |
| **اعتبارسنجی و اختیاری بودن شناسه** | `SC-01`, `SC-02`, `SC-03` | Backend API + UI | ثبت با و بدون کد ملی/شناسه ملی موفق (`201`)؛ شناسهٔ نامعتبر یا بدون نوع هویت رد (`400`). |
| **منع قطعی هویت در پروژه و نقش فعال** | `SC-04`, `SC-05` + رقابت هم‌زمان | Backend API + PostgreSQL partial unique constraint + UI | تکرار شناسهٔ معتبر روی رکورد فعال در همان پروژه و نقش (`پیمانکار`/`contractor` و ارقام فارسی) رد (`409 stakeholder_duplicate_identity`)؛ شناسه‌های معتبر متفاوت بدون هشدار مجاز (`201`). |
| **مرز پروژه، نقش دیگر، غیرفعال و `Subcontractor`** | `SC-06`, `SC-07`, `SC-08`, `SC-09` | Backend API | همان شناسه در پروژهٔ ب، در نقش دیگر، در کنار رکورد غیرفعال، و هم‌نشینی با `Subcontractor` همنام همگی مجاز (`201`). |
| **هشدار نام+تماس در برابر همنامی/تماس مشترک/خالی** | `SC-10`, `SC-11`, `SC-12`, `SC-13`, `SC-14` | Backend API + UI (`fa` & `en`) | همنامی به‌تنهایی، شماره/ایمیل مشترک به‌تنهایی و تماس خالی بدون هشدار (`201`)؛ تطابق نام+تماس نرمال‌شده در همان پروژه و نقش → `409 stakeholder_possible_duplicate` و با `confirm_duplicate: true` → `201`. |
| **محرمانگی هشدار، خطا و صادرات** | `SC-15`, `SC-16` + `redaction` | Backend ACL pytest | برای ویرایشگر فاقد `view_sensitive_contacts`، پاسخ `409` هیچ شماره، ایمیل، کد ملی یا جزئیات رکورد دیگر را آشکار نمی‌کند؛ در `GET` و `redaction.py` نیز `identity_number` پنهان است. |
| **ویرایش (`PATCH`)** | `SC-17`, `SC-18`, `SC-19` | Backend API + UI | ویرایش خود رکورد موفق (`200`)؛ تغییر شناسه/نقش/بازفعالسازی متعارض رد (`409`)؛ ویرایش به نام+تماس مشابه → هشدار قابل ادامه. |
| **حذف نرم و بازیابی صریح** | `SC-20`, `SC-21` + `POST .../restore/` | Backend ACL pytest + UI | ثبت جدید پس از حذف نرم همیشه موفق (`201`) و بدون بازیابی خودکار؛ `deleted_history_notice` فقط برای کاربر دارای `view_deleted_stakeholders` برمی‌گردد؛ بازیابی فقط با `POST .../restore/` و کنترل نبود تعارض فعال انجام می‌شود. |

---

## ۴. مرز شواهد تحویل (اصل VI)

در گزارش نهایی پیاده‌سازی `A.3.02` باید به‌تفکیک گزارش شود:
1. نتیجهٔ pytest (تعداد دقیق آزمون‌های `SC-01` تا `SC-21` + آزمون‌های هم‌زمانی و رگرسیون ذی‌نفعان).
2. نتیجهٔ migration (اعمال روی دادهٔ موجود، backfill ستون‌های نرمال‌شده و `verify_blueprint_schema`).
3. نتیجهٔ `pnpm typecheck`.
4. نتیجهٔ آزمون مرورگر Playwright در دو زبان فارسی و انگلیسی (ثبت، خطای منع، هشدار و ادامه، ویرایش، محرمانگی).
5. ذکر صریح هر سرویس یا محیط بررسی‌نشده (مثلاً محیط تولید زنده یا خروجی فایل `A.3.03`).

## نتایج اجرای محلی در ۲۰۲۶-۱۲-۲۳

- **SC-001 تا SC-004** — در شش فایل آزمون، ۴۵ تست pytest روی PostgreSQL موفق شد. ۲۳ مورد در [آزمون هویت](../../apps/api/core/projects/tests/test_stakeholder_identity_dedup.py) و ۲۲ مورد در آزمون‌های رگرسیون، مجوز و خروجی تو‌در‌تو اجرا شد. در آزمون هم‌زمانی، دو درخواست پیش از درج منتظر یکدیگر ماندند. یکی پاسخ ۲۰۱ و دیگری ۴۰۹ گرفت و تنها یک ردیف فعال باقی ماند.
- **دادهٔ آزمون** — رقم کنترل بعضی نمونه‌های سند سیاست با الگوریتم مصوب سازگار نیست. برای مثال، شناسهٔ سازمانی `10101234567` معتبر نیست. آزمون موفق از `10101234565` و آزمون خطا از `10101234566` استفاده می‌کند.
- **SC-005** — `pnpm typecheck` و هر دو اجرای [آزمون مرورگر](../../apps/web/e2e/tests/a3-02-stakeholder-dedup.spec.ts) در Chromium فارسی و انگلیسی موفق شد. آزمون، منع قطعی، انصراف و ادامه در هشدار ثبت و ویرایش، حذف و ثبت مجدد، و حفظ داده‌های پنهان را در درخواست و پاسخ واقعی بررسی کرد. بازیابی صریح در سطح API آزموده شد.
- **SC-006** — در پایگاه دادهٔ جداگانه، دو چرخهٔ بازگشت و اعمال مجدد `projects 0026 → 0027` و `master_data 0020 → 0021` انجام شد. پس از هر چرخه، نام، نقش، تلفن، ایمیل و وضعیت حذف دو ردیف قدیمی (عادی و حذف‌شده) حفظ شد و مقادیر نرمال‌شده با انتظار مطابقت داشت. `verify_blueprint_schema` هر ۴۰ جدول اصلی را یافت.
- محیط تولید و فایل خروجی A.3.03 بررسی نشدند. هنگام ایجاد پروژهٔ آزمایشی، انتشار رخداد `schedule.updated` به علت در دسترس نبودن RabbitMQ انجام نشد. ایجاد پروژه و عملیات ذی‌نفعان موفق بودند.
