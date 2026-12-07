import re
import logging
import httpx
import pyodbc

logger = logging.getLogger("TsetmcSymbolSync")

# آدرس‌های استاندارد استخراج‌شده از tse_settings.py
MARKET_WATCH_URL = "https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch?market=0&industrialGroup=&paperTypes%5B0%5D=1&paperTypes%5B1%5D=2&paperTypes%5B2%5D=3&paperTypes%5B3%5D=4&paperTypes%5B4%5D=5&paperTypes%5B5%5D=6&paperTypes%5B6%5D=7&paperTypes%5B7%5D=8&paperTypes%5B8%5D=9&showTraded=false&withBestLimits=true&hEven=0&RefID=0"
INSTRUMENT_INFO_URL = "https://cdn.tsetmc.com/api/Instrument/GetInstrumentInfo/{ins_code}"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Accept": "application/json, text/plain, */*",
    "Referer": "https://www.tsetmc.com/",
}

_ARABIC_TO_PERSIAN = str.maketrans({"ي": "ی", "ى": "ی", "ك": "ک"})


def clean_persian(text: str) -> str:
    return " ".join(str(text or "").translate(_ARABIC_TO_PERSIAN).split()).strip()


class TsetmcSymbolSynchronizer:
    def __init__(self, sql_conn_str: str):
        self.sql_conn_str = sql_conn_str

    async def sync_all_symbols(self):
        async with httpx.AsyncClient(headers=HEADERS, timeout=20.0) as client:
            resp = await client.get(MARKET_WATCH_URL)
            resp.raise_for_status()
            rows = resp.json().get("marketwatch") or []

            valid_symbols = []
            for row in rows:
                ticker = clean_persian(row.get("lva") or row.get("lVal18AFC") or "")
                name = clean_persian(row.get("lvc") or row.get("lVal30") or "")
                ins_code = str(row.get("insCode") or "")
                isin = str(row.get("instrumentID") or "").strip()

                # فیلتر کردن اوراق بدهی، اختیار معامله و آتی (مطابق منطق pytse_client)
                if not ticker or not isin or re.search(r"\d+$", ticker):
                    continue
                # فقط سهام عادی (IRO1, IRO3, IRO5, IRO7) و صندوق‌ها (IRT)
                if not (isin.startswith("IRO") or isin.startswith("IRT")):
                    continue

                valid_symbols.append({
                    "ins_code": ins_code,
                    "isin": isin,
                    "ticker": ticker,
                    "company_name": name,
                    "sector_id": int(str(row.get("cs") or "0").strip() or 0),
                    "total_shares": int(row.get("zTitad") or 0),
                })

            logger.info(f"تعداد {len(valid_symbols)} نماد معتبر از دیده‌بان TSETMC دریافت شد.")
            self._bulk_upsert_symbols(valid_symbols)

    def _bulk_upsert_symbols(self, symbols: list[dict]):
        sql = """
        MERGE INTO [Market].[Symbols] AS Target
        USING (SELECT ? AS Isin, ? AS InsCode, ? AS Ticker, ? AS CompanyName, ? AS SectorId, ? AS TotalShares) AS Source
        ON (Target.Isin = Source.Isin)
        WHEN MATCHED THEN
            UPDATE SET
                Target.InsCode = Source.InsCode,
                Target.Ticker = Source.Ticker,
                Target.CompanyName = Source.CompanyName,
                Target.SectorId = Source.SectorId,
                Target.TotalShares = Source.TotalShares,
                Target.IsActive = 1
        WHEN NOT MATCHED THEN
            INSERT (Isin, InsCode, Ticker, CompanyName, SectorId, TotalShares, IsActive)
            VALUES (Source.Isin, Source.InsCode, Source.Ticker, Source.CompanyName, Source.SectorId, Source.TotalShares, 1);
        """
        with pyodbc.connect(self.sql_conn_str) as conn:
            cursor = conn.cursor()
            for sym in symbols:
                cursor.execute(
                    sql,
                    (
                        sym["isin"],
                        sym["ins_code"],
                        sym["ticker"],
                        sym["company_name"],
                        sym["sector_id"],
                        sym["total_shares"],
                    ),
                )
            conn.commit()