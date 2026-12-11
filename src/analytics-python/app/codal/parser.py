# src/analytics-python/app/codal/parser.py
import json
import re
from bs4 import BeautifulSoup
from app.codal.normalizer import normalize_account_name, parse_codal_number

class CodalStatementParser:
    def parse(self, html_content: str) -> dict:
        """استخراج اقلام سود و زیان و ترازنامه از محتوای صفحه گزارش"""
        extracted = {
            "revenue": 0,
            "gross_profit": 0,
            "operating_profit": 0,
            "net_profit": 0,
            "eps": 0,
            "total_assets": 0,
            "total_liabilities": 0,
            "shareholders_equity": 0,
        }

        # 1. تلاش برای استخراج از شیء JSON داخلی کدال (datasource)
        json_match = re.search(r"var\s+datasource\s*=\s*(\{.*?\});", html_content, re.DOTALL)
        if json_match:
            try:
                data = json.loads(json_match.group(1))
                self._extract_from_datasource(data, extracted)
                return extracted
            except json.JSONDecodeError:
                pass

        # 2. روش جایگزین: پارس کردن جداول HTML صفحه
        soup = BeautifulSoup(html_content, "lxml")
        for row in soup.find_all("tr"):
            cells = [c.get_text(strip=True) for c in row.find_all(["td", "th"])]
            if len(cells) < 2:
                continue

            field_key = normalize_account_name(cells[0])
            if field_key and extracted[field_key] == 0:
                # اولین ستون عددی معتبر مربوط به دوره جاری گزارش است
                for cell_val in cells[1:]:
                    num = parse_codal_number(cell_val)
                    if num != 0:
                        extracted[field_key] = num
                        break

        return extracted

    def _extract_from_datasource(self, data: dict, extracted: dict):
        sheets = data.get("sheets", [])
        for sheet in sheets:
            for table in sheet.get("tables", []):
                for row in table.get("cells", []):
                    # ساختار استاندارد سلول‌های کدال: ستون 0 عنوان، ستون 1 دوره جاری
                    if not isinstance(row, list) or len(row) < 2:
                        continue
                    title = str(row[0].get("value", "")) if isinstance(row[0], dict) else str(row[0])
                    val_raw = str(row[1].get("value", "")) if isinstance(row[1], dict) else str(row[1])

                    field_key = normalize_account_name(title)
                    if field_key and extracted[field_key] == 0:
                        extracted[field_key] = parse_codal_number(val_raw)