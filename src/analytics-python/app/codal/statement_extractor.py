# src/analytics-python/app/codal/statement_extractor.py
import json
import re
from decimal import Decimal, InvalidOperation
from typing import Any
from urllib.parse import parse_qsl, urlsplit

from app.codal.http_client import WWW_BASE
from app.codal.normalizer import ACCOUNT_ALIASES

_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "0123456789" * 2)
_LETTERS = str.maketrans({"ي": "ی", "ى": "ی", "ك": "ک", "\u200c": " ", "\u200f": None, "\u200e": None})

# از normalizer استفاده می‌کنیم تا تک‌منبع حقیقت باشد
ACCOUNT_MAP: dict[str, list[str]] = dict(ACCOUNT_ALIASES)

_DATASOURCE_RE = re.compile(r"var\s+datasource\s*=\s*", re.IGNORECASE)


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
    m = _DATASOURCE_RE.search(html)
    if not m:
        return None
    try:
        ds, _ = json.JSONDecoder().raw_decode(html, m.end())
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
                        for col_val in vals[1:]:
                            num = parse_amount(col_val)
                            if num != Decimal("0"):
                                target_metrics[db_field] = num
                                break