# src/analytics-python/app/stream_processor/processor.py
import msgpack
import redis.asyncio as redis
from app.core.config import STREAM_KEY, CONSUMER_GROUP, PUBSUB_CHANNEL, ORDERBOOK_CHANNEL   

class StreamProcessor:
    def __init__(self, redis_client: redis.Redis):
        self.redis = redis_client

    async def ensure_group(self):
        try:
            await self.redis.xgroup_create(STREAM_KEY, CONSUMER_GROUP, id="0", mkstream=True)
        except redis.ResponseError as e:
            if "BUSYGROUP" not in str(e):
                raise

    async def run(self):
        await self.ensure_group()
        print("⚡ پردازشگر استریم و انتشار باینری MessagePack فعال شد...")

        while True:
            entries = await self.redis.xreadgroup(
                groupname=CONSUMER_GROUP,
                consumername="analytics_worker_1",
                streams={STREAM_KEY: ">"},
                count=50,
                block=200,
            )

            if not entries:
                continue

            for _, messages in entries:
                pipe = self.redis.pipeline()

                for msg_id, raw_data in messages:
                    isin = raw_data[b"isin"].decode("utf-8")
                    price = float(raw_data[b"price"])
                    volume = int(raw_data[b"volume"])
                    buy_vol = float(raw_data[b"buy_vol"])
                    sell_vol = float(raw_data[b"sell_vol"])
                    ts = int(raw_data[b"ts"])

                    # محاسبه نسبت قدرت خریدار به فروشنده
                    buyer_power = round(buy_vol / max(sell_vol, 1.0), 2)

                    # 1. آپدیت Redis Hash برای پاسخ‌گویی به REST API (GetSymbolDetails / GetWatchlist)
                    hash_key = f"symbol:live:{isin}"
                    pipe.hset(hash_key, mapping={
                        "price": price,
                        "volume": volume,
                        "buyer_power": buyer_power,
                        "ts": ts,
                    })

                    # 2. بسته‌بندی باینری دقیقاً منطبق با MarketTickDto در C# [Key(0..4)]
                    # [Isin (string), LastPrice (double), Volume (long), BuyerPower (float), Timestamp (long)]
                    binary_array = [isin, price, volume, buyer_power, ts]
                    packed_bytes = msgpack.packb(binary_array, use_bin_type=True)

                    # 3. انتشار روی کانال Pub/Sub برای تحویل فوری به ASP.NET Core SignalR
                    pipe.publish(PUBSUB_CHANNEL, packed_bytes)

                    # 4. تایید پردازش پیام در Stream
                    pipe.xack(STREAM_KEY, CONSUMER_GROUP, msg_id)

                await pipe.execute()

    async def publish_order_book(
        r: redis.Redis,
        isin: str,
        bids: list[list[int | float]], # [[count, volume, price], ...] حداکثر 5 ردیف
        asks: list[list[int | float]]  # [[count, volume, price], ...] حداکثر 5 ردیف
    ):
        pipe = r.pipeline()

        # تضمین حداکثر 5 ردیف برتر
        top_bids = bids[:5]
        top_asks = asks[:5]

        # بسته‌بندی باینری منطبق با OrderBookDto در C#
        payload_array = [isin, top_bids, top_asks]
        packed_bytes = msgpack.packb(payload_array, use_bin_type=True)

        # 1. ذخیره در Redis Hash برای پاسخ‌گویی به درخواست اولیه صفحه نماد
        pipe.hset(f"symbol:orderbook:{isin}", "data", packed_bytes)

        # 2. انتشار زنده روی کانال اختصاصی Order Book
        pipe.publish(ORDERBOOK_CHANNEL, packed_bytes)

        await pipe.execute()