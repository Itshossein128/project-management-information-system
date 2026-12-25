# UI Interaction Contract: A.3.02 — صفحهٔ ذی‌نفعان پروژه

**Feature**: `069-a3-02-stakeholder-dedup`  
**Route**: `/projects/:projectId/stakeholders` ([`apps/web/src/app/routes/project-stakeholders.tsx`](../../../apps/web/src/app/routes/project-stakeholders.tsx))  
**API Client**: [`apps/web/src/app/lib/api/central-data.ts`](../../../apps/web/src/app/lib/api/central-data.ts)  
**Locales**: [`fa.json`](../../../apps/web/src/app/locales/fa.json) و [`en.json`](../../../apps/web/src/app/locales/en.json)

---

## ۱. فیلدهای فرم ایجاد و ویرایش

1. **نوع هویت (`entity_type`)**:
   - کنترل `Select` با گزینه‌های:
     - مقدار خالی: «انتخاب نوع هویت (اختیاری)» / `Select entity type (optional)`
     - `person`: «شخص حقیقی» / `Natural person`
     - `organization`: «شخص حقوقی / سازمان» / `Legal entity / organization`
2. **شناسهٔ رسمی (`identity_number`)**:
   - ورودی اختیاری با برچسب متناسب با نوع هویت:
     - اگر `entity_type === "person"`: «کد ملی (اختیاری)» / `National ID (optional)`
     - اگر `entity_type === "organization"`: «شناسه ملی سازمان (اختیاری)» / `Organization national ID (optional)`
     - در غیر این صورت: «کد ملی / شناسه ملی (اختیاری)» / `National / Legal ID (optional)`
   - در نمایش فهرست، اگر `s.contacts_redacted === true` باشد، `identity_number` نیز مانند `email` و `phone` نمایش داده نمی‌شود (پیام موجود «اطلاعات تماس پنهان است» حفظ می‌شود).
3. **ویرایش کامل و حذف نرم ردیف (`canEdit === true`)**:
   - علاوه بر تغییر سریع `role` و `status`، هر ردیف دکمهٔ «ویرایش» (`Edit`) دارد که فرم/پنل ویرایش فیلدهای `name`، `organization_name`، `entity_type`، `identity_number`، `role`، `status`، `influence`، `interest`، `email` و `phone` را باز می‌کند.
   - اگر `s.contacts_redacted === true` باشد، فیلدهای `email`، `phone` و `identity_number` در فرم ویرایش خالی (بدون نمایش دادهٔ پنهان) باز می‌شوند و تنها در صورت وارد کردن مقدار جدید توسط کاربر در بدنهٔ `PATCH` ارسال می‌شوند تا مقادیر محرمانهٔ موجود ناخواسته پاک نشوند!
   - دکمهٔ «حذف» (`Delete`) با تأیید صریح کاربر، `DELETE /stakeholders/{id}/` را فراخوانی می‌کند و فهرست و ماتریس را بازخوانی (`invalidate`) می‌کند.

---

## ۲. جریان‌های خطا، هشدار و اطلاع سابقهٔ حذف‌شده

| کد / وضعیت پاسخ API | رفتار UI | کنترل‌های قابل دسترس (Keyboard & A11y) |
| --- | --- | --- |
| `400` (`invalid_national_id`، `invalid_organization_national_id`، `entity_type_required_for_identity`) | نمایش پیام خطای بومی‌سازی‌شده کنار فرم (`role="alert"`) بدون پاک کردن مقادیر ورودی کاربر. | فوکوس و حفظ ورودی‌های فرم برای اصلاح فوری. |
| `409` (`stakeholder_duplicate_identity`) | نمایش بنر خطای مسدودکننده (`role="alert"`) با پیام سرور؛ **دکمهٔ ادامه وجود ندارد**؛ داده‌های فرم برای اصلاح حفظ می‌شوند. | اعلان صریح خطا بدون از دست رفتن ورودی‌ها. |
| `409` (`stakeholder_possible_duplicate`) | نمایش پنل/دیالوگ تأیید هشدار (`role="alertdialog"`) با پیام دریافتی از سرور (بدون افشای هیچ دادهٔ اضافی خارج از پاسخ سرور) و دو دکمه:<br>۱) **«ادامه و ثبت» / `Continue and save`**: ارسال مجدد همان payload با `confirm_duplicate: true`.<br>۲) **«انصراف» / `Cancel`**: بستن هشدار و بازگشت به فرم برای بازبینی. | قابل پیمایش با `Tab`/`Enter`/`Escape`؛ در حین ارسال مجدد دکمه در حالت `loading` و غیرفعال برای جلوگیری از دوباره‌کلیک. |
| `201` همراه با `deleted_history_notice.has_deleted_history === true` | نمایش بنر اطلاع‌رسانی غیرمسدودکننده (`role="status"`) مبنی بر ثبت موفق ذی‌نفع جدید و وجود سابقهٔ حذف‌شده در این پروژه و نقش، بدون انجام هیچ بازیابی یا ادغام خودکار. در صورت نمایش دکمهٔ «بازیابی سابقه» برای رکورد حذف‌شده، فقط با کلیک و تأیید صریح کاربر مسیر `POST .../restore/` صدا زده می‌شود. | قابل بستن با صفحه‌کلید؛ برای کاربر فاقد مجوز این بنر هرگز رندر نمی‌شود. |

---

## ۳. شناسهٔ آزمون‌ها (`data-testid`) برای Playwright

- `stakeholder-entity-type` (انتخاب نوع هویت در فرم ایجاد)
- `stakeholder-identity-number` (ورودی شناسهٔ رسمی در فرم ایجاد)
- `stakeholder-duplicate-error` (بنر خطای مسدودکننده `stakeholder_duplicate_identity`)
- `stakeholder-duplicate-warning` (پنل هشدار `stakeholder_possible_duplicate`)
- `stakeholder-duplicate-confirm` (دکمهٔ «ادامه و ثبت»)
- `stakeholder-duplicate-cancel` (دکمهٔ «انصراف»)
- `stakeholder-deleted-history-notice` (بنر اطلاع وجود سابقهٔ حذف‌شده برای کاربر مجاز)
- `stakeholder-edit-<id>` (دکمهٔ باز کردن ویرایش ردیف) و `stakeholder-delete-<id>` (دکمهٔ حذف نرم ردیف)
