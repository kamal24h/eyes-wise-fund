# src/analytics-python/app/codal/pipeline.py
"""
⚠️ Deprecated: این ماژول صرفاً برای سازگاری عقب‌رو نگه داشته شده و منطق واقعی
در CodalSyncService (sync_worker.py) پیاده‌سازی می‌شود. لطفاً از آن استفاده کنید.
"""
from app.codal.sync_worker import CodalSyncService


class CodalIngestionPipeline:
    def __init__(self, sql_connection_string: str):
        self._service = CodalSyncService(sql_connection_string)

    async def sync_symbol_reports(self, symbol_id: int, ticker: str, limit: int = 5):
        await self._service.sync_single_symbol(symbol_id=symbol_id, ticker=ticker, limit=limit)

    async def close(self):
        await self._service.close()

# from decimal import Decimal

# from bs4 import BeautifulSoup

# from app.codal.normalizer import normalize_account_name, parse_codal_number
# from app.codal.statement_extractor import extract_datasource, parse_sheet_metrics


# class CodalStatementParser:
#     def parse(self, html_content: str) -> dict[str, Decimal]:
#         """استخراج اقلام سود و زیان و ترازنامه از محتوای صفحه گزارش."""
#         extracted: dict[str, Decimal] = {
#             "revenue": Decimal("0"),
#             "gross_profit": Decimal("0"),
#             "operating_profit": Decimal("0"),
#             "net_profit": Decimal("0"),
#             "eps": Decimal("0"),
#             "total_assets": Decimal("0"),
#             "total_liabilities": Decimal("0"),
#             "shareholders_equity": Decimal("0"),
#             "admin_selling_cost": Decimal("0"),
#             "financial_cost": Decimal("0"),
#             "tax": Decimal("0"),
#             "retained_earnings": Decimal("0"),
#         }

#         ds = extract_datasource(html_content)
#         if ds:
#             parse_sheet_metrics(ds, extracted)
#             return extracted

#         soup = BeautifulSoup(html_content, "lxml")
#         for row in soup.find_all("tr"):
#             cells = [c.get_text(strip=True) for c in row.find_all(["td", "th"])]
#             if len(cells) < 2:
#                 continue

#             field_key = normalize_account_name(cells[0])
#             if field_key and field_key in extracted and extracted[field_key] == Decimal("0"):
#                 for cell_val in cells[1:]:
#                     num = parse_codal_number(cell_val)
#                     if num != Decimal("0"):
#                         extracted[field_key] = num
#                         break

#         return extracted