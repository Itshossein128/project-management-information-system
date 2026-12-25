# Data Model: A.3.02 — کنترل ثبت و ویرایش اطلاعات تکراری ذی‌نفعان

**Feature**: `069-a3-02-stakeholder-dedup`  
**Date**: 2026-12-23  
**Policy Reference**: [`docs/delivery/A3-01-stakeholder-identity-policy.md`](../../docs/delivery/A3-01-stakeholder-identity-policy.md)

---

## ۱. تغییرات مدل `Stakeholder` (`apps/api/core/projects/models.py`)

مدل موجود [`Stakeholder`](../../apps/api/core/projects/models.py#L603-L639) (جدول `stakeholders`، ارث‌برده از `AuditSoftDeleteModel`) بدون تغییر در کلید اصلی `id` (`UUID`) و روابط خارجی موجود توسعه می‌یابد.

### ۱.۱ Enum جدید

| نام | مقادیر | توضیح |
| --- | --- | --- |
| `StakeholderEntityType` | `person` («Person» / شخص حقیقی)<br>`organization` («Organization» / شخص حقوقی) | نوع هویت ذی‌نفع؛ برای رکوردهای قدیمی یا بدون شناسه می‌تواند `''` (نامشخص) باشد. |

### ۱.۲ فیلدهای جدید روی `Stakeholder`

| فیلد | نوع Django | پیش‌فرض / Null | قابل نوشتن از API | حساسیت و نمایش | نقش در مدل |
| --- | --- | --- | --- | --- | --- |
| `entity_type` | `CharField(max_length=20, choices=StakeholderEntityType.choices, blank=True, default='')` | `''` | بله (اختیاری؛ در صورت وجود `identity_number` الزامی) | غیرمحرمانه | تفکیک فضای شناسهٔ شخص حقیقی و شخص حقوقی |
| `identity_number` | `CharField(max_length=20, blank=True, default='')` | `''` | بله (اختیاری؛ نرمال و اعتبارسنجی می‌شود) | **حساس**: بدون `view_sensitive_contacts` مقدار `None` برمی‌گردد | کد ملی ۱۰ رقمی (`person`) یا شناسهٔ ملی ۱۱ رقمی (`organization`) |
| `normalized_name` | `CharField(max_length=220, blank=True, default='')` | `''` | خیر (مشتق سیستمی در `save()`) | داخلی / فقط DB | کلید مقایسهٔ نام پس از یکسان‌سازی فارسی/عربی/نیم‌فاصله/ارقام |
| `normalized_role` | `CharField(max_length=120, blank=True, default='')` | `''` | خیر (مشتق سیستمی در `save()`) | داخلی / فقط DB | کلید مقایسهٔ نقش (`contractor` + نرمال‌سازی متن) |
| `normalized_phone` | `CharField(max_length=40, blank=True, default='')` | `''` | خیر (مشتق سیستمی در `save()`) | داخلی / فقط DB | کلید مقایسهٔ تلفن کانونیکال (با حفظ تفکیک شمارهٔ داخلی) |
| `normalized_email` | `CharField(max_length=254, blank=True, default='')` | `''` | خیر (مشتق سیستمی در `save()`) | داخلی / فقط DB | کلید مقایسهٔ ایمیل (`strip().lower()`) |
| `normalized_identity_number` | `CharField(max_length=20, blank=True, default='')` | `''` | خیر (مشتق سیستمی در `save()`) | داخلی / فقط DB | ارقام ASCII شناسهٔ رسمی معتبر برای قید یکتا و مقایسه |

### ۱.۳ قیود و ایندکس‌های پایگاه داده (`Meta`)

1. **قید یکتای جزئی (Hard Identity Uniqueness — بند ۲ مصوب)**:
   - نام: `uniq_active_stakeholder_project_type_identity_role`
   - فیلدها: `('project', 'entity_type', 'normalized_identity_number', 'normalized_role')`
   - شرط جزئی: `Q(is_deleted=False, status='active') & ~Q(entity_type='') & ~Q(normalized_identity_number='')`
   - تضمین می‌کند در یک پروژه، برای یک نوع هویت و یک نقش مشخص، هر شناسهٔ رسمی معتبر حداکثر روی **یک رکورد فعال** وجود داشته باشد (حتی تحت درخواست‌های هم‌زمان).

2. **ایندکس‌های کمکی برای کارایی هشدار و سابقهٔ حذف‌شده**:
   - `idx_stakeholder_proj_role_name`: `fields=['project', 'is_deleted', 'normalized_role', 'normalized_name']` — برای پرس‌وجوی سریع هشدار بند ۳ (تطابق نام + تماس در همان پروژه و نقش).
   - `idx_stakeholder_proj_del_ident`: `fields=['project', 'is_deleted', 'entity_type', 'normalized_identity_number', 'normalized_role']` — برای بررسی سریع سابقهٔ حذف نرم‌شده (بند ۴) و بررسی تعارض پیش از بازیابی صریح.

---

## ۲. قواعد اعتبارسنجی و محاسبهٔ فیلدهای مشتق

1. **یکپارچگی `entity_type` و `identity_number`**:
   - اگر `identity_number` پس از `strip()` خالی باشد → `identity_number = ''` و `normalized_identity_number = ''` (بدون نیاز به `entity_type`).
   - اگر `identity_number` غیرخالی باشد:
     - `entity_type` MUST یکی از `'person'` یا `'organization'` باشد (در غیر این صورت `400 ValidationError` روی `entity_type`).
     - ارقام فارسی/عربی به ASCII تبدیل و فاصله/خط تیره حذف می‌شوند.
     - اگر `entity_type == 'person'`: باید دقیقاً ۱۰ رقم، غیرتکراری و دارای رقم کنترلی معتبر کد ملی ایران باشد (در غیر این صورت `400` با کد `invalid_national_id`).
     - اگر `entity_type == 'organization'`: باید دقیقاً ۱۱ رقم، غیرتکراری و دارای رقم کنترلی معتبر شناسهٔ ملی اشخاص حقوقی ایران باشد (در غیر این صورت `400` با کد `invalid_organization_national_id`).
2. **همگام‌سازی خودکار در `save()`**:
   - پیش از `super().save(...)` در `Stakeholder`، سرویس یکسان‌سازی مقادیر `normalized_name`، `normalized_role`، `normalized_phone`، `normalized_email` و `normalized_identity_number` را به‌روزرسانی می‌کند (و هنگام `update_fields`، ستون‌های مشتق متناظر را نیز به `update_fields` اضافه می‌کند تا هیچ مسیر ORM دچار ناهماهنگی نشود).

---

## ۳. انتقال وضعیت (State Transitions) و اثر بر قید یکتایی

| گذار وضعیت | بررسی یکتایی قطعی | بررسی هشدار نام+تماس | بررسی سابقهٔ حذف‌شده |
| --- | --- | --- | --- |
| **ایجاد رکورد فعال (`POST`, `status='active'`)** | در برابر رکوردهای فعال دیگر در همان `(project, entity_type, identity, role)` | در برابر رکوردهای حذف‌نشدهٔ دیگر در همان `(project, role)` *(در صورت نبود `confirm_duplicate`)* | فقط برای کاربر دارای `view_deleted_stakeholders` (غیرمسدودکننده) |
| **ایجاد رکورد غیرفعال (`POST`, `status='inactive'`)** | خیر (خارج از شرط `status='active'` قید یکتا) | بله (در برابر رکوردهای حذف‌نشدهٔ همان پروژه و نقش) | فقط برای کاربر دارای `view_deleted_stakeholders` |
| **ویرایش رکورد فعال (`PATCH`, `status='active'`)** | بله با `.exclude(pk=instance.pk)` (به‌ویژه هنگام تغییر `identity_number`، `entity_type` یا `role`) | بله با `.exclude(pk=instance.pk)` اگر نام/تماس/نقش تغییر کرده و `confirm_duplicate` نباشد | خیر |
| **بازفعالسازی (`PATCH`, `inactive` → `active`)** | بله با `.exclude(pk=instance.pk)` — اگر رکورد فعال هم‌شناسه در همان پروژه و نقش باشد، رد (`409`) می‌شود | بله با `.exclude(pk=instance.pk)` اگر `confirm_duplicate` نباشد | خیر |
| **غیرفعالسازی (`PATCH`, `active` → `inactive`)** | خیر (جایگاه فعال را آزاد می‌کند) | خیر (فقط تغییر وضعیت بدون ایجاد تعارض جدید) | خیر |
| **حذف نرم (`DELETE`, `is_deleted=False` → `True`)** | خیر (جایگاه فعال را آزاد می‌کند؛ تاریخچه حفظ می‌شود) | خیر | خیر |
| **بازیابی صریح (`POST .../restore/`, `is_deleted=True` → `False`)** | اگر رکورد حذف‌شده `status='active'` و شناسهٔ معتبر دارد، در برابر رکوردهای فعال فعلی بررسی می‌شود؛ در صورت تعارض رد (`409`) | خیر (اقدام صریح کاربر است) | خیر |

---

## ۴. راهبرد Migration و حفظ داده‌های موجود

1. **`apps/api/core/projects/migrations/0027_stakeholder_identity_dedup.py`** (وابسته به `0026_remove_executionlocation_uniq_exec_location_project_code_and_more`):
   - مرحلهٔ ۱ (Schema): افزودن فیلدهای `entity_type`، `identity_number` و پنج ستون `normalized_*` با پیش‌فرض `''`.
   - مرحلهٔ ۲ (Data Backfill — `RunPython`): پیمایش رکوردهای موجود `Stakeholder` (شامل حذف‌نشده و حذف‌شده از طریق مدیر تاریخی migration) و محاسبهٔ `normalized_name`، `normalized_role`، `normalized_phone`، `normalized_email` و `normalized_identity_number` با همان منطق خالص یکسان‌سازی. *(هیچ رکوردی حذف یا تغییر دادهٔ کاربری داده نمی‌شود؛ از آنجا که `identity_number` برای رکوردهای قبلی `''` است، قید یکتای جزئی روی هیچ رکورد قدیمی شکست نمی‌خورد.)*
   - مرحلهٔ ۳ (Constraints & Indexes): افزودن `uniq_active_stakeholder_project_type_identity_role` و دو ایندکس جست‌وجو.
   - بازگشت (`reverse`): حذف قید و ایندکس‌ها و ستون‌های افزوده‌شده بدون آسیب به ستون‌های قبلی جدول `stakeholders`.
2. **`apps/api/core/master_data/migrations/0021_a3_02_stakeholder_deleted_permission.py`** (وابسته به `0020_shared_measurement_units`):
   - درج ردیف کاتالوگ `('view_deleted_stakeholders', 'View deleted stakeholder history')` در جدول `Permission` و اعطای پیش‌فرض به نقش `project_manager` (هم‌راستا با [`DEFAULT_ROLE_PERMISSIONS`](../../apps/api/core/permissions/constants.py#L59-L60) و [`0018_a2_subcontractor_permissions.py`](../../apps/api/core/master_data/migrations/0018_a2_subcontractor_permissions.py))؛ عملیات بازگشت بدون حذف مجوزهای اعطاشدهٔ دستی (safe no-op).

---

## ۵. موجودیت‌های هم‌جوار (بدون تغییر ساختاری)

- **`Subcontractor`** ([`apps/api/core/subcontractors/models.py:14-31`](../../apps/api/core/subcontractors/models.py#L14-L31)): بدون هیچ تغییر مدل یا قید مشترک؛ تفکیک کامل از `Stakeholder` حفظ می‌شود.
- **`Project.contractor_ref`** و **`CommunicationPlan.stakeholder`**: به `Stakeholder.id` (`UUID`) متصل می‌مانند و از تغییرات `A.3.02` آسیب نمی‌بینند.
- **`permissions/redaction.py`**: افزودن `'identity_number'` و `'national_id'` به `CONTACT_KEYS` بدون تغییر ساختار مدل.
