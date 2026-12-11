# src/analytics-python/app/codal/http_client.py
import asyncio
import json
import math
import random
import time
from typing import Any

import httpx
from curl_cffi.const import CurlOpt
from httpx_curl_cffi import AsyncCurlTransport

SEARCH_BASE = "https://search.codal.ir/api/search"
WWW_BASE = "https://www.codal.ir"

BASE_HEADERS = {
    "Accept-Language": "fa-IR,fa;q=0.9,en;q=0.8",
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "priority": "u=1, i",
}

PAGE_HEADERS = {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
    "sec-fetch-user": "?1",
    "upgrade-insecure-requests": "1",
}


class _CodalTransport(AsyncCurlTransport):
    def _create_request_params(self, req: httpx.Request) -> dict[str, Any]:
        accept = req.headers.get("accept")
        p = super()._create_request_params(req)
        extra = [(b"cache-control", None)]
        if req.headers.get("sec-fetch-mode") != "navigate":
            extra += [(b"upgrade-insecure-requests", None), (b"sec-fetch-user", None)]
        p["headers"] = [*p["headers"], *extra, *([(b"accept", b"*/*")] if accept == "*/*" else [])]
        return p


class CodalRateLimitError(Exception):
    def __init__(self, wait_seconds: int):
        super().__init__(f"Codal rate limited. Wait {wait_seconds} seconds.")
        self.wait_seconds = wait_seconds


class CodalHttpClient:
    def __init__(self, min_interval: float = 2.2):
        self.min_interval = min_interval
        self._lock = asyncio.Lock()
        self._last_request_ts = 0.0
        self._blocked_until = 0.0
        self._client = httpx.AsyncClient(
            transport=_CodalTransport(
                impersonate="chrome",
                default_headers=True,
                curl_options={CurlOpt.NOPROXY: "*"},
                max_connections=4,
            ),
            headers=BASE_HEADERS,
            timeout=httpx.Timeout(15.0, connect=5.0),
            follow_redirects=False,
            trust_env=False,
        )

    def is_blocked(self) -> tuple[bool, int]:
        left = self._blocked_until - time.monotonic()
        return (left > 0, math.ceil(left) if left > 0 else 0)

    async def get_json(self, url: str, params: dict[str, Any] | None = None) -> Any:
        headers = {
            "Referer": f"{WWW_BASE}/",
            "Origin": WWW_BASE,
            "Accept": "application/json, text/plain, */*",
            "sec-fetch-site": "same-site",
        }
        raw = await self._send(url, params or {}, headers, is_html=False)
        return json.loads(raw)

    async def get_html(self, url: str, params: dict[str, Any] | None = None) -> str:
        raw = await self._send(url, params or {}, dict(PAGE_HEADERS), is_html=True)
        return raw.decode("utf-8", errors="replace")

    async def _send(self, url: str, params: dict[str, Any], headers: dict[str, str], is_html: bool) -> bytes:
        clean_params = {k: v for k, v in params.items() if v is not None}

        async with self._lock:
            now = time.monotonic()
            if (left := self._blocked_until - now) > 0:
                raise CodalRateLimitError(math.ceil(left))

            wait = self._last_request_ts + self.min_interval + random.uniform(0.15, 0.5) - now
            if wait > 0:
                await asyncio.sleep(wait)

            try:
                async with self._client.stream("GET", url, params=clean_params, headers=headers) as resp:
                    if resp.status_code == 429:
                        self._blocked_until = time.monotonic() + 90
                        raise CodalRateLimitError(90)

                    content = await resp.aread()
                    if is_html and b"Captcha.aspx/GetCaptchaImage" in content:
                        self._blocked_until = time.monotonic() + 120
                        raise CodalRateLimitError(120)

                    resp.raise_for_status()
                    return content
            finally:
                self._last_request_ts = time.monotonic()

    async def close(self):
        await self._client.aclose()