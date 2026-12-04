# تطبیق سناریوهای A.2

پایگاه مرورگر `velora_a2_e2e_1796366737_376371` از دادهٔ مصنوعی استفاده کرد. نامزد و فرمان‌ها در [تأیید A.2](verification.md) ثبت شده‌اند.

## A.2.01 — FR-001–002، SC-001

در هر دو پروژه، مرورگر «سازه شرق» را در ذی‌نفعان و فهرست پرونده‌ها پیدا کرد. ثبت پروندهٔ مستقل بدون انتخاب ذی‌نفع انجام شد و بازخوانی، «بدون قرارداد» را نشان داد. پاسخ ذی‌نفع قبل و بعد از ثبت برابر بود. آزمون API حفظ شناسهٔ پرونده، ارزیابی، هشدار و ریسک را بررسی کرد. [آزمون هویت API](../../../apps/api/core/subcontractors/tests/test_a2_identity_history.py)، [سناریوی مرورگر](../../../e2e/tests/a2-contractor-management.spec.ts).

- الف — ذی‌نفع `0d6b0f05-84ef-4d6e-bf87-9885cd9a3ad5` و پروندهٔ `S-A1` با شناسهٔ `9bbe02cb-39be-42bc-8c96-02913fa17a5a`.
- ب — ذی‌نفع `20c444c9-5d22-4d47-a254-3ad8ee4b8411` و پروندهٔ `S-B1` با شناسهٔ `4af98bda-d80d-4309-aa05-7372fbd856dc`.

## A.2.02 — FR-003–004 و FR-007، SC-002

- مسئول الف برای «شرق» `S-A1..S-A4`، برای «ندا» فقط `S-A1` و برای تلفن یکتا صفر گرفت. «شرق + فعال + فقط در خطر» دقیقاً `S-A1/S-A2` را نشان داد. حذف متن شمار را به سه و پاک‌کردن همهٔ فیلترها به پنج برگرداند.
- مشاهده‌گر پایه در ترکیب اصلی فقط `S-A1` را گرفت و «ندا» صفر بود. عضو ب در ترکیب اصلی فقط `S-B1` را دید. درخواست پروژهٔ الف با حساب ب `403` و درخواست شناسهٔ پروندهٔ ب از مسیر الف با حساب الف `404` شد.
- صفحهٔ فهرست در فارسی و انگلیسی، کار با صفحه‌کلید، نتیجهٔ خالی و بازخوانی آزمایش شد. [آزمون جست‌وجوی API](../../../apps/api/core/subcontractors/tests/test_a2_search.py)، [آزمون دسترسی API](../../../apps/api/core/subcontractors/tests/test_a2_permissions.py)، [سناریوهای مرورگر](../../../e2e/tests/a2-contractor-management.spec.ts).

## A.2.03 — FR-004–007، SC-003

با فیلتر ترکیبی، فهرست مسئول دو ردیف و هفت ستون و پروندهٔ او یک ردیف و دوازده ستون داشت. فهرست و پروندهٔ مشاهده‌گر هر کدام یک ردیف و پنج ستون داشتند. فایل خالی فقط هفت سرستون مجاز مسئول را داشت. اختلاف شمار و شناسه، شناسهٔ تکراری و ستون غیرمجاز صفر بود. شمارهٔ تلفن سلول متنی ماند. مبلغ مؤثر `1000` ریال، طلب و سپرده `0`، نمره `8` و تاریخ `1402/10/11` یا `2024-01-01` در پروندهٔ مسئول ثبت شدند. آزمون API مبلغ بزرگ را با مقدار مرجع Decimal در DB تطبیق داد. [آزمون باینری](../../../apps/api/core/subcontractors/tests/test_a2_xlsx.py)، [آزمون مبلغ و دسترسی](../../../apps/api/core/subcontractors/tests/test_a2_sensitive_responses.py).

