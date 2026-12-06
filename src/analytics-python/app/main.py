import asyncio
import os
import redis.asyncio as redis
from app.core.config import REDIS_URL
from app.ingestion.market_simulator import MarketSimulator
from app.stream_processor.processor import StreamProcessor
from app.codal.sync_worker import CodalSyncService

async def main():
    redis_client = redis.from_url(REDIS_URL, decode_responses=False)
    

    # تست اتصال به Redis قبل از شروع
    await redis_client.ping()
    print(f"✅ اتصال به Redis در آدرس {REDIS_URL} برقرار شد.")

    sql_conn = os.getenv("SQL_CONNECTION_STRING", "")
    simulator = MarketSimulator(redis_client)
    processor = StreamProcessor(redis_client)
    
    try:
        await asyncio.gather(
            simulator.run(),
            processor.run(),
            run_codal_scheduler(sql_conn),
        )
    finally:
        await redis_client.aclose()

async def run_codal_scheduler(sql_conn_str: str):
    if not sql_conn_str:
        return
    codal_service = CodalSyncService(sql_conn_str)
    try:
        while True:
            await codal_service.sync_all_symbols(max_reports_per_symbol=3)
            await asyncio.sleep(6 * 3600)  # بررسی مجدد هر 6 ساعت
    finally:
        await codal_service.http.close()    

if __name__ == "__main__":
    asyncio.run(main())