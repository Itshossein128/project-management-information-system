# کشف شکاف فاز A.8 — تسک A.8.02

## انتخاب
- فاز فعال: A.8 — عملیات، پیشرفت و منابع
- تسک دقیق: A.8.02 — بررسی ذخیره و ارسال اطلاعات پس از قطع اینترنت
- وضعیت: remaining در delivery-plan.ts:L238-L242؛ delivery reader نیز A.8 را اولین فاز باقی‌مانده گزارش کرد.
- وابستگی: A.1 به‌عنوان fixture/قرارداد داده؛ extractor تصریح می‌کند مانع کار فنی نیست، اما fixture مرجع باید آماده باشد.

## نیازمندی و معیار پذیرش
یک تست End-User واقعی باید reconnect/retry و تعارض را در مسیر فعلی گزارش واحد اثبات کند:
1. پیش از قطع، کاربر احراز‌شده و پروژه/مجوز/مراجع محلی cache شده باشند.
2. در حالت offline، ایجاد/ویرایش/حذف مجاز در فعالیت، نفرات و مصالح در IndexedDB به‌صورت پایدار ذخیره شود؛ client_id پایدار UUIDv4 و هر تغییر operation_id مستقل داشته باشد.
3. pending با ابر زرد و متن قابل دسترس فارسی/انگلیسی نمایش داده شود؛ refresh و بستن/بازکردن همان پروفایل صف، داده، خطا و وضعیت‌ها را حفظ کند.
4. با reconnect و نشست معتبر، حداقل ۱۰ عملیات به sync-batch ارسال و هر نتیجه با operation_id/target تطبیق داده شود؛ پاسخ ناقص/نامرتبط/خارج از ترتیب نباید عملیات تأییدنشده را حذف کند.
5. retry فقط ردیف ناموفق را ارسال کند؛ اصلاح payload operation_id جدید و lineage به قبلی داشته باشد و موفقیت فقط پس از ack واقعی اعلام شود.
6. lost-response، crash پیش/پس از commit، دو تب/همپوشانی و retry تکراری نباید ردیف، نسخه، contribution یا receipt تکراری بسازد.
7. اگر گزارش در زمان آفلاین approved/قفل شده، conflict_report_approved و sync_conflict صریح نمایش داده شود؛ داده محلی حفظ شود و انتقال به اصلاحیه فقط با انتخاب آگاهانه و مجوز/اعتبارسنجی سرور انجام شود.
8. عملیات derived/summary خام یا shell گزارش پروژه نسازد؛ منبع معتبر گزارش واحد و aggregation/provenance موجود حفظ شود.
9. شواهد browser، backend، migration، typecheck و محیط زنده جدا ثبت شوند؛ banner یا route بازشده به‌تنهایی اثبات نیست.

## شواهد و شکاف مشاهده‌شده
- SPEC-04 سناریوهای ذخیره محلی، batch ده‌تایی، conflict approved و retry row را تعریف می‌کند: reports_documentation/atomic-specs/SPEC-04-DAILY-OFFLINE-SYNC.md:L22-L61.
- قرارداد و FRهای canonical، پایداری شناسه‌ها، persistence، ack مستقل، conflict/retry و idempotency را الزام می‌کنند: specs/037-daily-offline-sync/spec.md:L102-L115.
- quickstart اجرای تست‌های canonical و browser با کنترل واقعی شبکه، refresh/reopen، ده عملیات، conflict و هر دو زبان را می‌خواهد: specs/037-daily-offline-sync/quickstart.md:L34-L46.
- research کد/نقص‌های شناخته‌شده را گزارش می‌کند: slash پایانی و ack report-level، retry کل صف، recovery ناقص syncing، نبود guard تب‌ها و نبود race دو اتصال مستقل: specs/037-daily-offline-sync/research.md:L7-L16.
- extractor منابع عملیاتی و مالک پذیرش را تعیین می‌کند: سرپرست کارگاه/کنترل پروژه؛ ورودی‌ها fixture A.1، دو کاربر و دو مرورگر، قطع/وصل قابل کنترل.

## blocker / open question
- blocker واقعی گزارش‌شده: نیاز به fixture و قرارداد داده A.1 برای اجرای سناریو؛ طبق extractor مانع کار فنی نیست.
- سؤال باز از بسته دانش: شاخص پیشرفت موردنظر فیزیکی، مالی یا زمان‌بندی و برای چه بازه‌ای است. این سؤال برای دامنه پیشرفت مهم است، اما معیار reconnect/retry این تسک را تغییر نمی‌دهد.
- تست جدید یا runtime QA در این مرحله اجرا نشده؛ منابع طراحی/تحلیل، اثبات رفتار جاری نیستند.
