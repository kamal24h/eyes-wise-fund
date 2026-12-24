# src/analytics-python/app/tsetmc/live_market_poller.py
import asyncio
import logging
import time

import httpx
import msgpack
import redis.asyncio as redis

logger = logging.getLogger("TsetmcLivePoller")

MARKET_WATCH_URL = "https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch?market=0&industrialGroup=&paperTypes%5B0%5D=1&paperTypes%5B1%5D=2&paperTypes%5B2%5D=3&paperTypes%5B3%5D=4&paperTypes%5B4%5D=5&paperTypes%5B5%5D=6&paperTypes%5B6%5D=7&paperTypes%5B7%5D=8&paperTypes%5B8%5D=9&showTraded=false&withBestLimits=true&hEven=0&RefID=0"
CLIENT_TYPE_ALL_URL = "https://cdn.tsetmc.com/api/ClientType/GetClientTypeAll"

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Accept": "application/json",
    "Referer": "https://www.tsetmc.com/",
}


class TsetmcLiveMarketPoller:
    def __init__(self, redis_client: redis.Redis, active_ins_to_isin: dict[str, str]):
        self.redis = redis_client
        self.ins_to_isin = active_ins_to_isin

    async def _fetch_client_data(self, client: httpx.AsyncClient) -> tuple[dict[str, float], dict[str, int]]:
        try:
            resp = await client.get(CLIENT_TYPE_ALL_URL)
            resp.raise_for_status()
            payload = resp.json()
            rows = payload if isinstance(payload, list) else (payload.get('clientTypeAllDto') or payload.get('clientTypeAll') or [])
        except Exception as e:
            logger.warning(f"دریافت ClientTypeAll ناموفق بود: {e}")
            return {}, {}

        volumes: dict[str, int] = {}
        buyer_powers: dict[str, float] = {}
        for item in rows:
            if not isinstance(item, dict):
                continue
            row = {k.lower().replace('_', ''): v for k, v in item.items()}
            ins_code = str(row.get('inscode') or '').strip()
            # Use only complete, reconciled totals when MarketWatch omits volume.
            try:
                buys = int(row['buyivolume']) + int(row['buynvolume'])
                sells = int(row['sellivolume']) + int(row['sellnvolume'])
                if buys == sells and buys >= 0:
                    volumes[ins_code] = buys
            except (KeyError, ValueError, TypeError, OverflowError):
                pass
            try:
                b_vol, b_cnt = int(row['buyivolume']), int(row['buycounti'])
                s_vol, s_cnt = int(row['sellivolume']), int(row['sellcounti'])
            except (KeyError, ValueError, TypeError, OverflowError):
                continue

            if b_cnt > 0 and s_cnt > 0 and s_vol > 0:
                avg_buy = b_vol / b_cnt
                avg_sell = s_vol / s_cnt
                buyer_powers[ins_code] = round(avg_buy / avg_sell, 2)
        return buyer_powers, volumes

    async def _fetch_marketwatch(self, client: httpx.AsyncClient) -> list[dict]:
        try:
            resp = await client.get(MARKET_WATCH_URL)
            resp.raise_for_status()
            return resp.json().get("marketwatch") or []
        except Exception as e:
            logger.warning(f"دریافت MarketWatch ناموفق بود: {e}")
            return []

    async def poll_once(self, client: httpx.AsyncClient):
        # دو درخواست موازی، ولی مستقل: خطای یکی کل poll را از بین نمی‌برد
        (buyer_powers, volumes), mw_rows = await asyncio.gather(
            self._fetch_client_data(client),
            self._fetch_marketwatch(client),
        )
        if not mw_rows:
            return

        now_ms = int(time.time() * 1000)
        pipe = self.redis.pipeline()
        updated_count = 0
        positive_volume = 0

        active_isins = set(self.ins_to_isin.values())
        for row in mw_rows:
            ins_code = str(row.get('insCode') or '').strip()
            market_id = str(row.get('insID') or '').strip()
            isin = market_id if market_id in active_isins else self.ins_to_isin.get(ins_code)
            if not isin:
                continue

            try:
                last_price = float(row.get('pdv') or row.get('pDrCotVal') or 0)
                raw_volume = row.get('qtj')
                if raw_volume in (None, ''):
                    raw_volume = row.get('qTotTran5J', row.get('qTotTran5j'))
                if raw_volume in (None, ''):
                    raw_volume = volumes.get(ins_code)
                volume = int(float(raw_volume))
            except (ValueError, TypeError, OverflowError):
                continue
            # Negative power denotes missing client data, never a neutral ratio.
            b_power = buyer_powers.get(ins_code, -1.0)

            # الف) بسته‌بندی MarketTickDto برای pub/sub و استریم
            tick_bytes = msgpack.packb([isin, last_price, volume, b_power, now_ms], use_bin_type=True)
            pipe.publish("market:updates", tick_bytes)
            pipe.xadd("stream:market:ticks", {"payload": tick_bytes}, maxlen=100_000, approximate=True)

            # ب) هش live با هر دو فرمت: فیلدهای تخت (برای REST API) + data (برای مصرف‌کننده باینری)
            pipe.hset(
                f"symbol:live:{isin}",
                mapping={
                    "data": tick_bytes,
                    "lastPrice": str(last_price),
                    "price": str(last_price),
                    "volume": str(volume),
                    "buyerPower": str(b_power),
                    "ts": str(now_ms),
                },
            )

            # ج) OrderBookDto
            limits = row.get("blDs") or []
            bids = sorted(
                [
                    [int(l.get("zmd") or 0), int(l.get("qmd") or 0), float(l.get("pmd") or 0)]
                    for l in limits if float(l.get("pmd") or 0) > 0
                ],
                key=lambda x: -x[2],  # نزولی بر اساس قیمت
            )[:5]
            asks = sorted(
                [
                    [int(l.get("zmo") or 0), int(l.get("qmo") or 0), float(l.get("pmo") or 0)]
                    for l in limits if float(l.get("pmo") or 0) > 0
                ],
                key=lambda x: x[2],  # صعودی
            )[:5]
            

            ob_bytes = msgpack.packb([isin, bids, asks], use_bin_type=True)
            pipe.hset(f"symbol:orderbook:{isin}", "data", ob_bytes)
            pipe.publish("market:orderbook", ob_bytes)
            positive_volume += int(volume > 0)
            updated_count += 1

        if updated_count > 0:
            await pipe.execute()
            logger.info('MarketWatch updated=%d rows=%d positiveVolume=%d buyerPower=%d',
                        updated_count, len(mw_rows), positive_volume, len(buyer_powers))

    async def run(self, interval_seconds: float = 4.0):
        async with httpx.AsyncClient(headers=HEADERS, timeout=15.0) as client:
            while True:
                try:
                    await self.poll_once(client)
                except Exception as e:
                    logger.error(f"خطا در دریافت اطلاعات زنده از TSETMC: {e}")
                await asyncio.sleep(interval_seconds)