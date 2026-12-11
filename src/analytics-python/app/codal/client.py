# src/analytics-python/app/codal/client.py
import asyncio
import httpx
from tenacity import retry, stop_after_attempt, wait_exponential

CODAL_SEARCH_URL = "https://search.codal.ir/api/search/v2/q"

class CodalClient:
    def __init__(self):
        self.headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "Accept": "application/json, text/plain, */*",
            "Origin": "https://codal.ir",
            "Referer": "https://codal.ir/",
        }

    @retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=10))
    async def search_financial_statements(
        self,
        symbol_ticker: str,
        page_number: int = 1
    ) -> list[dict]:
        """جستجوی اطلاعیه‌های صورت‌های مالی میان‌دوره‌ای و سالانه (LetterType=6)"""
        params = {
            "Symbol": symbol_ticker,
            "LetterType": "6",      # کد اختصاصی صورت‌های مالی در کدال
            "Childs": "false",
            "Mains": "true",
            "PageNumber": str(page_number),
            "Audited": "true",
            "NotAudited": "true",
            "Consolidatable": "true",
            "NotConsolidatable": "true",
        }

        async with httpx.AsyncClient(headers=self.headers, timeout=20.0) as client:
            response = await client.get(CODAL_SEARCH_URL, params=params)
            response.raise_for_status()
            data = response.json()
            return data.get("Letters", [])

    @retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=10))
    async def fetch_report_content(self, report_url: str) -> str:
        """دریافت متن کامل گزارش مالی از لینک نسبی کدال"""
        full_url = f"https://codal.ir{report_url}" if report_url.startswith("/") else report_url

        async with httpx.AsyncClient(headers=self.headers, timeout=25.0) as client:
            response = await client.get(full_url)
            response.raise_for_status()
            # رعایت فاصله زمانی برای جلوگیری از مسدود شدن IP
            await asyncio.sleep(1.5)
            return response.text