- فارسی — [فهرست مسئول](../../../test-results/a2/velora_a2_e2e_1796366737_376371/a2-contractor-management-A-43f1d-nd-base-export-observer-fa-/manager-list.xlsx)، [پروندهٔ مسئول](../../../test-results/a2/velora_a2_e2e_1796366737_376371/a2-contractor-management-A-43f1d-nd-base-export-observer-fa-/manager-record.xlsx)، [فهرست پایه](../../../test-results/a2/velora_a2_e2e_1796366737_376371/a2-contractor-management-A-43f1d-nd-base-export-observer-fa-/observer-list.xlsx)، [پروندهٔ پایه](../../../test-results/a2/velora_a2_e2e_1796366737_376371/a2-contractor-management-A-43f1d-nd-base-export-observer-fa-/observer-record.xlsx)، [فهرست خالی](../../../test-results/a2/velora_a2_e2e_1796366737_376371/a2-contractor-management-A-43f1d-nd-base-export-observer-fa-/empty-list.xlsx).
- انگلیسی — [فهرست مسئول](../../../test-results/a2/velora_a2_e2e_1796366737_376371/a2-contractor-management-A-80c8c-nd-base-export-observer-en-/manager-list.xlsx)، [پروندهٔ مسئول](../../../test-results/a2/velora_a2_e2e_1796366737_376371/a2-contractor-management-A-80c8c-nd-base-export-observer-en-/manager-record.xlsx)، [فهرست پایه](../../../test-results/a2/velora_a2_e2e_1796366737_376371/a2-contractor-management-A-80c8c-nd-base-export-observer-en-/observer-list.xlsx)، [پروندهٔ پایه](../../../test-results/a2/velora_a2_e2e_1796366737_376371/a2-contractor-management-A-80c8c-nd-base-export-observer-en-/observer-record.xlsx)، [فهرست خالی](../../../test-results/a2/velora_a2_e2e_1796366737_376371/a2-contractor-management-A-80c8c-nd-base-export-observer-en-/empty-list.xlsx).
- در پاسخ‌های خارج از ترتیب، درخواست قبلی «شرق» دیرتر آزاد شد. در زمان انتظار دانلود غیرفعال بود و نتیجهٔ «ندا» و فایل نهایی هر دو فقط `S-A1` را داشتند. حساب فاقد خروجی، دکمه‌ای ندید و هر دو درخواست مستقیم فایل با `403` رد شدند. [فایل فیلتر نهایی](../../../test-results/a2/velora_a2_e2e_1796366737_376371/a2-contractor-management-A-0e716-ses-finish-in-reverse-order/latest-filter.xlsx).

## A.2.04 — FR-007–009، SC-004

در هر دو زبان، ثبت با `C-A1` و تغییر به `C-A2` پس از بازخوانی همان پرونده تأیید شد. حذف قرارداد پس از انتخاب، خطای محلی ایجاد کرد، نام واردشده حفظ شد و گزینهٔ حذف‌شده از فهرست کنار رفت. پاک‌کردن صریح با بازخوانی «بدون قرارداد» تأیید شد. پیوندی که پس از ثبت معتبر حذف شد، «پیوند قرارداد در دسترس نیست» را نشان داد و فرم گزینهٔ حفظ پیوند را ارائه کرد. آزمون‌های PostgreSQL، هر پنج وضعیت مجاز در POST و PATCH، رد اتمی نمونه‌های نامعتبر، حفظ FK قدیمی و رقابت حذف یا تغییر نوع با PATCH را سنجیدند. [آزمون پیوند API](../../../apps/api/core/subcontractors/tests/test_a2_contract_links.py)، [آزمون گردش دو پروژه](../../../apps/api/core/subcontractors/tests/test_a2_acceptance.py)، [سناریوی مرورگر](../../../e2e/tests/a2-contractor-management.spec.ts).

## A.2.05 — FR-010، SC-005

گردش مرورگر هر چهار وضعیت دسترسی (مسئول الف، مشاهده‌گر پایه با فایل، مشاهده‌گر بدون فایل و عضو ب) را پوشش داد. آزمون‌های جداگانهٔ API مسیرهای مالی، مشاهدهٔ هشدار مدیر هم‌واحد و واحد دیگر یا نامشخص، و فهرست و شمار اعلان پیش و پس از لغو دسترسی همان حساب را کنترل کردند. [ماتریس API](../../../apps/api/core/subcontractors/tests/test_a2_acceptance.py)، [آزمون هشدار](../../../apps/api/core/alerts/tests/test_a2_subcontractor_alerts.py)، [آزمون اعلان](../../../apps/api/core/notifications/tests/test_a2_subcontractor_notifications.py)، [ثبت نتیجه و تصمیم رسمی](acceptance.md).

## Phase 9
- Convergence T038–T044 green on local tree; formal acceptance still pending per acceptance.md.

## Phase 10 — post-change E2E DB and XLSX

پایگاه مرورگر: `velora_a2_e2e_1796380452_68064`. فرمان‌ها و اثرانگشت در [تأیید A.2](verification.md).

