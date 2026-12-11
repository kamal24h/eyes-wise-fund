# src/analytics-python/app/codal/client.py
from app.codal.http_client import SEARCH_BASE, WWW_BASE, CodalHttpClient


class CodalClient:
    def __init__(self, http_client: CodalHttpClient | None = None):
        self._owns_client = http_client is None
        self.http = http_client or CodalHttpClient(min_interval=2.2)

    async def search_financial_statements(
        self,
        symbol_ticker: str,
        page_number: int = 1,
    ) -> list[dict]:
        """جستجوی اطلاعیه‌های صورت‌های مالی میان‌دوره‌ای و سالانه (LetterType=6)."""
        params = {
            "Symbol": symbol_ticker,
            "LetterType": "6",
            "Childs": "false",
            "Mains": "true",
            "PageNumber": str(page_number),
            "Audited": "true",
            "NotAudited": "true",
            "Consolidatable": "true",
            "NotConsolidatable": "true",
            "search": "true",
        }
        data = await self.http.get_json(f"{SEARCH_BASE}/v2/q", params=params)
        if isinstance(data, dict):
            letters = data.get("Letters")
            return letters if isinstance(letters, list) else []
        return []

    async def fetch_report_content(self, report_url: str) -> str:
        """دریافت محتوای HTML گزارش مالی از لینک نسبی یا کامل کدال."""
        full_url = f"{WWW_BASE}{report_url}" if report_url.startswith("/") else report_url
        return await self.http.get_html(full_url)

    async def close(self):
        if self._owns_client:
            await self.http.close()