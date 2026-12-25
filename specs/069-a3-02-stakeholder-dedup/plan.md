# Implementation Plan: A.3.02 — کنترل ثبت و ویرایش اطلاعات تکراری ذی‌نفعان

**Branch**: `069-a3-02-stakeholder-dedup` | **Date**: 2026-12-23 | **Spec**: [spec.md](spec.md)  
**Policy Input**: [`docs/delivery/A3-01-stakeholder-identity-policy.md`](../../docs/delivery/A3-01-stakeholder-identity-policy.md) (تصمیم مصوب `D06` در `2026-12-23`)

## Summary

این طرح پیاده‌سازی کار **A.3.02** («کنترل ثبت و ویرایش اطلاعات تکراری ذی‌نفعان») را بر پایهٔ چهار بند مصوب تصمیم `D06` مشخص می‌کند: افزودن فیلدهای اختیاری `entity_type` (`person`/`organization`) و `identity_number` (کد ملی ۱۰ رقمی / شناسهٔ ملی ۱۱ رقمی معتبر) همراه با ستون‌های نرمال‌شدهٔ ماندگار روی مدل [`Stakeholder`](../../apps/api/core/projects/models.py#L603-L639)، اعمال قید یکتای جزئی در PostgreSQL روی رکوردهای فعال در همان پروژه و نقش (`is_deleted=False`, `status='active'`)، سرویس متمرکز یکسان‌سازی نگارش فارسی/عربی، قالب تلفن ایران و ایمیل در `POST` و `PATCH`، جریان دو‌مرحله‌ای `409 Conflict` (`stakeholder_duplicate_identity` غیرقابل عبور و `stakeholder_possible_duplicate` قابل ادامه با `confirm_duplicate: true`) با حفظ کامل محرمانگی (`view_sensitive_contacts`)، و مجوز مستقل `view_deleted_stakeholders` برای اطلاع غیرمسدودکنندهٔ سابقهٔ حذف نرم‌شده و بازیابی صرفاً صریح.

## Technical Context

**Language/Version**: Python 3.12 (Django 4.2.11، Django REST Framework)، TypeScript / React Router 7 + Vite (وب).  
**Primary Dependencies**: Django ORM + PostgreSQL partial `UniqueConstraint`، DRF `ConflictError` / `CodedValidationError` ([`config/exceptions.py`](../../apps/api/core/config/exceptions.py))، زیرساخت مجوزهای پروژه‌ای [`permissions/`](../../apps/api/core/permissions/)، TanStack Query و `ApiRequestError` در [`apps/web/src/app/lib/api-client.ts`](../../apps/web/src/app/lib/api-client.ts).  
**Storage**: PostgreSQL (دو migration: schema + backfill + partial unique constraint در `projects` و ردیف کاتالوگ مجوز در `master_data`) و Redis برای سرویس‌های استاندارد پروژه.  
**Testing**: `pytest` با `@pytest.mark.django_db` روی PostgreSQL (شامل تست هم‌زمانی و migration)، `pnpm typecheck` و Playwright E2E دوزبانه (`fa` و `en`).  
**Target Platform**: Linux server (API) و مرورگرهای مدرن وب (فارسی RTL و انگلیسی LTR).  
**Project Type**: Monorepo web application (`apps/api` + `apps/web`).  
**Performance Goals**: بررسی تعارض قطعی، هشدار نام+تماس و سابقهٔ حذف‌شده هرکدام با یک پرس‌وجوی ایندکس‌شده روی `project_id` بدون اسکن کامل جدول یا پیمایش پایتونی کل ذی‌نفعان.  
**Constraints**: حفظ سازگاری با Django 4.2.11؛ بدون ایجاد شکست روی رکوردهای موجود فاقد شناسهٔ رسمی؛ بدون تغییر در تفکیک `Stakeholder (role='contractor')` و `Subcontractor`؛ عدم افشای هیچ فیلد محرمانه یا دادهٔ پروژهٔ دیگر در پاسخ و خطاها.  
**Scale/Scope**: محدود به بستهٔ `A.3.02` (مدل/سرویس/API/مجوز/migration ذی‌نفعان و صفحهٔ `/projects/:projectId/stakeholders`)؛ خارج از دامنهٔ `A.3.03` (خروجی فایل)، `A.3.04` (گسترش نقش‌ها) و `A.3.05` (walkthrough نهایی کل فاز).

## Constitution Check

*GATE: Evaluated before Phase 0 research and re-checked after Phase 1 design — ALL PASS.*

| اصل قانون اساسی | ارزیابی پیش و پس از طراحی |
| --- | --- |
| **I. Server-Enforced Authorization & Tenant/Project Isolation** | **PASS** — تمام بررسی‌های تکرار به `project_id` محدودند (صفر استعلام بین‌پروژه‌ای). نمایش `email`، `phone` و `identity_number` و بدنهٔ هشدار/خطا سمت سرور بر پایهٔ `view_sensitive_contacts` کنترل می‌شود. اطلاع سابقهٔ حذف‌شده و مسیر `restore/` نیازمند مجوز مستقل `view_deleted_stakeholders` بوده و از استثنای مشاهدهٔ سازمانی (`HasProjectPermission`) مستثنی است. |
| **II. Data Integrity & End-to-End Domain Consistency** | **PASS** — قید یکتای جزئی DB، اعتبارسنجی سرویس در `POST`/`PATCH`/`restore/`، backfill رکوردهای قبلی در migration، redaction در `StakeholderSerializer` و `permissions/redaction.py`، و رابط وب همگی هم‌راستا طراحی شده‌اند. پیوند `UUID` در `Project.contractor_ref` و `CommunicationPlan` حفظ می‌شود و `Subcontractor` دست‌نخورده می‌ماند. |
| **III. Bilingual & Locale-Correct Experience** | **PASS** — کدهای API (`stakeholder_duplicate_identity`، `stakeholder_possible_duplicate`، `invalid_national_id`، `view_deleted_stakeholders`) مستقل از زبان هستند و تمام پیام‌ها، برچسب‌ها و دکمه‌های UI در `fa.json` و `en.json` بومی‌سازی و در مرورگر بررسی می‌شوند. |
| **IV. Explicit, Safe Business Mutations** | **PASS** — عبور از هشدار تکرار احتمالی فقط با اقدام و فیلد صریح `confirm_duplicate: true` ممکن است؛ حذف نرم هیچ‌گاه به‌صورت خودکار بازیابی یا ادغام نمی‌شود و بازیابی فقط با اقدام صریح `POST .../restore/` و کنترل تعارض فعال انجام می‌شود. |
| **V. Minimal Coherent Changes** | **PASS** — توسعه روی مدل `Stakeholder`، `StakeholderViewSet`، `ConflictError`، `permissions/constants.py`، `redaction.py` و صفحهٔ موجود `project-stakeholders.tsx` انجام می‌شود؛ هیچ صفحه یا سرویس موازی ساخته نمی‌شود. |
| **VI. Evidence-Based Verification** | **PASS** — طرح اعتبارسنجی در [quickstart.md](quickstart.md) آزمون‌های pytest (۲۱ سناریوی `SC-01` تا `SC-21` + هم‌زمانی + رگرسیون ACL)، بررسی migration، `pnpm typecheck` و Playwright دوزبانه را به‌تفکیک مشخص کرده است. |
| **VII. Accessible, Practical Construction-Management UX** | **PASS** — فرم‌های ایجاد و ویرایش دارای برچسب پویا، نقش‌های ARIA (`role="alert"`, `role="alertdialog"`, `role="status"`)، حفظ ورودی‌ها هنگام خطا، و عدم پاک‌سازی ناخواستهٔ تماس‌های پنهان هنگام ویرایش هستند. |

## Project Structure

### Documentation (this feature)

```text
specs/069-a3-02-stakeholder-dedup/
├── spec.md                              # مشخصات A.3.02 بر پایهٔ D06 مصوب
├── plan.md                              # این سند (طرح پیاده‌سازی)
├── research.md                          # تصمیم‌های فنی فاز ۰ (نرمال‌سازی، قید DB، محرمانگی، مجوز حذف‌شده)
├── data-model.md                        # تغییرات مدل، ایندکس، گذار وضعیت و migration
├── quickstart.md                        # راهنمای اعتبارسنجی و ماتریس پوشش SC-01..SC-21
└── contracts/
    ├── stakeholders-api.md              # قرارداد کامل API، کدهای 400/409، محرمانگی و restore
    └── stakeholders-ui.md               # قرارداد رابط کاربری، ویرایش، هشدار و تست‌شناسه
```

### Source Code (repository root)

```text
apps/api/core/
├── projects/
│   ├── models.py                        # افزودن StakeholderEntityType، entity_type، identity_number، ستون‌های normalized_* و UniqueConstraint
│   ├── services/
│   │   └── stakeholder_identity.py      # [جدید] یکسان‌سازی فارسی/تلفن/ایمیل/شناسه، اعتبارسنجی کد/شناسه ملی، تشخیص تعارض/هشدار/سابقه حذف‌شده
│   ├── stakeholder_views.py             # به‌روزرسانی StakeholderSerializer و StakeholderViewSet (create/update/restore + redaction)
│   ├── urls.py                          # افزودن مسیر POST <project_pk>/stakeholders/<pk>/restore/
│   ├── migrations/
│   │   └── 0027_stakeholder_identity_dedup.py  # [جدید] فیلدها، backfill نرمال‌سازی، قید یکتای جزئی و ایندکس‌ها
│   └── tests/
│       └── test_stakeholder_identity_dedup.py  # [جدید] پوشش کامل SC-01..SC-21، هم‌زمانی و رگرسیون
├── permissions/
│   ├── constants.py                     # ثبت view_deleted_stakeholders و تخصیص پیش‌فرض به project_manager
│   ├── project.py                       # مستثنی کردن view_deleted_stakeholders از مشاهدهٔ سازمانی
│   └── redaction.py                     # افزودن identity_number و national_id به CONTACT_KEYS
└── master_data/
    └── migrations/
        └── 0021_a3_02_stakeholder_deleted_permission.py  # [جدید] درج کاتالوگ مجوز

apps/web/
├── src/app/
│   ├── lib/api/central-data.ts          # به‌روزرسانی StakeholderRow، deleteStakeholder، restoreStakeholder، confirm_duplicate
│   ├── routes/project-stakeholders.tsx  # فرم ایجاد/ویرایش با نوع هویت و شناسه، پنل هشدار و ادامه، خطای منع، بنر سابقهٔ حذف‌شده
│   └── locales/
│       ├── fa.json                      # کلیدهای ترجمهٔ فارسی A.3.02
│       └── en.json                      # کلیدهای ترجمهٔ انگلیسی A.3.02
└── e2e/tests/
    └── a3-02-stakeholder-dedup.spec.ts  # [جدید] آزمون مرورگر دوزبانه جریان‌های A.3.02
```

**Structure Decision**: توسعه مستقیم در دامنهٔ `projects` (با سرویس متمرکز `projects/services/stakeholder_identity.py`) و استفاده از زیرساخت موجود مجوز، خطای `ConflictError` و صفحهٔ `project-stakeholders.tsx` بدون ایجاد اپلیکیشن یا مسیر موازی.

## Phase 0 — Research Summary

تمامی تصمیم‌های فنی در [research.md](research.md) نهایی و بدون ابهام باز (`NEEDS CLARIFICATION` = صفر) ثبت شده‌اند:
- نوع هویت و اعتبارسنجی دترمینستیک کد ملی ۱۰ رقمی و شناسهٔ ملی ۱۱ رقمی (R1).
- یکسان‌سازی نگارش فارسی/عربی، نقش، تلفن ایران (+ تفکیک داخلی)، ایمیل و ذخیرهٔ ستون‌های نرمال‌شدهٔ ماندگار (R2).
- قید یکتای جزئی PostgreSQL روی رکوردهای فعال در همان پروژه و نقش + تبدیل `IntegrityError` به `409` (R3).
- الگوی اتمی `409` + `confirm_duplicate: true` برای هشدار قابل ادامه (R4).
- محرمانگی `identity_number` و پاک‌سازی کامل پاسخ `409` برای کاربر فاقد `view_sensitive_contacts` (R5).
- مجوز مستقل `view_deleted_stakeholders` برای `deleted_history_notice` و بازیابی صریح `POST .../restore/` (R6).
- تکمیل کنترل‌های ویرایش، حذف، هشدار و اطلاع سابقه در صفحهٔ فعلی ذی‌نفعان (R7).

## Phase 1 — Design & Contracts Summary

- **مدل داده و Migration**: در [data-model.md](data-model.md) تمام فیلدهای جدید، قید `uniq_active_stakeholder_project_type_identity_role`، ایندکس‌ها، گذارهای وضعیت و دو migration با راهبرد حفظ داده‌های قبلی مشخص شده‌اند.
- **قرارداد API**: در [contracts/stakeholders-api.md](contracts/stakeholders-api.md) مسیرها، مجوزها، فیلدهای ورودی/خروجی، کدهای `400`/`409`، قواعد عدم افشای اطلاعات محرمانه، مسیر `restore/` و نگاشت یک‌به‌یک `SC-01` تا `SC-21` تعریف شده‌اند.
- **قرارداد رابط کاربری**: در [contracts/stakeholders-ui.md](contracts/stakeholders-ui.md) کنترل‌های ایجاد/ویرایش/حذف، محافظت از پاک‌شدن ناخواستهٔ تماس‌های پنهان در ویرایش، دیالوگ هشدار و `data-testid`ها تعریف شده‌اند.
- **اعتبارسنجی**: در [quickstart.md](quickstart.md) دستورات اجرای pytest، بررسی migration، `pnpm typecheck`، Playwright دوزبانه و ماتریس پوشش سناریوها مستند شده‌اند.

## Complexity Tracking

انحرافی از هفت اصل قانون اساسی در این طرح وجود ندارد؛ ردیفی برای توجیه نقض لازم نیست.
