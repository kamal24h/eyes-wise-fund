# src/analytics-python/app/ingestion/market_simulator.py
import asyncio
import random
import time
import redis.asyncio as redis
from app.core.config import SEED_SYMBOLS, STREAM_KEY

class MarketSimulator:
    def __init__(self, redis_client: redis.Redis):
        self.redis = redis_client
        # نگهداری وضعیت فعلی هر نماد در حافظه
        self.state = {
            s.isin: {
                "price": s.base_price,
                "min_limit": round(s.base_price * 0.95), # کف مجاز (-5%)
                "max_limit": round(s.base_price * 1.05), # سقف مجاز (+5%)
                "volume": s.base_volume,
                "buy_vol": s.base_volume * 0.55,
                "sell_vol": s.base_volume * 0.45,
            }
            for s in SEED_SYMBOLS
        }

    async def run(self):
        print("🚀 شبیه‌ساز بازار EyesWiseFund آغاز به کار کرد...")
        while True:
            pipe = self.redis.pipeline()
            now_ms = int(time.time() * 1000)

            # در هر تیک، 2 تا 4 نماد به صورت تصادفی معامله می‌شوند
            active_symbols = random.sample(SEED_SYMBOLS, k=random.randint(2, 4))

            for sym in active_symbols:
                curr = self.state[sym.isin]

                # نوسان جزئی بین -0.4% تا +0.4% در هر معامله
                step_pct = random.uniform(-0.004, 0.004)
                new_price = round(curr["price"] * (1 + step_pct))

                # اعمال دامنه نوسان مجاز بورس (+5% / -5%)
                new_price = max(curr["min_limit"], min(curr["max_limit"], new_price))
                curr["price"] = float(new_price)

                # افزایش حجم معاملات و تفکیک حجم خریدار/فروشنده حقیقی
                trade_vol = random.randint(5_000, 150_000)
                curr["volume"] += trade_vol

                if step_pct >= 0:
                    curr["buy_vol"] += trade_vol * random.uniform(0.6, 0.85)
                    curr["sell_vol"] += trade_vol * random.uniform(0.15, 0.4)
                else:
                    curr["buy_vol"] += trade_vol * random.uniform(0.15, 0.4)
                    curr["sell_vol"] += trade_vol * random.uniform(0.6, 0.85)

                tick_payload = {
                    "isin": sym.isin,
                    "price": str(curr["price"]),
                    "volume": str(curr["volume"]),
                    "buy_vol": str(round(curr["buy_vol"])),
                    "sell_vol": str(round(curr["sell_vol"])),
                    "ts": str(now_ms),
                }

                # ثبت در Redis Stream با حفظ حداکثر 100 هزار پیام اخیر
                pipe.xadd(STREAM_KEY, tick_payload, maxlen=100_000, approximate=True)

            await pipe.execute()
            await asyncio.sleep(0.25) # هر 250 میلی‌ثانیه