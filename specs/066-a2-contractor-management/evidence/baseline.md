# خط مبنای A.2 — T001

ثبت‌شده پیش از تغییر سیاست و کد دامنه.

| مورد | مشاهده |
| --- | --- |
| شاخه | `develop` |
| HEAD | `ed8c3df93371ef76f8d72d0dcc4971ebaded8fc9` |
| تغییرات از قبل | فقط مسیرهای ردگیری‌نشدهٔ `output/phase-a2/` و `specs/066-a2-contractor-management/` |
| قابلیت فعال | مشخصات `066-a2-contractor-management` روی همین HEAD |
| Python | 3.12.3 |
| Django | 4.2.11 |
| DRF | 3.17.1 |
| OpenPyXL | 3.1.5 |
| PostgreSQL | `pg_isready -p 5433` پذیرای اتصال |
| Cache | `redis-cli ping` → `PONG`. آزمون pytest از LocMem استفاده می‌کند. |

## آزمون موجود

فرمان:

```bash
cd apps/api/core && ../.venv/bin/python -m pytest subcontractors/tests/test_subcontractors.py -q --tb=line
```

نتیجه: **13 passed**، exit 0، حدود ۸۶ ثانیه. دو هشدار محیطی (reportlab و pandas/pyarrow) و هیچ شکست.

محدودیت: خروجی اکسل A.2، انتخاب‌گر قرارداد و مجوزهای `view_subcontractor_evaluations` / `export_subcontractors` در این خط مبنا وجود ندارند. جست‌وجوی `q` روی فهرست اعمال نمی‌شود.
