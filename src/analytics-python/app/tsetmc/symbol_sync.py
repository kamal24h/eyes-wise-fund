# src/analytics-python/app/tsetmc/symbol_sync.py
import asyncio
import logging
import re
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


def to_float(val) -> float | None:
    if val is None or val == "":
        return None
    try:
        return float(str(val).replace(",", ""))
    except ValueError:
        return None


class TsetmcSymbolSynchronizer:
    def __init__(self, sql_conn_str: str):
        self.sql_conn_str = sql_conn_str

    async def sync_all_symbols(self, fetch_details: bool = True):
        async with httpx.AsyncClient(headers=HEADERS, timeout=20.0) as client:
            resp = await client.get(MARKET_WATCH_URL)
            resp.raise_for_status()
            rows = resp.json().get("marketwatch") or []

            candidates = []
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

                candidates.append({
                    "ins_code": ins_code,
                    "isin": isin,
                    "ticker": ticker,
                    "company_name": name,
                    "sector_id": int(str(row.get("cs") or "0").strip() or 0),
                    "sector_name": None,
                    "total_shares": int(row.get("zTitad") or 0),
                    "base_volume": int(row.get("bvol") or 0),
                    "free_float": None,
                    "estimated_eps": to_float(row.get("eps")),
                    "sector_pe": None,
                })

            # تکمیل جزئیات صنعت، سهام شناور و P/E گروه از GetInstrumentInfo با محدودیت همزمانی 5 درخواست
            if fetch_details and candidates:
                sem = asyncio.Semaphore(5)

                async def enrich(item: dict):
                    async with sem:
                        try:
                            r = await client.get(INSTRUMENT_INFO_URL.format(ins_code=item["ins_code"]))
                            if r.status_code == 200:
                                info = r.json().get("instrumentInfo") or {}
                                sector = info.get("sector") or {}
                                eps_obj = info.get("eps") or {}
                                item["sector_name"] = clean_persian(sector.get("lSecVal") or "") or None
                                item["base_volume"] = int(info.get("baseVol") or item["base_volume"])
                                item["free_float"] = to_float(info.get("kAjCapValCpsIdx"))
                                item["estimated_eps"] = to_float(eps_obj.get("estimatedEPS")) or item["estimated_eps"]
                                item["sector_pe"] = to_float(eps_obj.get("sectorPE"))
                        except Exception:
                            pass

                await asyncio.gather(*(enrich(c) for c in candidates))

            self._bulk_upsert_symbols(candidates)
            logger.info(f"✅ تعداد {len(candidates)} نماد در دیتابیس به‌روزرسانی شدند.")

    def _bulk_upsert_symbols(self, symbols: list[dict]):
        sql = """
        MERGE INTO [Market].[Symbols] AS Target
        USING (SELECT ? AS Isin) AS Source
        ON (Target.Isin = Source.Isin)
        WHEN MATCHED THEN
            UPDATE SET
                Target.InsCode = ?,
                Target.Ticker = ?,
                Target.CompanyName = ?,
                Target.SectorId = ?,
                Target.SectorName = COALESCE(?, Target.SectorName),
                Target.TotalShares = ?,
                Target.BaseVolume = ?,
                Target.FreeFloatPercent = COALESCE(?, Target.FreeFloatPercent),
                Target.EstimatedEps = COALESCE(?, Target.EstimatedEps),
                Target.SectorPe = COALESCE(?, Target.SectorPe),
                Target.IsActive = 1
        WHEN NOT MATCHED THEN
            INSERT (Isin, InsCode, Ticker, CompanyName, SectorId, SectorName, TotalShares, BaseVolume, FreeFloatPercent, EstimatedEps, SectorPe, IsActive)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1);
        """
        with pyodbc.connect(self.sql_conn_str) as conn:
            cursor = conn.cursor()
            for s in symbols:
                params = (
                    s["isin"],
                    s["ins_code"], s["ticker"], s["company_name"], s["sector_id"], s["sector_name"],
                    s["total_shares"], s["base_volume"], s["free_float"], s["estimated_eps"], s["sector_pe"],
                    s["isin"], s["ins_code"], s["ticker"], s["company_name"], s["sector_id"], s["sector_name"],
                    s["total_shares"], s["base_volume"], s["free_float"], s["estimated_eps"], s["sector_pe"],
                )
                cursor.execute(sql, params)
            conn.commit()