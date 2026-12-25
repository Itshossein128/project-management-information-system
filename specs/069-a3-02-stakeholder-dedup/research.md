# Research & Technical Decisions: A.3.02 — کنترل ثبت و ویرایش اطلاعات تکراری ذی‌نفعان

**Feature**: `069-a3-02-stakeholder-dedup`  
**Date**: 2026-12-23  
**Policy Input**: [`docs/delivery/A3-01-stakeholder-identity-policy.md`](../../docs/delivery/A3-01-stakeholder-identity-policy.md) (D06 Confirmed `2026-12-23`)

---

## R1. نوع هویت (`entity_type`) و شناسهٔ رسمی اختیاری (`identity_number`)

- **Decision**:
  - افزودن دو فیلد اختیاری روی مدل [`Stakeholder`](../../apps/api/core/projects/models.py#L603-L639):
    - `entity_type` از نوع `CharField(max_length=20, blank=True, default='')` با مقادیر مجاز `person` (شخص حقیقی) و `organization` (شخص حقوقی / سازمان).
    - `identity_number` از نوع `CharField(max_length=20, blank=True, default='')`.
  - وقتی `identity_number` خالی است، `entity_type` نیز می‌تواند خالی (برای سازگاری کامل با رکوردهای قدیمی و درخواست‌های موجود) یا مشخص باشد.
  - وقتی `identity_number` غیرخالی است، `entity_type` باید صریحاً `person` یا `organization` باشد و اعتبارسنجی استاندارد ایران پس از یکسان‌سازی ارقام فارسی/عربی و حذف فاصله/خط تیره اجرا می‌شود:
    - `person`: کد ملی ۱۰ رقمی (غیرتکراری مثل `1111111111`، رقم کنترلی استاندارد پیمانه ۱۱).
    - `organization`: شناسهٔ ملی ۱۱ رقمی اشخاص حقوقی (غیرتکراری، الگوریتم استاندارد ضرایب `[29, 27, 23, 19, 17, 29, 27, 23, 19, 17]` با `d = d[9] + 2` و پیمانه ۱۱).
- **Rationale**:
  - منطبق با بند ۱ مصوب `D06` (اختیاری بودن شناسه، اعتبارسنجی پیش از اتکا برای تشخیص قطعی) و اصل II و V قانون اساسی (حفظ داده‌های موجود بدون برچسب‌گذاری غلط رکوردهای قدیمی که ممکن است شرکت یا شخص باشند).
  - بدون نیاز به کتابخانهٔ خارجی و کاملاً سازگار با محدودیت Django 4.2.11.
- **Alternatives considered**:
  - *پیش‌فرض کردن `entity_type='person'` برای رکوردهای قبلی*: رد شد؛ پیمانکاران قدیمی مثل `Contractor Alpha` یا «سازه شرق» به اشتباه شخص حقیقی برچسب می‌خوردند.
  - *دو ستون مجزا (`national_code` و `org_national_id`)*: رد شد؛ قید یکتای جزئی واحد را به دو قید جدا و اعتبارسنجی دوگانه تبدیل می‌کرد و پیچیدگی API/UI را افزایش می‌داد.

---

## R2. یکسان‌سازی نگارش و ستون‌های نرمال‌شدهٔ ماندگار

- **Decision**:
  - ایجاد سرویس متمرکز `apps/api/core/projects/services/stakeholder_identity.py` شامل توابع خالص و دترمینستیک:
    - `normalize_persian_text(value)`: حذف فاصله‌های ابتدا/انتها، تبدیل `ي`→`ی`، `ك`→`ک`، `ة`→`ه`، `أ`/`إ`→`ا`، حذف اعراب (`\u064b-\u065f`، `\u0670`) و کشیده (`\u0640`)، تبدیل نیم‌فاصله (`\u200c`) و چندفاصلهٔ متوالی به یک فاصله، تبدیل ارقام فارسی/عربی به ASCII و `casefold()`.
    - `normalize_role_key(value)`: ابتدا اجرای `normalize_stakeholder_role(value)` ([`contractor_utils.py:20-27`](../../apps/api/core/projects/contractor_utils.py#L20-L27)) تا `'پیمانکار'` و `'Contractor'` به `'contractor'` نگاشت شوند، سپس `normalize_persian_text(...)` برای سایر نقش‌ها.
    - `normalize_phone_key(value)`: تبدیل ارقام فارسی/عربی به ASCII؛ تشخیص و جداسازی شمارهٔ داخلی (`داخلی`، `ext`، `x`، `#`) در صورت وجود؛ حذف فاصله، `-`، `(`، `)`، `.`؛ یکسان‌سازی پیش‌شماره‌های ایران (`+98`، `0098`، `98`، `0` به قالب کانونیکال `+98...` برای شماره‌های ۱۰رقمی پس از پیش‌شماره و حفظ ارقام بین‌المللی دیگر)؛ اتصال داخلی نرمال‌شده با جداکنندهٔ ثابت (مثلاً `+982188776655#104`) تا دو داخلی متفاوت روی یک خط ثابت یکسان تلقی نشوند.
    - `normalize_email_key(value)`: `strip().lower()`.
    - `normalize_identity_number(value)`: تبدیل ارقام فارسی/عربی به ASCII و حذف فاصله و `-`.
  - ذخیرهٔ ستون‌های مشتق `normalized_name`، `normalized_role`، `normalized_phone`، `normalized_email` و `normalized_identity_number` روی مدل `Stakeholder`، مقداردهی خودکار در `save()` و backfill داده‌های قبلی در migration داده‌ای.
- **Rationale**:
  - ایندکس تابعی ساده در PostgreSQL (مانند `Lower`) توان یکسان‌سازی حروف فارسی/عربی، نیم‌فاصله، نقش پیمانکار و قالب تلفن ایران را ندارد. ستون‌های نرمال‌شدهٔ ماندگار هم امکان تعریف `UniqueConstraint` بومی Django/PostgreSQL را می‌دهند و هم پرس‌وجوهای هشدار و سابقهٔ حذف‌شده را با ایندکس سریع و بدون اسکن پایتونی انجام می‌دهند.
- **Alternatives considered**:
  - *مقایسهٔ در حافظه (Python scan) روی همهٔ ذی‌نفعان پروژه*: رد شد؛ در برابر شرایط مسابقه (race condition) قید دیتابیس ایجاد نمی‌کند و با رشد تعداد ذی‌نفعان ناکارآمد است.
  - *استفاده از افزونه‌های PostgreSQL یا تابع PL/pgSQL*: رد شد؛ پیچیدگی نگهداری migration و تست را بالا می‌برد و با اصل V (تغییر حداقلی) سازگار نیست.

---

## R3. قید یکتای جزئی پایگاه داده و ایمنی هم‌زمانی (Concurrency / Retry)

- **Decision**:
  - تعریف قید یکتای جزئی در `Stakeholder.Meta.constraints` (هم‌الگو با [`ExecutionLocation`](../../apps/api/core/projects/location_models.py#L56-L62)):
    ```python
    models.UniqueConstraint(
        fields=['project', 'entity_type', 'normalized_identity_number', 'normalized_role'],
        condition=(
            Q(is_deleted=False, status=StakeholderStatus.ACTIVE)
            & ~Q(entity_type='')
            & ~Q(normalized_identity_number='')
        ),
        name='uniq_active_stakeholder_project_type_identity_role',
    )
    ```
  - اجرای ذخیره در `StakeholderIdentityService` درون `transaction.atomic()` و تبدیل `IntegrityError` ناشی از این قید به خطای ساختاریافتهٔ `ConflictError` (`409`، `code='stakeholder_duplicate_identity'`).
- **Rationale**:
  - دقیقاً بند ۲ و ۴ مصوب `D06` را در سطح پایگاه داده تضمین می‌کند: فقط رکوردهای **فعال** (`is_deleted=False` و `status='active'`) با شناسهٔ رسمی غیرخالی در همان پروژه، همان نوع هویت و همان نقش یکتا هستند؛ رکوردهای غیرفعال، حذف نرم‌شده، فاقد شناسه، نقش دیگر یا پروژهٔ دیگر آزادند.
  - درخواست‌های هم‌زمان یا retry هرگز دو رکورد فعال متعارض یا خطای `500` تولید نمی‌کنند.
- **Alternatives considered**:
  - *قید یکتا روی کل جدول بدون شرط `status='active'`*: رد شد؛ با نص صریح بند ۲ و ۴ مصوب («تطابق با یک رکورد فعال در همان پروژه و همان نقش») تعارض داشت.
  - *فقط بررسی در سطح serializer بدون قید DB*: رد شد؛ در درخواست‌های هم‌زمان آسیب‌پذیر به race condition است و با نیاز `A.3.02` («کنترل تکرار و migration لازم») هم‌خوان نیست.

---

## R4. قرارداد هشدار با امکان ادامه (`409` + `confirm_duplicate`)

- **Decision**:
  - استفاده از `ConflictError` موجود در [`apps/api/core/config/exceptions.py:19-28`](../../apps/api/core/config/exceptions.py#L19-L28) (که در [`apps/web/src/app/lib/api-client.ts:177-182`](../../apps/web/src/app/lib/api-client.ts#L177-L182) مستقیماً به `ApiRequestError(message, status, code, details)` تبدیل می‌شود) برای دو وضعیت متمایز:
    1. **تعارض قطعی شناسه (قابل عبور نیست)**: HTTP `409` با `error.code = "stakeholder_duplicate_identity"`.
    2. **هشدار تکرار احتمالی (قابل ادامه با تأیید صریح)**: HTTP `409` با `error.code = "stakeholder_possible_duplicate"` و `error.details.can_continue = true` و `error.details.requires_confirmation = true`.
  - پذیرش فیلد write-only اختیاری `confirm_duplicate: boolean` (پیش‌فرض `false`) در بدنهٔ `POST /stakeholders/` و `PATCH /stakeholders/{pk}/`. وقتی `confirm_duplicate=true` ارسال شود، فقط هشدار احتمالی عبور داده می‌شود و تعارض قطعی شناسه همچنان مسدود می‌ماند.
- **Rationale**:
  - اتمی و یکپارچه برای هم `POST` و هم `PATCH` و هم کلاینت‌های مستقیم API؛ نیازی به endpoint پیش‌بررسی جداگانه (که بین بررسی و ثبت می‌تواند stale شود) ندارد و با زیرساخت خطای فعلی Velora کاملاً هماهنگ است.
- **Alternatives considered**:
  - *endpoint جداگانه `/stakeholders/check-duplicate/`*: رد شد؛ ریسک TOCTOU دارد و کلاینت‌هایی که مستقیماً `POST`/`PATCH` می‌زنند از هشدار محافظت نمی‌شوند.
  - *ذخیرهٔ فوری همراه با هشدار در `201`*: رد شد؛ اگر کاربر منصرف شود، رکورد تکراری از قبل ثبت شده است و نقض اصل IV (عملیات ایمن و صریح) است.

---

## R5. محرمانگی در پاسخ‌ها، هشدارها، خطاها و صادرات

- **Decision**:
  - **پنهان‌سازی `identity_number`**: در [`StakeholderSerializer.to_representation`](../../apps/api/core/projects/stakeholder_views.py#L53-L64)، وقتی کاربر فاقد `view_sensitive_contacts` است، علاوه بر `email=None` و `phone=None`، فیلد `identity_number=None` نیز پنهان می‌شود (`contacts_redacted=True`). همچنین کلیدهای `'identity_number'` و `'national_id'` به `CONTACT_KEYS` در [`apps/api/core/permissions/redaction.py:21-31`](../../apps/api/core/permissions/redaction.py#L21-L31) افزوده می‌شوند تا خروجی‌های تو در تو (`report_export_service.py:202`) و `A.3.03` به‌صورت خودکار ایمن باشند.
  - **پاک‌سازی بدنهٔ هشدار و خطا (`409`)**:
    - برای کاربر **فاقد** `view_sensitive_contacts`: در هر دو خطای `stakeholder_duplicate_identity` و `stakeholder_possible_duplicate` هیچ‌یک از مقادیر `phone`، `email`، `identity_number`، `matched_channels` یا `id`/`name`/`organization_name` رکورد موجود بازگردانده نمی‌شود؛ تنها پیام خنثی و بومی‌سازی‌شده همراه با `can_continue` / `requires_confirmation` برمی‌گردد.
    - برای کاربر **دارای** `view_sensitive_contacts`: می‌توان `matched_channels` (`["phone"]` / `["email"]`) و `candidate_count` را برای تصمیم آگاهانه برگرداند، ولی نیازی به بازتاب خام مقادیر محرمانه در بدنهٔ خطا نیست.
- **Rationale**:
  - اجرای دقیق بند ۳ مصوب `D06` («متن هشدار برای کاربر فاقد مجوز، شماره، ایمیل یا جزئیات رکورد دیگر را آشکار نکند») و جلوگیری از حملهٔ استنتاجی (oracle) توسط ویرایشگر فاقد `view_sensitive_contacts` ([`test_stakeholder_contacts_acl.py:103-138`](../../apps/api/core/projects/tests/test_stakeholder_contacts_acl.py#L103-L138)).
- **Alternatives considered**:
  - *نمایش نام رکورد موجود در هشدار برای ویرایشگر فاقد `view_sensitive_contacts`*: رد شد؛ با نص بند ۳ («یا جزئیات رکورد دیگر را آشکار نکند») تعارض دارد و امکان کشف صاحب شمارهٔ پنهان را می‌دهد.

---

## R6. مجوز سابقهٔ رکوردهای حذف‌شده (`view_deleted_stakeholders`) و بازیابی صریح

- **Decision**:
  - ثبت مجوز پروژه‌ای جدید `view_deleted_stakeholders` («View deleted stakeholder history») در:
    - [`apps/api/core/permissions/constants.py`](../../apps/api/core/permissions/constants.py) (قابل تخصیص به نقش‌ها و استثنای عضو؛ در `project_manager` موجود است و از سایر نقش‌ها مستثنی است).
    - Migration کاتالوگ `apps/api/core/master_data/migrations/0021_a3_02_stakeholder_deleted_permission.py` با همان الگوی [`0018_a2_subcontractor_permissions.py`](../../apps/api/core/master_data/migrations/0018_a2_subcontractor_permissions.py).
    - افزودن `'view_deleted_stakeholders'` به فهرست استثناهای مشاهدهٔ سازمانی در [`apps/api/core/permissions/project.py:237-242`](../../apps/api/core/permissions/project.py#L237-L242) تا ناظر سازمانی بدون عضویت/مجوز صریح به سوابق حذف‌شده دسترسی نگیرد.
  - **اطلاع غیرمسدودکننده هنگام ثبت جدید**: پس از موفقیت `POST /stakeholders/`، تنها اگر کاربر دارای `view_deleted_stakeholders` باشد و رکورد حذف نرم‌شده‌ای (`is_deleted=True`) در همان پروژه و نقش با شناسهٔ رسمی یکسان (یا تطابق نام + تماس) وجود داشته باشد، فیلد اختیاری `deleted_history_notice` در پاسخ `201` برگردانده می‌شود (شامل `count` و فهرست `records` با `id`، `name`، `role`، `deleted_at` — بدون `phone`/`email`/`identity_number` در صورت نبود `view_sensitive_contacts`). برای کاربر فاقد مجوز، این فیلد `null` یا حذف‌شده است.
  - **مسیر بازیابی صریح**: افزودن `POST /api/v1/projects/<project_pk>/stakeholders/<uuid:pk>/restore/` با پیش‌نیاز هم‌زمان `edit_project` و `view_deleted_stakeholders` که تنها روی رکورد `is_deleted=True` همان پروژه عمل می‌کند، پیش از بازیابی قید تعارض شناسهٔ فعال را می‌سنجد (در صورت تعارض `409 stakeholder_duplicate_identity`) و در صورت نبود تعارض، `is_deleted=False` و `deleted_at=None` را ثبت می‌کند.
- **Rationale**:
  - اجرای کامل و ایمن (fail-closed) بند ۴ مصوب `D06` و اصل I و IV قانون اساسی (تفکیک صریح دسترسی سابقهٔ حذف‌شده و جلوگیری از بازیابی/ادغام خودکار).
- **Alternatives considered**:
  - *استفاده از `edit_project` برای نمایش سابقهٔ حذف‌شده*: رد شد؛ بند ۴ مصوب صریحاً شرط کرده است «فقط به کاربری که مجوز دیدن رکورد حذف‌شده را دارد اطلاع بده»، پس نمی‌توان هر ویرایشگری را مجاز به دیدن سوابق حذف‌شده فرض کرد.
  - *بازیابی خودکار هنگام ثبت مجدد*: رد شد؛ خلاف صریح بند ۴ مصوب است.

---

## R7. تغییرات رابط کاربری (`project-stakeholders.tsx`)

- **Decision**:
  - توسعهٔ حداقلی و منسجم [`apps/web/src/app/routes/project-stakeholders.tsx`](../../apps/web/src/app/routes/project-stakeholders.tsx) و [`apps/web/src/app/lib/api/central-data.ts`](../../apps/web/src/app/lib/api/central-data.ts):
    - افزودن کنترل‌های `entity_type` (شخص حقیقی / شخص حقوقی) و `identity_number` (با برچسب پویا: «کد ملی (اختیاری)» / «شناسه ملی سازمان (اختیاری)») در فرم ایجاد و فرم ویرایش.
    - افزودن قابلیت ویرایش کامل یک ردیف ذی‌نفع (نام، سازمان، نقش، وضعیت، نوع هویت، شناسهٔ رسمی، نفوذ، علاقه، تماس) و دکمهٔ حذف نرم با تأیید، تا تمام سناریوهای ویرایش و حذف نرم `D06` در UI قابل انجام و آزمون باشند.
    - مدیریت ساختاریافتهٔ خطای `409`:
      - `stakeholder_duplicate_identity` → پیام خطای مسدودکننده و شفاف (بدون دکمهٔ ادامه).
      - `stakeholder_possible_duplicate` → پنل/دیالوگ تأیید قابل دسترس با صفحه‌کلید و دو دکمهٔ «انصراف» و «ادامه و ثبت» (ارسال مجدد با `confirm_duplicate: true`).
    - نمایش بنر غیرمسدودکنندهٔ سابقهٔ حذف‌شده فقط وقتی پاسخ سرور `deleted_history_notice` غیرخالی برگرداند، همراه با امکان اقدام صریح (بدون هیچ بازیابی خودکار).
    - افزودن تمام کلیدهای ترجمه به [`fa.json`](../../apps/web/src/app/locales/fa.json) و [`en.json`](../../apps/web/src/app/locales/en.json).
- **Rationale**:
  - مطابق اصول III، V و VII قانون اساسی؛ بدون ایجاد صفحهٔ موازی و با حفظ تمام جریان‌های موجود ماتریس نفوذ/علاقه و برنامهٔ ارتباطات.
