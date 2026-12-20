#!/usr/bin/env python3
"""Export complete PostgreSQL + Django database schema metadata for Fumadocs.

Reads live PostgreSQL catalogs (tables, columns, PKs, FKs, unique/check
constraints, indexes) and enriches them with Django model metadata (app label,
model name, verbose name, field type, choices, O2O/M2M flags, related_name).

Usage (from repository root):
    set -a && source .env && set +a
    apps/api/.venv/bin/python scripts/docs/export_db_schema.py
"""

from __future__ import annotations

import json
import os
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
API_CORE = REPO_ROOT / "apps" / "api" / "core"
OUTPUT_JSON = REPO_ROOT / "apps" / "docs" / "src" / "data" / "database-schema.json"

SYSTEM_APPS = {
    "admin",
    "auth",
    "contenttypes",
    "django_celery_results",
    "migrations",
    "sessions",
    "token_blacklist",
}

APP_LABELS_FA: dict[str, dict[str, str]] = {
    "alerts": {"title": "هشدارها", "description": "قوانین و تاریخچه هشدارهای عملیاتی و مدیریتی پروژه."},
    "audit": {"title": "حسابرسی (Audit)", "description": "ثبت رخدادها و ردپای تغییرات حساس سیستم."},
    "authentication": {"title": "احراز هویت و کاربران", "description": "حساب کاربری، نقش‌ها، سازمان‌ها و تنظیمات امنیتی ورود."},
    "business_meta": {"title": "متادیتای کسب‌وکار", "description": "ساختارهای پویا، فیلدهای سفارشی و پیکربندی چندکسب‌وکاری."},
    "cash_flow": {"title": "جریان نقدی", "description": "برنامه پرداخت، پیش‌بینی نقدینگی، دریافت/پرداخت و مغایرت‌ها."},
    "concrete_operations": {"title": "عملیات بتن‌ریزی", "description": "ثبت بچینگ، آزمایش‌ها و عملیات بتن در کارگاه."},
    "contracts": {"title": "قراردادها", "description": "قراردادها، صورت‌وضعیت‌ها، الحاقیه‌ها و تعهدات قراردادی."},
    "cost_control": {"title": "کنترل هزینه", "description": "بودجه، تعهدات مالی (Commitment)، هزینه‌های واقعی و انحراف هزینه."},
    "decision_support": {"title": "پشتیبانی تصمیم", "description": "شاخص‌ها، سناریوها و تحلیل‌های کمکی تصمیم‌گیری مدیران."},
    "documents": {"title": "مدیریت اسناد", "description": "اسناد، نسخه‌بندی، پوشه‌بندی و پیوست‌های پروژه."},
    "economic": {"title": "تحلیل اقتصادی", "description": "شاخص‌های اقتصادی، برآوردها و محاسبات مالی کلان."},
    "field_reports": {"title": "گزارش‌های کارگاهی", "description": "گزارش روزانه پروژه، نیرو، ماشین‌آلات، مصالح و پیشرفت میدانی."},
    "hr": {"title": "منابع انسانی", "description": "پرسنل، ساختار سازمانی، حضور و غیاب و تخصیص نیروی انسانی."},
    "inventory": {"title": "انبار و موجودی", "description": "انبارها، گردش کالا، رسید/حواله و مانده موجودی."},
    "master_data": {"title": "داده‌های پایه", "description": "واحدها، دسته‌بندی‌ها، کالاها، تقویم و اطلاعات مرجع سیستم."},
    "notifications": {"title": "اعلان‌ها", "description": "صف و تاریخچه اعلان‌های درون‌برنامه‌ای و بیرونی کاربران."},
    "procurement": {"title": "تأمین و خرید", "description": "درخواست خرید (MR)، بلوک‌ها، استعلام قیمت (RFQ)، پیشنهادها، سفارش خرید (PO) و تخصیص انبار."},
    "project_templates": {"title": "الگوهای پروژه", "description": "قالب‌های آماده ساختار شکست، برنامه و تنظیمات پروژه."},
    "projects": {"title": "پروژه‌ها", "description": "موجودیت اصلی پروژه، اعضا، فازها، بلوک‌ها و تنظیمات پروژه."},
    "resources": {"title": "منابع و نرخ‌ها", "description": "تعریف منابع (نیرو، ماشین‌آلات، مصالح) و نرخ‌های پایه."},
    "risk": {"title": "مدیریت ریسک", "description": "ثبت ریسک‌ها، ارزیابی احتمال/اثر، اقدامات کاهشی و بازبینی‌ها."},
    "schedule": {"title": "زمان‌بندی و WBS", "description": "ساختار شکست کار، فعالیت‌ها، روابط پیش‌نیاز، بیس‌لاین و مسیر بحرانی."},
    "storage": {"title": "ذخیره‌سازی فایل", "description": "متادیتای فایل‌ها و باکت‌های ذخیره‌سازی آبجکت."},
    "sub_reports": {"title": "گزارش‌های واحدها", "description": "گزارش‌های تخصصی زیرواحدها پیش از تجمیع در گزارش روزانه."},
    "subcontractors": {"title": "پیمانکاران جزء", "description": "پروفایل، قراردادها و ارزیابی پیمانکاران فرعی."},
    "workflow": {"title": "گردش کار و تأییدها", "description": "تعریف فرآیندها، مراحل تأیید، ارجاعات و تاریخچه تصمیم‌ها."},
    # Framework / system apps
    "admin": {"title": "پنل مدیریت Django", "description": "لاگ عملیات پنل ادمین داخلی Django."},
    "auth": {"title": "گروه‌ها و مجوزهای Django", "description": "گروه‌ها و سطح دسترسی‌های پایه فریم‌ورک Django."},
    "contenttypes": {"title": "ContentTypes (Django)", "description": "نگاشت داخلی مدل‌های Django برای روابط جنریک."},
    "django_celery_results": {"title": "نتایج Celery", "description": "ذخیره‌سازی وضعیت و خروجی تسک‌های پس‌زمینه Celery."},
    "migrations": {"title": "تاریخچه مهاجرت‌ها", "description": "جدول داخلی Django برای ردیابی migrationهای اعمال‌شده."},
    "sessions": {"title": "نشست‌های Django", "description": "نشست‌های سمت سرور فریم‌ورک Django."},
    "token_blacklist": {"title": "لیست سیاه توکن JWT", "description": "توکن‌های باطل‌شده SimpleJWT برای خروج و امنیت."},
}