- فارسی — [فهرست مسئول](../../../test-results/a2/velora_a2_e2e_1796380452_68064/a2-contractor-management-A-43f1d-nd-base-export-observer-fa-/manager-list.xlsx)، [پروندهٔ مسئول](../../../test-results/a2/velora_a2_e2e_1796380452_68064/a2-contractor-management-A-43f1d-nd-base-export-observer-fa-/manager-record.xlsx)، [فهرست پایه](../../../test-results/a2/velora_a2_e2e_1796380452_68064/a2-contractor-management-A-43f1d-nd-base-export-observer-fa-/observer-list.xlsx)، [پروندهٔ پایه](../../../test-results/a2/velora_a2_e2e_1796380452_68064/a2-contractor-management-A-43f1d-nd-base-export-observer-fa-/observer-record.xlsx)، [فهرست خالی](../../../test-results/a2/velora_a2_e2e_1796380452_68064/a2-contractor-management-A-43f1d-nd-base-export-observer-fa-/empty-list.xlsx).
- انگلیسی — [فهرست مسئول](../../../test-results/a2/velora_a2_e2e_1796380452_68064/a2-contractor-management-A-80c8c-nd-base-export-observer-en-/manager-list.xlsx)، [پروندهٔ مسئول](../../../test-results/a2/velora_a2_e2e_1796380452_68064/a2-contractor-management-A-80c8c-nd-base-export-observer-en-/manager-record.xlsx)، [فهرست پایه](../../../test-results/a2/velora_a2_e2e_1796380452_68064/a2-contractor-management-A-80c8c-nd-base-export-observer-en-/observer-list.xlsx)، [پروندهٔ پایه](../../../test-results/a2/velora_a2_e2e_1796380452_68064/a2-contractor-management-A-80c8c-nd-base-export-observer-en-/observer-record.xlsx)، [فهرست خالی](../../../test-results/a2/velora_a2_e2e_1796380452_68064/a2-contractor-management-A-80c8c-nd-base-export-observer-en-/empty-list.xlsx).
- ترتیب معکوس — [فایل فیلتر نهایی](../../../test-results/a2/velora_a2_e2e_1796380452_68064/a2-contractor-management-A-0e716-ses-finish-in-reverse-order/latest-filter.xlsx).
- Convergence T045–T048 green on local tree; formal acceptance still pending per acceptance.md.

## Phase 11 — post-change E2E DB and XLSX

پایگاه مرورگر نهایی: `velora_a2_e2e_1796383790_85797`. تاریخ هشدار در UI برای FA=`1402/10/11` و EN=`2024-01-01` تأیید شد.

- فارسی — [فهرست مسئول](../../../test-results/a2/velora_a2_e2e_1796383790_85797/a2-contractor-management-A-43f1d-nd-base-export-observer-fa-/manager-list.xlsx)، [پروندهٔ مسئول](../../../test-results/a2/velora_a2_e2e_1796383790_85797/a2-contractor-management-A-43f1d-nd-base-export-observer-fa-/manager-record.xlsx)، [فهرست پایه](../../../test-results/a2/velora_a2_e2e_1796383790_85797/a2-contractor-management-A-43f1d-nd-base-export-observer-fa-/observer-list.xlsx)، [پروندهٔ پایه](../../../test-results/a2/velora_a2_e2e_1796383790_85797/a2-contractor-management-A-43f1d-nd-base-export-observer-fa-/observer-record.xlsx)، [فهرست خالی](../../../test-results/a2/velora_a2_e2e_1796383790_85797/a2-contractor-management-A-43f1d-nd-base-export-observer-fa-/empty-list.xlsx).
- انگلیسی — [فهرست مسئول](../../../test-results/a2/velora_a2_e2e_1796383790_85797/a2-contractor-management-A-80c8c-nd-base-export-observer-en-/manager-list.xlsx)، [پروندهٔ مسئول](../../../test-results/a2/velora_a2_e2e_1796383790_85797/a2-contractor-management-A-80c8c-nd-base-export-observer-en-/manager-record.xlsx)، [فهرست پایه](../../../test-results/a2/velora_a2_e2e_1796383790_85797/a2-contractor-management-A-80c8c-nd-base-export-observer-en-/observer-list.xlsx)، [پروندهٔ پایه](../../../test-results/a2/velora_a2_e2e_1796383790_85797/a2-contractor-management-A-80c8c-nd-base-export-observer-en-/observer-record.xlsx)، [فهرست خالی](../../../test-results/a2/velora_a2_e2e_1796383790_85797/a2-contractor-management-A-80c8c-nd-base-export-observer-en-/empty-list.xlsx).
- ترتیب معکوس — [فایل فیلتر نهایی](../../../test-results/a2/velora_a2_e2e_1796383790_85797/a2-contractor-management-A-0e716-ses-finish-in-reverse-order/latest-filter.xlsx).
- Convergence T049–T050 green on local tree; formal acceptance still pending per acceptance.md.
