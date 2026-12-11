# src/analytics-python/app/codal/statement_extractor.py
import json
import re
from decimal import Decimal, InvalidOperation
from typing import Any
from urllib.parse import parse_qsl, urlsplit

from app.codal.http_client import WWW_BASE

_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "0123456789" * 2)
_LETTERS = str.maketrans({"ي": "ی", "ى": "ی", "ك": "ک", "\u200c": " ", "\u200f": None, "\u200e": None})

ACCOUNT_MAP: dict[str, list[str]] = {
    "revenue": ["درآمدهای عملیاتی", "فروش خالص", "درآمد حاصل از ارائه خدمات", "جمع درآمدهای عملیاتی"],
    "gross_profit": ["سود (زیان) ناخالص", "سود ناخالص"],
    "operating_profit": ["سود (زیان) عملیاتی", "سود عملیاتی"],
    "net_profit": ["سود (زیان) خالص", "سود خالص"],
    "eps": ["سود (زیان) پایه هر سهم", "سود پایه هر سهم"],
    "total_assets": ["جمع دارایی ها", "جمع دارایی‌ها"],
    "total_liabilities": ["جمع بدهی ها", "جمع بدهی‌ها"],
    "shareholders_equity": ["جمع حقوق مالکانه", "جمع حقوق صاحبان سهام"],
    "admin_selling_cost": ["هزینه‌های فروش، اداری و عمومی", "هزینه های فروش، اداری و عمومی"],
    "financial_cost": ["هزینه‌های مالی", "هزینه های مالی"],
    "tax": ["هزینه مالیات بر درآمد", "مالیات بر درآمد"],
    "retained_earnings": ["سود (زیان) انباشته", "سود انباشته"],
}


def normalize_text(text: Any) -> str:
    return re.sub(r"\s+", " ", str(text or "").translate(_DIGITS).translate(_LETTERS)).strip()


def parse_amount(raw: str) -> Decimal:
    s = normalize_text(raw)
    if not s:
        return Decimal("0")
    is_neg = "(" in s and ")" in s
    cleaned = re.sub(r"[^\d.-]", "", s)
    if not cleaned or cleaned in ("-", "."):
        return Decimal("0")
    try:
        val = Decimal(cleaned)
        return -abs(val) if is_neg else val
    except InvalidOperation:
        return Decimal("0")


def split_codal_url(relative_url: str) -> tuple[str, dict[str, str]]:
    u = urlsplit(relative_url)
    path = u.path if u.path.startswith("/") else f"/{u.path}"
    return f"{WWW_BASE}{path}", dict(parse_qsl(u.query))


def extract_datasource(html: str) -> dict[str, Any] | None:
    idx = html.find("var datasource = ")
    if idx < 0:
        return None
    try:
        ds, _ = json.JSONDecoder().raw_decode(html, idx + len("var datasource = "))
        return ds if isinstance(ds, dict) else None
    except ValueError:
        return None


def parse_sheet_metrics(ds: dict[str, Any], target_metrics: dict[str, Decimal]) -> None:
    """استخراج سطرهای جدول بر اساس rowSequence و columnSequence از شیء datasource."""
    for sheet in ds.get("sheets") or []:
        for table in sheet.get("tables") or []:
            rows: dict[int, list[dict[str, Any]]] = {}
            for cell in table.get("cells") or []:
                if isinstance(cell, dict):
                    rows.setdefault(cell.get("rowSequence") or 0, []).append(cell)

            for row_idx in sorted(rows):
                row_cells = rows[row_idx]
                # نادیده گرفتن ردیف‌های مخفی کمکی
                if not any(c.get("isVisible", True) for c in row_cells):
                    continue

                ordered = sorted(row_cells, key=lambda c: c.get("columnSequence") or 0)
                vals = [normalize_text(c.get("value")) for c in ordered]
                if len(vals) < 2 or not vals[0]:
                    continue

                row_title = vals[0]
                for db_field, aliases in ACCOUNT_MAP.items():
                    if db_field not in target_metrics or target_metrics[db_field] != Decimal("0"):
                        continue
                    if any(alias in row_title for alias in aliases):
                        # اولین ستون عددی بعد از عنوان سرفصل مربوط به دوره جاری است
                        for col_val in vals[1:]:
                            num = parse_amount(col_val)
                            if num != Decimal("0"):
                                target_metrics[db_field] = num
                                break