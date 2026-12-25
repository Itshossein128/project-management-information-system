# API Contract: A.3.02 — کنترل ثبت و ویرایش اطلاعات تکراری ذی‌نفعان

**Feature**: `069-a3-02-stakeholder-dedup`  
**Base Path**: `/api/v1/projects/<uuid:project_pk>/stakeholders/`  
**Exception Envelope**: [`apps/api/core/config/exceptions.py:144-150`](../../../apps/api/core/config/exceptions.py#L144-L150) (`{"error": {"code", "message", "details"}}`)

---

## ۱. مجوزها و مرز پروژه

| عملیات | مسیر | مجوز الزامی | نکتهٔ امنیتی |
| --- | --- | --- | --- |
| فهرست / جزئیات | `GET /stakeholders/`, `GET /stakeholders/<pk>/` | عضو فعال پروژه + `view_project` *(یا مشاهدهٔ سازمانی فقط‌خواندنی بدون فیلدهای حساس)* | `email`، `phone` و `identity_number` بدون `view_sensitive_contacts` مقدار `null` و `contacts_redacted: true` دارند. |
| ایجاد | `POST /stakeholders/` | عضو فعال پروژه + `edit_project` | بررسی تکرار فقط در `project_pk` انجام می‌شود. |
| ویرایش | `PATCH /stakeholders/<pk>/` | عضو فعال پروژه + `edit_project` | خودِ رکورد (`pk`) از مقایسه کنار گذاشته می‌شود. |
| حذف نرم | `DELETE /stakeholders/<pk>/` | عضو فعال پروژه + `edit_project` | رکورد حذف نرم (`is_deleted=True`) می‌شود؛ بازیابی خودکار ندارد. |
| بازیابی صریح | `POST /stakeholders/<pk>/restore/` | عضو فعال پروژه + `edit_project` **و** `view_deleted_stakeholders` | مشاهدهٔ سازمانی هرگز این مجوز را نمی‌دهد؛ تعارض با رکورد فعال پیش از بازیابی کنترل می‌شود. |

---

## ۲. نمایش رکورد (`StakeholderSerializer` — خروجی `200` / `201`)

```json
{
  "id": "uuid",
  "name": "شرکت سازه شرق",
  "organization_name": "سازه شرق",
  "entity_type": "organization",
  "identity_number": "10101234567",
  "role": "contractor",
  "email": "info@sazeh.ir",
  "phone": "+982188776655",
  "influence": 4,
  "interest": 5,
  "communication_need": "",
  "relationship_owner": "uuid-or-null",
  "status": "active",
  "contacts_redacted": false,
  "created_at": "2026-12-23T10:00:00Z",
  "deleted_history_notice": null
}
```

### قواعد محرمانگی پاسخ
1. اگر کاربر فاقد `view_sensitive_contacts` باشد:
   - `email: null`، `phone: null`، `identity_number: null`، `contacts_redacted: true`.
2. فیلد `deleted_history_notice`:
   - در پاسخ `GET` همیشه حذف یا `null` است.
   - در پاسخ `POST` (`201 Created`):
     - اگر کاربر **فاقد** `view_deleted_stakeholders` باشد → همیشه `null` (هیچ نشانه‌ای از وجود رکورد حذف‌شده برگردانده نمی‌شود).
     - اگر کاربر **دارای** `view_deleted_stakeholders` باشد و رکورد حذف نرم‌شدهٔ مرتبطی در همان پروژه و نقش موجود باشد:
       ```json
       {
         "has_deleted_history": true,
         "count": 1,
         "records": [
           {
             "id": "deleted-stakeholder-uuid",
             "name": "شرکت سازه شرق",
             "role": "contractor",
             "deleted_at": "2026-12-20T08:30:00Z"
           }
         ]
       }
       ```
       *(در `records` هرگز `phone`، `email` یا `identity_number` قرار نمی‌گیرد.)*

---

## ۳. ورودی ایجاد و ویرایش (`POST` و `PATCH`)

فیلدهای جدید ورودی (علاوه بر فیلدهای موجود [`StakeholderSerializer`](../../../apps/api/core/projects/stakeholder_views.py#L23-L37)):

| فیلد | نوع | اجباری؟ | توضیح |
| --- | --- | --- | --- |
| `entity_type` | `"person" \| "organization" \| ""` | خیر *(اگر `identity_number` غیرخالی باشد، الزامی است)* | نوع هویت ذی‌نفع |
| `identity_number` | `string` | خیر | کد ملی ۱۰ رقمی (`person`) یا شناسهٔ ملی ۱۱ رقمی (`organization`)؛ ارقام فارسی/عربی و خط تیره نرمال می‌شوند |
| `confirm_duplicate` | `boolean` (`write_only`) | خیر (پیش‌فرض `false`) | تأیید صریح کاربر برای عبور از هشدار `stakeholder_possible_duplicate`؛ هرگز مانع `stakeholder_duplicate_identity` نمی‌شود |

---

## ۴. کدهای خطا و هشدار ساختاریافته

### ۴.۱ خطاهای اعتبارسنجی ورودی (`400 Bad Request`)
- `entity_type_required_for_identity`: ارسال `identity_number` غیرخالی بدون انتخاب `entity_type` (`person` یا `organization`).
- `invalid_national_id`: کد ملی شخص حقیقی ۱۰ رقم معتبر با رقم کنترلی استاندارد نیست.
- `invalid_organization_national_id`: شناسهٔ ملی شخص حقوقی ۱۱ رقم معتبر با رقم کنترلی استاندارد نیست.

### ۴.۲ جلوگیری قطعی از ثبت/ویرایش (`409 Conflict` — غیرقابل عبور)
وقتی رکورد فعال دیگری (`is_deleted=False`, `status='active'`) در همان `(project, entity_type, normalized_identity_number, normalized_role)` وجود دارد (در `POST`، `PATCH`، `POST .../restore/` یا رقابت هم‌زمان):

- **برای کاربر دارای `view_sensitive_contacts`**:
```json
{
  "error": {
    "code": "stakeholder_duplicate_identity",
    "message": "ذی‌نفع فعالی با این شناسهٔ هویت در همین پروژه و نقش قبلاً ثبت شده است.",
    "details": {
      "can_continue": false,
      "requires_confirmation": false,
      "conflict_scope": "project_role_active"
    }
  }
}
```
- **برای کاربر فاقد `view_sensitive_contacts`**:
  - همان کد `stakeholder_duplicate_identity` و `can_continue: false` با پیام خنثی و **بدون** هرگونه اطلاعات تماس، شناسه یا جزئیات رکورد دیگر.

### ۴.۳ هشدار تکرار احتمالی (`409 Conflict` — قابل ادامه با `confirm_duplicate: true`)
وقتی تعارض قطعی شناسه وجود ندارد، `confirm_duplicate` مقدار `false` است، و رکورد حذف‌نشدهٔ دیگری در همان پروژه و همان نقش با **نام نرمال‌شدهٔ یکسان** و **دست‌کم یکی از راه‌های تماس نرمال‌شده (`phone` یا `email`)** مطابقت دارد (و دو رکورد شناسه‌های رسمی معتبر متفاوت ندارند):

- **برای کاربر دارای `view_sensitive_contacts`**:
```json
{
  "error": {
    "code": "stakeholder_possible_duplicate",
    "message": "ذی‌نفع مشابهی با همین نام و اطلاعات تماس در این پروژه و نقش وجود دارد. آیا مایل به ادامه و ثبت هستید؟",
    "details": {
      "can_continue": true,
      "requires_confirmation": true,
      "candidate_count": 1,
      "matched_channels": ["phone"]
    }
  }
}
```
- **برای کاربر فاقد `view_sensitive_contacts`**:
```json
{
  "error": {
    "code": "stakeholder_possible_duplicate",
    "message": "ذی‌نفع مشابهی در این پروژه و نقش وجود دارد. به‌دلیل محدودیت دسترسی، جزئیات رکورد دیگر نمایش داده نمی‌شود. آیا مایل به ادامه و ثبت هستید؟",
    "details": {
      "can_continue": true,
      "requires_confirmation": true
    }
  }
}
```
*(توجه: برای کاربر فاقد `view_sensitive_contacts` هیچ‌یک از کلیدهای `phone`، `email`، `identity_number`، `matched_channels`، `candidate_id`، `name` یا `organization_name` رکورد دیگر در پاسخ قرار نمی‌گیرند.)*

### ۴.۴ بازیابی صریح رکورد حذف نرم‌شده
- **مسیر**: `POST /api/v1/projects/<uuid:project_pk>/stakeholders/<uuid:pk>/restore/`
- **مجوز**: `edit_project` و `view_deleted_stakeholders` (در غیر این صورت `403 permission_denied`).
- **پاسخ موفق (`200 OK`)**: رکورد بازیابی‌شده با همان قالب بخش ۲ (شامل اعمال redaction `view_sensitive_contacts`).
- **خطاها**:
  - `404 not_found`: رکورد در این پروژه وجود ندارد یا حذف‌شده نیست (`is_deleted=False`).
  - `409 stakeholder_duplicate_identity`: رکورد فعال دیگری با همان `(entity_type, normalized_identity_number, normalized_role)` در پروژه موجود است.

---

## ۵. نگاشت مستقیم به ۲۱ سناریوی مصوب `D06`

| سناریو در [`A3-01`](../../../docs/delivery/A3-01-stakeholder-identity-policy.md#۴-سناریوهای-آزمودنی-بر-پایهٔ-چهار-تصمیم-مصوب-مبنای-تستهای-a302) | پاسخ HTTP و کد مورد انتظار |
| --- | --- |
| `SC-01`, `SC-02`, `SC-05`, `SC-06`, `SC-07`, `SC-08`, `SC-09`, `SC-10`, `SC-11`, `SC-12`, `SC-14` | `201 Created` بدون هشدار |
| `SC-03` | `400 Bad Request` (`invalid_national_id` / `invalid_organization_national_id` / `entity_type_required_for_identity`) |
| `SC-04`, `SC-16` (در همان پروژه) | `409 Conflict` (`stakeholder_duplicate_identity`, `can_continue: false`) |
| `SC-13`, `SC-15`, `SC-19` | تلاش اول: `409 Conflict` (`stakeholder_possible_duplicate`, `can_continue: true`)؛ تلاش دوم با `confirm_duplicate: true`: `201`/`200` |
| `SC-17` | `200 OK` بدون خطا و بدون هشدار |
| `SC-18` | `409 Conflict` (`stakeholder_duplicate_identity`) |
| `SC-20` | `201 Created` با `deleted_history_notice: null` |
| `SC-21` | `201 Created` با `deleted_history_notice.has_deleted_history: true` |
