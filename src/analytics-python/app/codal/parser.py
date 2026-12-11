# src/analytics-python/app/codal/parser.py
from decimal import Decimal
from bs4 import BeautifulSoup
from app.codal.normalizer import normalize_account_name, parse_codal_number
from app.codal.statement_extractor import extract_datasource, parse_sheet_metrics


class CodalStatementParser:
    def parse(self, html_content: str) -> dict[str, Decimal]:
        """استخراج اقلام سود و زیان و ترازنامه از محتوای صفحه گزارش."""
        extracted: dict[str, Decimal] = {
            "revenue": Decimal("0"),
            "gross_profit": Decimal("0"),
            "operating_profit": Decimal("0"),
            "net_profit": Decimal("0"),
            "eps": Decimal("0"),
            "total_assets": Decimal("0"),
            "total_liabilities": Decimal("0"),
            "shareholders_equity": Decimal("0"),
            "admin_selling_cost": Decimal("0"),
            "financial_cost": Decimal("0"),
            "tax": Decimal("0"),
            "retained_earnings": Decimal("0"),
        }

        ds = extract_datasource(html_content)
        if ds:
            parse_sheet_metrics(ds, extracted)
            return extracted

        # 2. روش جایگزین: پارس کردن جداول HTML صفحه
        soup = BeautifulSoup(html_content, "lxml")
        for row in soup.find_all("tr"):
            cells = [c.get_text(strip=True) for c in row.find_all(["td", "th"])]
            if len(cells) < 2:
                continue

            field_key = normalize_account_name(cells[0])
            if field_key and field_key in extracted and extracted[field_key] == Decimal("0"):
                # اولین ستون عددی معتبر مربوط به دوره جاری گزارش است
                for cell_val in cells[1:]:
                    num = parse_codal_number(cell_val)
                    if num != Decimal("0"):
                        extracted[field_key] = num
                        break

        return extracted
    # def _extract_from_datasource(self, data: dict, extracted: dict):
    #     sheets = data.get("sheets", [])
    #     for sheet in sheets:
    #         for table in sheet.get("tables", []):
    #             for row in table.get("cells", []):
    #                 # ساختار استاندارد سلول‌های کدال: ستون 0 عنوان، ستون 1 دوره جاری
    #                 if not isinstance(row, list) or len(row) < 2:
    #                     continue
    #                 title = str(row[0].get("value", "")) if isinstance(row[0], dict) else str(row[0])
    #                 val_raw = str(row[1].get("value", "")) if isinstance(row[1], dict) else str(row[1])

    #                 field_key = normalize_account_name(title)
    #                 if field_key and extracted[field_key] == 0:
    #                     extracted[field_key] = parse_codal_number(val_raw)