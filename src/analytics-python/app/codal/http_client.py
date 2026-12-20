import asyncio
import json
import logging
import math
import os
# from curl_cffi.requests import AsyncSession
import time
from email.utils import parsedate_to_datetime

import httpx
from lxml import etree

logger = logging.getLogger('CodalHttp')

SEARCH_BASE = 'https://search.codal.ir/api/search'
WWW_BASE = 'https://codal.ir'

# ⚠️ حیاتی: کدال به User-Agent پیش‌فرض python-httpx/... پاسخ نمی‌دهد (ReadTimeout)
BROWSER_UA = (
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) '
    'AppleWebKit/537.36 (KHTML, like Gecko) '
    'Chrome/131.0.0.0 Safari/537.36'
)


class CodalRateLimitError(Exception):
    def __init__(self, wait_seconds):
        self.wait_seconds = wait_seconds
        super().__init__(f'Codal cooldown: {wait_seconds}s')


def boolean(value):
    if value is None or value == '':
        return False
    flag = str(value).strip().lower()
    if flag not in ('true', 'false', '1', '0'):
        raise ValueError('Invalid Codal boolean')
    return flag in ('true', '1')


def parse_search(raw: bytes):
    if raw.decode('utf-8-sig', errors='replace').lstrip().startswith('<'):
        root = etree.fromstring(raw, etree.XMLParser(resolve_entities=False, no_network=True))
        if root.getroottree().docinfo.doctype or etree.QName(root).localname != 'SearchReportListDto':
            raise ValueError('Unexpected Codal XML/HTML')

        def unpack(node):
            if len(node) == 0:
                return (node.text or '').strip()
            return {etree.QName(c).localname: unpack(c) for c in node if isinstance(c.tag, str)}

        data = {etree.QName(c).localname: unpack(c) for c in root if isinstance(c.tag, str)}
        letters = root.find('{*}Letters')
        if letters is not None:
            data['Letters'] = [unpack(n) for n in letters.findall('{*}CodalLetterHeaderDto')]
    else:
        data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError('Expected search response')
    if boolean(data.get('IsAttacker')):
        raise CodalRateLimitError(120)
    if not isinstance(data.get('Letters'), list):
        raise ValueError('Missing Letters')
    for key in ('Page', 'Total'):
        if key in data:
            data[key] = int(data[key])
    for item in data['Letters']:
        if not isinstance(item, dict):
            raise ValueError('Invalid letter')
        for key in ('HasHtml', 'HasAttachment', 'HasXbrl', 'IsEstimate'):
            if key in item:
                item[key] = boolean(item[key])
    data['IsAttacker'] = False
    return data


def retry_after(value, default):
    if value:
        v = str(value).strip()
        if v.isdigit():
            return max(1, int(v))
        try:
            return max(1, math.ceil(parsedate_to_datetime(v).timestamp() - time.time()))
        except (ValueError, TypeError, OverflowError):
            pass
    return default


def _is_codal_host(host: str | None) -> bool:
    """پذیرش codal.ir و همه‌ی زیر‌دامنه‌های آن."""
    if not host:
        return False
    host = host.lower()
    return host == 'codal.ir' or host.endswith('.codal.ir')

# class CodalHttpClient:
#     def __init__(self, min_interval=2.2):
#         self._client = AsyncSession(
#             impersonate="chrome",
#             timeout=httpx.Timeout(30, connect=10),
#         )

