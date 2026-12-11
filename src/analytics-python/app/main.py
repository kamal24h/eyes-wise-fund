# src/analytics-python/app/main.py
import asyncio
import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime, time, timezone, timedelta
from typing import Optional

import pyodbc
import redis.asyncio as redis
from fastapi import FastAPI, BackgroundTasks, HTTPException

from app.tsetmc.symbol_sync import TsetmcSymbolSynchronizer
from app.tsetmc.live_market_poller import TsetmcLiveMarketPoller
from app.codal.sync_worker import CodalSyncService
from app.api.fundamentals import router as fundamentals_router
 
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("AnalyticsOrchestrator")

# تنظیمات اتصال از متغیرهای محیطی Docker
SQL_CONN_STR = os.getenv(
    "SQL_CONNECTION_STRING",
    "DRIVER={ODBC Driver 18 for SQL Server};Server=(localdb)\\MSSQLLocalDB;Database=EyesWiseDb;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=true;",
)
REDIS_URL = os.getenv("REDIS_URL", "redis://redis:6379/0")

# منطقه زمانی رسمی تهران (UTC+3:30)
TEHRAN_TZ = timezone(timedelta(hours=3, minutes=30))

# وضعیت سراسری سرویس برای مانیتورینگ
service_state = {
    "last_symbol_sync": None,
    "last_codal_sync": None,
    "active_symbols_count": 0,
    "is_market_open": False,
    "sync_in_progress": False,
}


def is_tehran_market_hours() -> bool:
    """بررسی باز بودن بازار بورس تهران (شنبه=5 تا چهارشنبه=2 در تقویم پایتون، ساعت 08:45 تا 12:40)"""
    now = datetime.now(TEHRAN_TZ)
    # در پایتون: دوشنبه=0 ... جمعه=4، شنبه=5، یکشنبه=6
    # روزهای کاری بورس ایران: شنبه (5)، یکشنبه (6)، دوشنبه (0)، سه‌شنبه (1)، چهارشنبه (2)
    if now.weekday() in (3, 4):  # پنج‌شنبه و جمعه
        return False

    current_time = now.time()
    return time(8, 45) <= current_time <= time(12, 40)


def load_active_ins_to_isin_map() -> dict[str, str]:
    """خواندن نگاشت InsCode -> Isin از SQL Server برای تطبیق سریع در استریم زنده"""
    mapping: dict[str, str] = {}
    try:
        with pyodbc.connect(SQL_CONN_STR) as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT InsCode, Isin FROM [Market].[Symbols] WHERE IsActive = 1 AND InsCode IS NOT NULL"
            )
            for row in cursor.fetchall():
                if row.InsCode and row.Isin:
                    mapping[str(row.InsCode).strip()] = str(row.Isin).strip()
    except Exception as e:
        logger.error(f"خطا در بارگذاری نگاشت InsCode به Isin از SQL Server: {e}")
    return mapping