ON_DELETE_MAP = {
    "a": "NO ACTION",
    "r": "RESTRICT",
    "c": "CASCADE",
    "n": "SET NULL",
    "d": "SET DEFAULT",
}


def setup_django() -> None:
    sys.path.insert(0, str(API_CORE))
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    import django  # noqa: PLC0415

    django.setup()


def clean_str(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def first_doc_line(obj: Any) -> str | None:
    doc = getattr(obj, "__doc__", None)
    if not doc:
        return None
    for line in doc.strip().splitlines():
        s = line.strip()
        if s and not s.startswith("Model(") and not s.endswith(")"):
            return s[:180]
    return None


def extract_choices(field: Any) -> list[dict[str, str]] | None:
    choices = getattr(field, "choices", None)
    if not choices:
        return None
    result: list[dict[str, str]] = []
    for item in choices:
        if isinstance(item, (list, tuple)) and len(item) == 2:
            val, label = item
            if isinstance(label, (list, tuple)):
                for sub_val, sub_label in label:
                    result.append({"value": str(sub_val), "label": str(sub_label)})
            else:
                result.append({"value": str(val), "label": str(label)})
    if not result or len(result) > 40:
        return None
    return result


def collect_django_metadata() -> tuple[dict[str, dict[str, Any]], dict[tuple[str, str], dict[str, Any]]]:
    from django.apps import apps  # noqa: PLC0415

    table_meta: dict[str, dict[str, Any]] = {}
    fk_meta: dict[tuple[str, str], dict[str, Any]] = {}

    for model in apps.get_models(include_auto_created=True):
        meta = model._meta
        db_table = meta.db_table
        fields_map: dict[str, dict[str, Any]] = {}
        for field in meta.concrete_fields:
            col = field.column
            entry: dict[str, Any] = {
                "name": field.name,
                "djangoType": field.get_internal_type(),
            }
            if field.is_relation:
                entry["isRelation"] = True
                entry["relationType"] = "O2O" if field.one_to_one else "FK"
                entry["relatedModel"] = field.related_model._meta.label if field.related_model else None
                entry["relatedTable"] = field.related_model._meta.db_table if field.related_model else None
                related_name = getattr(field.remote_field, "related_name", None)
                if related_name:
                    entry["relatedName"] = str(related_name)
                fk_meta[(db_table, col)] = {
                    "relationType": "O2O" if field.one_to_one else "FK",
                    "relatedName": clean_str(related_name),
                    "fieldName": field.name,
                }
            help_text = clean_str(getattr(field, "help_text", None))
            if help_text:
                entry["helpText"] = help_text[:200]
            choices = extract_choices(field)
            if choices:
                entry["choices"] = choices
            fields_map[col] = entry

        table_meta[db_table] = {
            "app": meta.app_label,
            "model": model.__name__,
            "label": meta.label,
            "verboseName": clean_str(meta.verbose_name),
            "description": first_doc_line(model),
            "isM2MThrough": bool(meta.auto_created),
            "fields": fields_map,
        }

    return table_meta, fk_meta


def fetch_pg_schema() -> dict[str, Any]:
    from django.db import connection  # noqa: PLC0415

    with connection.cursor() as cur:
        # 1. Tables in public schema
        cur.execute(
            """
            SELECT c.relname AS table_name,
                   obj_description(c.oid, 'pg_class') AS comment
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relkind IN ('r', 'p')
            ORDER BY c.relname
            """
        )
        pg_tables = [(row[0], clean_str(row[1])) for row in cur.fetchall()]

        # 2. Columns
        cur.execute(
            """
            SELECT c.relname AS table_name,
                   a.attname AS column_name,
                   pg_catalog.format_type(a.atttypid, a.atttypmod) AS sql_type,
                   NOT a.attnotnull AS is_nullable,
                   pg_get_expr(ad.adbin, ad.adrelid) AS column_default,
                   col_description(c.oid, a.attnum) AS comment,
                   a.attnum AS ordinal
            FROM pg_attribute a
            JOIN pg_class c ON c.oid = a.attrelid
            JOIN pg_namespace n ON n.oid = c.relnamespace
            LEFT JOIN pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
            WHERE n.nspname = 'public'
              AND c.relkind IN ('r', 'p')
              AND a.attnum > 0
              AND NOT a.attisdropped
            ORDER BY c.relname, a.attnum
            """
        )
        columns_by_table: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for table_name, col_name, sql_type, is_nullable, default_expr, comment, _ord in cur.fetchall():
            col_obj: dict[str, Any] = {
                "name": col_name,
                "sqlType": sql_type,
                "nullable": bool(is_nullable),
            }
            if default_expr:
                col_obj["default"] = str(default_expr)
            if comment:
                col_obj["comment"] = clean_str(comment)
            columns_by_table[table_name].append(col_obj)

        # 3. Primary keys, unique constraints, foreign keys, check constraints
        cur.execute(
            """
            SELECT con.conname AS constraint_name,
                   con.contype AS contype,
                   src.relname AS table_name,
                   ARRAY(
                       SELECT a.attname::text
                       FROM unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord)
                       JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.attnum
                       ORDER BY k.ord
                   ) AS src_columns,
                   dst.relname AS target_table,
                   ARRAY(
                       SELECT a.attname::text
                       FROM unnest(con.confkey) WITH ORDINALITY AS k(attnum, ord)
                       JOIN pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = k.attnum
                       ORDER BY k.ord
                   ) AS target_columns,
                   con.confdeltype AS on_delete,
                   pg_get_constraintdef(con.oid) AS definition
            FROM pg_constraint con
            JOIN pg_class src ON src.oid = con.conrelid
            JOIN pg_namespace ns ON ns.oid = src.relnamespace
            LEFT JOIN pg_class dst ON dst.oid = con.confrelid
            WHERE ns.nspname = 'public'
              AND con.contype IN ('p', 'u', 'f', 'c')
            ORDER BY src.relname, con.contype, con.conname
            """
        )
        pks: dict[str, list[str]] = defaultdict(list)
        uniques: dict[str, list[dict[str, Any]]] = defaultdict(list)
        checks: dict[str, list[dict[str, str]]] = defaultdict(list)
        fks: list[dict[str, Any]] = []
        for (
            conname,
            contype,
            table_name,
            src_cols,
            target_table,
            target_cols,
            on_delete,
            definition,
        ) in cur.fetchall():
            if contype == "p":
                pks[table_name] = list(src_cols)
            elif contype == "u":
                uniques[table_name].append({"name": conname, "columns": list(src_cols)})
            elif contype == "c":
                checks[table_name].append({"name": conname, "definition": str(definition)})
            elif contype == "f":
                fks.append(
                    {
                        "name": conname,
                        "sourceTable": table_name,
                        "sourceColumns": list(src_cols),
                        "targetTable": target_table,
                        "targetColumns": list(target_cols),
                        "onDelete": ON_DELETE_MAP.get(str(on_delete), str(on_delete)),
                    }
                )

        # 4. Indexes
        cur.execute(
            """
            SELECT tab.relname AS table_name,
                   idx.relname AS index_name,
                   ix.indisunique AS is_unique,
                   ix.indisprimary AS is_primary,
                   am.amname AS method,
                   pg_get_indexdef(idx.oid) AS definition,
                   ARRAY(
                       SELECT pg_get_indexdef(idx.oid, k.ord::int, true)
                       FROM generate_series(1, ix.indnkeyatts) AS k(ord)
                   ) AS columns
            FROM pg_index ix
            JOIN pg_class tab ON tab.oid = ix.indrelid
            JOIN pg_namespace ns ON ns.oid = tab.relnamespace
            JOIN pg_class idx ON idx.oid = ix.indexrelid
            JOIN pg_am am ON am.oid = idx.relam
            WHERE ns.nspname = 'public'
              AND tab.relkind IN ('r', 'p')
            ORDER BY tab.relname, idx.relname
            """
        )
        indexes_by_table: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for table_name, idx_name, is_unique, is_primary, method, definition, cols in cur.fetchall():
            if is_primary:
                continue
            cleaned_cols = [c.strip('"') for c in (cols or [])]
            idx_obj: dict[str, Any] = {
                "name": idx_name,
                "columns": cleaned_cols,
                "unique": bool(is_unique),
                "method": method,
            }
            if " WHERE " in str(definition):
                idx_obj["partial"] = str(definition).split(" WHERE ", 1)[1]
            indexes_by_table[table_name].append(idx_obj)

        # 5. Database version
        cur.execute("SELECT current_setting('server_version')")
        pg_version = cur.fetchone()[0]

    return {
        "pgVersion": pg_version,
        "tables": pg_tables,
        "columnsByTable": columns_by_table,
        "pks": pks,
        "uniques": uniques,
        "checks": checks,
        "fks": fks,
        "indexesByTable": indexes_by_table,
    }


def build_schema() -> dict[str, Any]:
    setup_django()
    django_tables, fk_meta = collect_django_metadata()
    pg = fetch_pg_schema()

    table_to_app: dict[str, str] = {}
    for table_name, _comment in pg["tables"]:
        dm = django_tables.get(table_name)
        app = dm["app"] if dm else ("migrations" if table_name == "django_migrations" else "unknown")
        table_to_app[table_name] = app

    relationships: list[dict[str, Any]] = []
    outgoing_by_table: dict[str, list[dict[str, Any]]] = defaultdict(list)
    incoming_by_table: dict[str, list[dict[str, Any]]] = defaultdict(list)
    fk_col_lookup: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)

    for idx, fk in enumerate(pg["fks"]):
        src = fk["sourceTable"]
        dst = fk["targetTable"]
        src_col = fk["sourceColumns"][0] if len(fk["sourceColumns"]) == 1 else ",".join(fk["sourceColumns"])
        dst_col = fk["targetColumns"][0] if len(fk["targetColumns"]) == 1 else ",".join(fk["targetColumns"])
        meta = fk_meta.get((src, src_col), {})
        rel_type = meta.get("relationType", "FK")
        if django_tables.get(src, {}).get("isM2MThrough"):
            rel_type = "M2M"
        rel = {
            "id": f"r{idx}",
            "name": fk["name"],
            "type": rel_type,
            "sourceTable": src,
            "sourceApp": table_to_app.get(src, "unknown"),
            "sourceColumn": src_col,
            "targetTable": dst,
            "targetApp": table_to_app.get(dst, "unknown"),
            "targetColumn": dst_col,
            "onDelete": fk["onDelete"],
        }
        if meta.get("relatedName"):
            rel["relatedName"] = meta["relatedName"]
        if len(fk["sourceColumns"]) > 1:
            rel["sourceColumns"] = fk["sourceColumns"]
            rel["targetColumns"] = fk["targetColumns"]
        relationships.append(rel)
        outgoing_by_table[src].append(rel)
        incoming_by_table[dst].append(rel)
        for c in fk["sourceColumns"]:
            fk_col_lookup[(src, c)].append(rel)

    tables_out: list[dict[str, Any]] = []
    app_counts: dict[str, dict[str, int]] = defaultdict(
        lambda: {"tables": 0, "columns": 0, "outgoing": 0, "incoming": 0, "intra": 0}
    )

    total_columns = 0
    total_uniques = 0
    total_indexes = 0
    total_checks = 0
    m2m_tables = 0

    for table_name, table_comment in pg["tables"]:
        dm = django_tables.get(table_name)
        app = table_to_app[table_name]
        pk_cols = set(pg["pks"].get(table_name, []))
        uq_list = pg["uniques"].get(table_name, [])
        uq_single_cols = {u["columns"][0] for u in uq_list if len(u["columns"]) == 1}
        idx_list = pg["indexesByTable"].get(table_name, [])
        idx_single_cols = {
            i["columns"][0] for i in idx_list if len(i["columns"]) == 1 and not i["unique"]
        }
        for i in idx_list:
            if i["unique"] and len(i["columns"]) == 1:
                uq_single_cols.add(i["columns"][0])
        chk_list = pg["checks"].get(table_name, [])

        cols_out: list[dict[str, Any]] = []
        for col in pg["columnsByTable"].get(table_name, []):
            cname = col["name"]
            field_info = (dm or {}).get("fields", {}).get(cname, {})
            entry: dict[str, Any] = {
                "name": cname,
                "sqlType": col["sqlType"],
                "nullable": col["nullable"],
            }
            if field_info.get("djangoType"):
                entry["djangoType"] = field_info["djangoType"]
            if cname in pk_cols:
                entry["pk"] = True
            if cname in uq_single_cols:
                entry["unique"] = True
            if cname in idx_single_cols:
                entry["indexed"] = True
            if col.get("default"):
                entry["default"] = col["default"]
            if (table_name, cname) in fk_col_lookup:
                r = fk_col_lookup[(table_name, cname)][0]
                entry["fk"] = f"{r['targetTable']}.{r['targetColumn']}"
                entry["relType"] = r["type"]
            if field_info.get("choices"):
                entry["choices"] = field_info["choices"]
            desc = col.get("comment") or field_info.get("helpText")
            if desc:
                entry["description"] = desc
            cols_out.append(entry)

        is_m2m = bool(dm and dm.get("isM2MThrough"))
        if is_m2m:
            m2m_tables += 1

        out_rels = outgoing_by_table.get(table_name, [])
        in_rels = incoming_by_table.get(table_name, [])

        t_obj: dict[str, Any] = {
            "name": table_name,
            "app": app,
            "category": "system" if app in SYSTEM_APPS else "domain",
            "model": dm["model"] if dm else table_name,
            "pk": list(pg["pks"].get(table_name, [])),
            "columns": cols_out,
            "outgoingCount": len(out_rels),
            "incomingCount": len(in_rels),
            "uniqueConstraints": uq_list,
            "indexes": idx_list,
            "checkConstraints": chk_list,
        }
        if is_m2m:
            t_obj["isM2MThrough"] = True
        desc = table_comment or (dm.get("description") if dm else None)
        if desc:
            t_obj["description"] = desc
        tables_out.append(t_obj)

        total_columns += len(cols_out)
        total_uniques += len(uq_list)
        total_indexes += len(idx_list)
        total_checks += len(chk_list)

        stats = app_counts[app]
        stats["tables"] += 1
        stats["columns"] += len(cols_out)
        stats["outgoing"] += len(out_rels)
        stats["incoming"] += len(in_rels)

    for rel in relationships:
        if rel["sourceApp"] == rel["targetApp"]:
            app_counts[rel["sourceApp"]]["intra"] += 1

    # Cross-app edges
    edge_map: dict[tuple[str, str], int] = defaultdict(int)
    for rel in relationships:
        if rel["sourceApp"] != rel["targetApp"]:
            edge_map[(rel["sourceApp"], rel["targetApp"])] += 1
    app_edges = [
        {"sourceApp": s, "targetApp": t, "count": c}
        for (s, t), c in sorted(edge_map.items(), key=lambda kv: (-kv[1], kv[0][0], kv[0][1]))
    ]

    apps_out: list[dict[str, Any]] = []
    for app_name in sorted(app_counts.keys()):
        meta_fa = APP_LABELS_FA.get(app_name, {"title": app_name, "description": ""})
        stats = app_counts[app_name]
        apps_out.append(
            {
                "name": app_name,
                "category": "system" if app_name in SYSTEM_APPS else "domain",
                "titleFa": meta_fa["title"],
                "descriptionFa": meta_fa["description"],
                "tableCount": stats["tables"],
                "columnCount": stats["columns"],
                "outgoingCount": stats["outgoing"],
                "incomingCount": stats["incoming"],
                "intraRelCount": stats["intra"],
            }
        )

    # Sort domain apps first alphabetically, then system apps
    apps_out.sort(key=lambda a: (0 if a["category"] == "domain" else 1, a["name"]))

    summary = {
        "totalTables": len(tables_out),
        "domainTables": sum(1 for t in tables_out if t["category"] == "domain"),
        "systemTables": sum(1 for t in tables_out if t["category"] == "system"),
        "m2mTables": m2m_tables,
        "totalApps": len(apps_out),
        "domainApps": sum(1 for a in apps_out if a["category"] == "domain"),
        "systemApps": sum(1 for a in apps_out if a["category"] == "system"),
        "totalColumns": total_columns,
        "totalRelationships": len(relationships),
        "fkCount": sum(1 for r in relationships if r["type"] == "FK"),
        "o2oCount": sum(1 for r in relationships if r["type"] == "O2O"),
        "m2mRelCount": sum(1 for r in relationships if r["type"] == "M2M"),
        "crossAppRelationships": sum(1 for r in relationships if r["sourceApp"] != r["targetApp"]),
        "totalUniqueConstraints": total_uniques,
        "totalIndexes": total_indexes,
        "totalCheckConstraints": total_checks,
        "postgresVersion": pg["pgVersion"],
        "generatedAt": datetime.now(timezone.utc).isoformat(),
    }

    return {
        "summary": summary,
        "apps": apps_out,
        "tables": tables_out,
        "relationships": relationships,
        "appEdges": app_edges,
    }


def main() -> None:
    data = build_schema()
    OUTPUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_JSON.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    size_kb = OUTPUT_JSON.stat().st_size / 1024
    s = data["summary"]
    print(
        f"Exported {s['totalTables']} tables ({s['domainTables']} domain, {s['systemTables']} system), "
        f"{s['totalColumns']} columns, {s['totalRelationships']} relationships "
        f"({s['fkCount']} FK, {s['o2oCount']} O2O, {s['m2mRelCount']} M2M), "
        f"{s['totalIndexes']} indexes -> {OUTPUT_JSON.relative_to(REPO_ROOT)} ({size_kb:.1f} KB)"
    )


if __name__ == "__main__":
    main()