class CodalHttpClient:
    def __init__(self, min_interval=8.0):
        self.min_interval = min_interval
        self._lock = asyncio.Lock()
        self._next = self._blocked_until = 0.0

        proxy_url = os.getenv('CODAL_PROXY') or os.getenv('HTTPS_PROXY')
        if proxy_url:
            logger.info('CodalHttp using proxy: %s', proxy_url)

        self._client = httpx.AsyncClient(
            timeout=httpx.Timeout(connect=15, read=60, write=30, pool=15),
            trust_env=False,
            http2=False,
            follow_redirects=False,
            verify=True,
            headers={
                'User-Agent': BROWSER_UA,  # ⚠️ بدون این، کدال ReadTimeout می‌دهد
                'Accept-Language': 'fa-IR,fa;q=0.9,en;q=0.8',
            },
            proxy=proxy_url,
        )

    def is_blocked(self):
        left = max(0, math.ceil(self._blocked_until - time.monotonic()))
        return left > 0, left

    async def get_json(self, url, params=None):
        return await self._send(url, params, False)

    async def get_html(self, url, params=None):
        return await self._send(url, params, True)

    async def _send(self, url, params, html):
        headers = {
            'Referer': WWW_BASE + '/',
            'Accept': '*/*',
        }
        target = httpx.URL(url).copy_merge_params({k: v for k, v in (params or {}).items() if v is not None})

        async with self._lock:
            blocked, left = self.is_blocked()
            if blocked:
                logger.warning('Codal blocked: waiting %ds more; request %s skipped', left, target)
                raise CodalRateLimitError(left)

            for attempt in range(5):
                if target.scheme != 'https' or not _is_codal_host(target.host):
                    raise ValueError(f'Unexpected Codal host: {target.host}')

                await asyncio.sleep(max(0, self._next - time.monotonic()))
                delay = self.min_interval

                logger.info('Codal HTTP request: GET %s (attempt %d)', target, attempt + 1)
                t0 = time.monotonic()
                try:
                    resp = await self._client.get(target, headers=headers)
                    elapsed = time.monotonic() - t0
                    logger.info(
                        'Codal HTTP response: status=%d len=%d elapsed=%.2fs for %s',
                        resp.status_code, len(resp.content), elapsed, target,
                    )

                    # پاک کردن cookie پس از هر درخواست (جلوگیری از cookie سمی)
                    self._client.cookies.clear()

                    if resp.is_redirect and resp.next_request and attempt < 4:
                        logger.info('Codal redirect: %s -> %s', target, resp.next_request.url)
                        target = resp.next_request.url
                        continue

                    if resp.status_code == 429 or b'Captcha.aspx/GetCaptchaImage' in resp.content:
                        wait = retry_after(resp.headers.get('Retry-After'), 120)
                        logger.warning('Codal rate limit hit (status=%d), blocking for %ds', resp.status_code, wait)
                        raise CodalRateLimitError(wait)

                    if resp.status_code in (502, 503, 504) and attempt < 2:
                        delay = max(delay, retry_after(resp.headers.get('Retry-After'), 3 * 2**attempt))
                        logger.warning('Codal %d: retry in %ds', resp.status_code, delay)
                        if delay > 30:
                            raise CodalRateLimitError(delay)
                        continue

                    resp.raise_for_status()

                    if html:
                        return resp.content.decode('utf-8-sig')
                    return parse_search(resp.content)

                except CodalRateLimitError as exc:
                    self._blocked_until = time.monotonic() + exc.wait_seconds
                    delay = max(delay, exc.wait_seconds)
                    logger.warning('CodalRateLimitError: blocking for %ds', exc.wait_seconds)
                    raise

                except httpx.TimeoutException as exc:
                    elapsed = time.monotonic() - t0
                    logger.warning(
                        'Codal timeout (attempt %d) after %.2fs: %s: %s',
                        attempt + 1, elapsed, type(exc).__name__, exc,
                    )
                    if attempt >= 2:
                        raise
                    delay = max(delay, 5 * 2**attempt)

                except httpx.TransportError as exc:
                    elapsed = time.monotonic() - t0
                    logger.warning(
                        'Codal transport error (attempt %d) after %.2fs: %s: %s',
                        attempt + 1, elapsed, type(exc).__name__, exc,
                    )
                    if attempt >= 2:
                        raise
                    delay = max(delay, 5 * 2**attempt)

                except ValueError as exc:
                    logger.error('Codal unexpected response: %s', exc)
                    raise

                finally:
                    self._next = time.monotonic() + delay

    async def close(self):
        await self._client.aclose()