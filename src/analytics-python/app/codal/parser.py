# src/analytics-python/app/codal/parser.py
"""
⚠️ Deprecated: این ماژول تنها برای سازگاری عقب‌رو نگه داشته شده است.
منطق واقعی در `sync_worker.py` و `statement_extractor.py` پیاده‌سازی شده.
"""
from decimal import Decimal

from bs4 import BeautifulSoup

from app.codal.normalizer import normalize_account_name, parse_codal_number
from app.codal.statement_extractor import extract_datasource, parse_sheet_metrics


class CodalStatementParser:
    def parse(self, html_content: str) -> dict[str, Decimal]:
        """استخراج اقلام سود و زیان و ترازنامه از محتوای صفحه گزارش."""
        extracted: dict[str, Decimal | None] = {
            "revenue": None,
            "gross_profit": None,
            "operating_profit": None,
            "net_profit": None,
            "eps": None,
            "total_assets": None,
            "total_liabilities": None,
            "shareholders_equity": None,
            "admin_selling_cost": None,
            "financial_cost": None,
            "tax": None,
            "retained_earnings": None,
        }

        ds = extract_datasource(html_content)
        if ds:
            parse_sheet_metrics(ds, extracted)
            # برگرداندن مقادیر None به Decimal(0) برای سازگاری با کد قدیمی
            return {k: (v if v is not None else Decimal("0")) for k, v in extracted.items()}

        soup = BeautifulSoup(html_content, "lxml")
        for row in soup.find_all("tr"):
            cells = [c.get_text(strip=True) for c in row.find_all(["td", "th"])]
            if len(cells) < 2:
                continue
            field_key = normalize_account_name(cells[0])
            if field_key and field_key in extracted and extracted[field_key] is None:
                for cell_val in cells[1:]:
                    num = parse_codal_number(cell_val)
                    if num != Decimal("0"):
                        extracted[field_key] = num
                        break

        return {k: (v if v is not None else Decimal("0")) for k, v in extracted.items()}