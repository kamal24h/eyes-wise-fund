import asyncio
import redis.asyncio as redis
from app.core.config import REDIS_URL
from app.ingestion.market_simulator import MarketSimulator
from app.stream_processor.processor import StreamProcessor

async def main():
    redis_client = redis.from_url(REDIS_URL, decode_responses=False)

    # تست اتصال به Redis قبل از شروع
    await redis_client.ping()
    print(f"✅ اتصال به Redis در آدرس {REDIS_URL} برقرار شد.")

    simulator = MarketSimulator(redis_client)
    processor = StreamProcessor(redis_client)

    try:
        await asyncio.gather(
            simulator.run(),
            processor.run(),
        )
    finally:
        await redis_client.aclose()

if __name__ == "__main__":
    asyncio.run(main())