class AnalyticsOrchestrator:
    def __init__(self, redis_client: redis.Redis):
        self.redis = redis_client
        self.symbol_syncer = TsetmcSymbolSynchronizer(SQL_CONN_STR)
        self.codal_syncer = CodalSyncService(SQL_CONN_STR)
        self.ins_to_isin: dict[str, str] = {}
        self.live_poller = TsetmcLiveMarketPoller(self.redis, self.ins_to_isin)
        self._db_lock = asyncio.Lock()

    async def run_symbol_sync(self, fetch_details: bool = True):
        """همگام‌سازی لیست نمادها با TSETMC و به‌روزرسانی حافظه Poller"""
        async with self._db_lock:
            service_state["sync_in_progress"] = True
            try:
                logger.info("شروع همگام‌سازی نمادها از TSETMC...")
                await self.symbol_syncer.sync_all_symbols(fetch_details=fetch_details)

                # به‌روزرسانی دیکشنری زنده در حافظه بدون نیاز به ری‌استارت Poller
                updated_map = await asyncio.to_thread(load_active_ins_to_isin_map)
                self.ins_to_isin.clear()
                self.ins_to_isin.update(updated_map)

                service_state["active_symbols_count"] = len(self.ins_to_isin)
                service_state["last_symbol_sync"] = datetime.now(TEHRAN_TZ).isoformat()
                logger.info(f"نگاشت زنده با {len(self.ins_to_isin)} نماد فعال به‌روز شد.")
            except Exception as e:
                logger.error(f"خطا در فرآیند همگام‌سازی نمادها: {e}")
            finally:
                service_state["sync_in_progress"] = False

    async def run_codal_sync(self, limit_symbols: Optional[int] = None):
        """دریافت گزارشات مالی از کدال برای نمادهای فعال"""
        async with self._db_lock:
            service_state["sync_in_progress"] = True
            try:
                logger.info("شروع همگام‌سازی صورت‌های مالی از کدال...")
                await self.codal_syncer.sync_all_active_symbols(limit=limit_symbols)
                service_state["last_codal_sync"] = datetime.now(TEHRAN_TZ).isoformat()
                logger.info("همگام‌سازی گزارشات کدال با موفقیت به پایان رسید.")
            except Exception as e:
                logger.error(f"خطا در همگام‌سازی گزارشات کدال: {e}")
            finally:
                service_state["sync_in_progress"] = False

    async def symbol_scheduler_loop(self):
        """اجرای اولیه هنگام بالا آمدن سرویس و تکرار هر ۲۴ ساعت"""
        # بارگذاری سریع از دیتابیس قبل از شروع درخواست‌های شبکه
        initial_map = await asyncio.to_thread(load_active_ins_to_isin_map)
        self.ins_to_isin.update(initial_map)
        service_state["active_symbols_count"] = len(self.ins_to_isin)

        while True:
            await self.run_symbol_sync(fetch_details=True)
            await asyncio.sleep(24 * 3600)

    async def live_market_loop(self):
        """حلقه دریافت زنده معاملات و صف‌ها با نرخ تطبیقی بر اساس ساعت بازار"""
        import httpx
        from app.tsetmc.live_market_poller import HEADERS

        # چند ثانیه صبر برای بارگذاری اولیه نگاشت نمادها
        await asyncio.sleep(3)

        async with httpx.AsyncClient(headers=HEADERS, timeout=15.0) as client:
            while True:
                market_open = is_tehran_market_hours()
                service_state["is_market_open"] = market_open

                if self.ins_to_isin:
                    try:
                        await self.live_poller.poll_once(client)
                    except Exception as e:
                        logger.error(f"خطا در دریافت اطلاعات زنده TSETMC: {e}")

                # در ساعات بازار هر 4 ثانیه، در غیر ساعات بازار هر 60 ثانیه یک‌بار (برای دریافت تعدیل‌های پس از بازار)
                await asyncio.sleep(4.0 if market_open else 60.0)

    async def codal_scheduler_loop(self):
        """اجرای همگام‌سازی کدال با تاخیر اولیه (جهت تکمیل لیست نمادها) و تکرار هر ۶ ساعت"""
        await asyncio.sleep(45)
        while True:
            # برای جلوگیری از فشار هم‌زمان، در اوج معاملات اجرا نشود
            if not is_tehran_market_hours():
                await self.run_codal_sync()
            else:
                logger.info("بازار باز است؛ همگام‌سازی سنگین کدال به پس از پایان معاملات موکول شد.")
            await asyncio.sleep(6 * 3600)


orchestrator: Optional[AnalyticsOrchestrator] = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global orchestrator
    redis_client = redis.from_url(REDIS_URL, decode_responses=False)
    orchestrator = AnalyticsOrchestrator(redis_client)

    # راه‌اندازی هم‌زمان هر سه حلقه پس‌زمینه
    tasks = [
        asyncio.create_task(orchestrator.symbol_scheduler_loop(), name="symbol-sync-loop"),
        asyncio.create_task(orchestrator.live_market_loop(), name="tsetmc-live-loop"),
        asyncio.create_task(orchestrator.codal_scheduler_loop(), name="codal-sync-loop"),
    ]
    logger.info("سرویس EyesWise Analytics با ۳ موتور هم‌زمان (نمادها، استریم زنده و کدال) فعال شد.")

    try:
        yield
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        await redis_client.aclose()
        logger.info("تمامی تسک‌های پس‌زمینه و اتصالات Redis با ایمنی بسته شدند.")


app = FastAPI(
    title="EyesWiseFund Analytics & Data Ingestion Engine",
    version="2.0.0",
    lifespan=lifespan,
)

app.include_router(fundamentals_router)

@app.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "tehran_time": datetime.now(TEHRAN_TZ).isoformat(),
        **service_state,
    }


@app.post("/sync/symbols")
async def trigger_symbol_sync(background_tasks: BackgroundTasks, fetch_details: bool = True):
    if not orchestrator:
        raise HTTPException(status_code=503, detail="Orchestrator not initialized")
    if service_state["sync_in_progress"]:
        raise HTTPException(status_code=409, detail="یک عملیات همگام‌سازی در حال اجرا است.")

    background_tasks.add_task(orchestrator.run_symbol_sync, fetch_details)
    return {"message": "همگام‌سازی نمادها از TSETMC در پس‌زمینه آغاز شد."}


@app.post("/sync/codal")
async def trigger_codal_sync(background_tasks: BackgroundTasks, limit: Optional[int] = None):
    if not orchestrator:
        raise HTTPException(status_code=503, detail="Orchestrator not initialized")
    if service_state["sync_in_progress"]:
        raise HTTPException(status_code=409, detail="یک عملیات همگام‌سازی در حال اجرا است.")

    background_tasks.add_task(orchestrator.run_codal_sync, limit)
    return {"message": "دریافت گزارشات مالی از کدال در پس‌زمینه آغاز شد."}