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
        # نگاشت InsCode -> Isin برای تطبیق با کلیدهای Redis و SignalR
        self.ins_to_isin = active_ins_to_isin

    async def poll_once(self, client: httpx.AsyncClient):
        mw_task = client.get(MARKET_WATCH_URL)
        ct_task = client.get(CLIENT_TYPE_ALL_URL)
        mw_resp, ct_resp = await asyncio.gather(mw_task, ct_task)

        mw_resp.raise_for_status()
        ct_resp.raise_for_status()

        # 1. ساخت دیکشنری قدرت خریدار حقیقی بر اساس insCode
        buyer_powers: dict[str, float] = {}
        for row in ct_resp.json().get("clientTypeAllDto") or []:
            ins_code = str(row.get("insCode") or "")
            b_vol, b_cnt = int(row.get("buy_I_Volume") or 0), int(row.get("buy_CountI") or 0)
            s_vol, s_cnt = int(row.get("sell_I_Volume") or 0), int(row.get("sell_CountI") or 0)

            if b_cnt > 0 and s_cnt > 0 and s_vol > 0:
                avg_buy = b_vol / b_cnt
                avg_sell = s_vol / s_cnt
                buyer_powers[ins_code] = round(avg_buy / avg_sell, 2)
            else:
                buyer_powers[ins_code] = 1.0

        # 2. استخراج قیمت‌ها و 5 مظنه خرید/فروش و ارسال باینری به Redis
        now_ms = int(time.time() * 1000)
        pipe = self.redis.pipeline()
        updated_count = 0

        for row in mw_resp.json().get("marketwatch") or []:
            ins_code = str(row.get("insCode") or "")
            isin = self.ins_to_isin.get(ins_code)
            if not isin:
                continue

            last_price = float(row.get("pdv") or row.get("pDrCotVal") or 0)
            volume = int(row.get("qtj") or row.get("qTotTran5J") or 0)
            b_power = buyer_powers.get(ins_code, 1.0)

            # الف) بسته‌بندی MarketTickDto: [Isin, LastPrice, Volume, BuyerPower, Timestamp]
            tick_bytes = msgpack.packb([isin, last_price, volume, b_power, now_ms], use_bin_type=True)
            pipe.hset(f"symbol:live:{isin}", "data", tick_bytes)
            pipe.publish("market:updates", tick_bytes)
            pipe.xadd("stream:market:ticks", {"payload": tick_bytes}, maxlen=100_000, approximate=True)

            # ب) بسته‌بندی OrderBookDto (5 مظنه خرید و فروش)
            limits = sorted(row.get("bl") or [], key=lambda x: int(x.get("number") or 0))
            bids = [
                [int(l.get("zOrdMeDem") or 0), int(l.get("qTitMeDem") or 0), float(l.get("pMeDem") or 0)]
                for l in limits if int(l.get("pMeDem") or 0) > 0
            ][:5]
            asks = [
                [int(l.get("zOrdMeOf") or 0), int(l.get("qTitMeOf") or 0), float(l.get("pMeOf") or 0)]
                for l in limits if int(l.get("pMeOf") or 0) > 0
            ][:5]

            ob_bytes = msgpack.packb([isin, bids, asks], use_bin_type=True)
            pipe.hset(f"symbol:orderbook:{isin}", "data", ob_bytes)
            pipe.publish("market:orderbook", ob_bytes)
            updated_count += 1

        if updated_count > 0:
            await pipe.execute()
            logger.info(f"داده زنده {updated_count} نماد از TSETMC دریافت و در Redis منتشر شد.")

    async def run(self, interval_seconds: float = 4.0):
        async with httpx.AsyncClient(headers=HEADERS, timeout=15.0) as client:
            while True:
                try:
                    await self.poll_once(client)
                except Exception as e:
                    logger.error(f"خطا در دریافت اطلاعات زنده از TSETMC: {e}")
                await asyncio.sleep(interval_seconds)