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
from app.ime import scheduler as ime_scheduler
from app.codal.sync_worker import CodalSyncService
from app.codal.monthly_sync import MonthlyActivitySync
from app.api.fundamentals import router as fundamentals_router

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("AnalyticsOrchestrator")

# SQL_CONN_STR = os.getenv(
#     "SQL_CONNECTION_STRING",
#     "DRIVER={ODBC Driver 18 for SQL Server};Server=sqlserver,1433;Database=EyesWiseFund; User Id=sa; Password=EyesWise_Operation@123!; TrustServerCertificate=true;",
# )
SQL_CONN_STR = os.getenv(
    "SQL_CONNECTION_STRING",
    "DRIVER={ODBC Driver 18 for SQL Server};Server=sqlserver,1433;Database=EyesWiseFund;"
    "User Id=sa;Password=EyesWise_Operation@123!;TrustServerCertificate=true;",
)
if "CHANGE_ME" in SQL_CONN_STR:
    logger.warning("SQL_CONNECTION_STRING defaults are in use — set the real password via env!")



REDIS_URL = os.getenv("REDIS_URL", "redis://redis:6379/0")

# منطقه زمانی رسمی تهران (UTC+3:30)
TEHRAN_TZ = timezone(timedelta(hours=3, minutes=30))

service_state = {
    "last_symbol_sync": None,
    "last_codal_sync": None,
    "active_symbols_count": 0,
    "is_market_open": False,
    "symbol_sync_in_progress": False,
    "codal_sync_in_progress": False,
}


def is_tehran_market_hours() -> bool:
    """
    بازار بورس تهران: شنبه تا چهارشنبه (پایتون: 5, 6, 0, 1, 2) ساعت 08:45 تا 12:40.
    پنجشنبه (3) بازار باز است تا 12:30 اما چون بازه‌ی اصلی معاملات در همان 8:45-12:30 است،
    برای هماهنگی بیشتر با ساعات رسمی، 8:45-12:30 در نظر گرفته می‌شود.
    جمعه (4) تعطیل است.
    """
    now = datetime.now(TEHRAN_TZ)
    if now.weekday() == 4:  # جمعه
        return False

    current_time = now.time()
    end = time(12, 30) if now.weekday() == 3 else time(12, 40)  # پنجشنبه کمی زودتر
    return time(8, 45) <= current_time <= end


def load_active_ins_to_isin_map() -> dict[str, str]:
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
        # یک نمونه singleton از سرویس کدال؛ در lifespan بسته می‌شود
        self.codal_syncer = CodalSyncService(SQL_CONN_STR)
        self.monthly_syncer = MonthlyActivitySync(SQL_CONN_STR, self.codal_syncer.http)
        self.ins_to_isin: dict[str, str] = {}
        self.live_poller = TsetmcLiveMarketPoller(self.redis, self.ins_to_isin)
        self._symbol_lock = asyncio.Lock()
        self._codal_lock = asyncio.Lock()

    async def run_symbol_sync(self, fetch_details: bool = True):
        async with self._symbol_lock:
            service_state["symbol_sync_in_progress"] = True
            try:
                logger.info("شروع همگام‌سازی نمادها از TSETMC...")
                await self.symbol_syncer.sync_all_symbols(fetch_details=fetch_details)

                updated_map = await asyncio.to_thread(load_active_ins_to_isin_map)
                # reassign به‌جای clear/update برای جلوگیری از خواندن نیمه‌کاره
                self.ins_to_isin = updated_map
                self.live_poller.ins_to_isin = updated_map

                service_state["active_symbols_count"] = len(self.ins_to_isin)
                service_state["last_symbol_sync"] = datetime.now(TEHRAN_TZ).isoformat()
                logger.info(f"نگاشت زنده با {len(self.ins_to_isin)} نماد فعال به‌روز شد.")
            except Exception as e:
                logger.error(f"خطا در فرآیند همگام‌سازی نمادها: {e}")
            finally:
                service_state["symbol_sync_in_progress"] = False

    async def run_codal_sync(self, limit_symbols: Optional[int] = None):
        async with self._codal_lock:
            service_state["codal_sync_in_progress"] = True
            try:
                logger.info("شروع همگام‌سازی صورت‌های مالی از کدال...")
                await self.codal_syncer.sync_all_active_symbols(limit=limit_symbols)
                service_state["last_codal_sync"] = datetime.now(TEHRAN_TZ).isoformat()
                logger.info("همگام‌سازی گزارشات کدال با موفقیت به پایان رسید.")
            except Exception as e:
                logger.error(f"خطا در همگام‌سازی گزارشات کدال: {e}")
            finally:
                service_state["codal_sync_in_progress"] = False

    async def symbol_scheduler_loop(self):
        initial_map = await asyncio.to_thread(load_active_ins_to_isin_map)
        self.ins_to_isin = initial_map
        self.live_poller.ins_to_isin = initial_map
        service_state["active_symbols_count"] = len(self.ins_to_isin)

        while True:
            await self.run_symbol_sync(fetch_details=True)
            await asyncio.sleep(24 * 3600)

    async def live_market_loop(self):
        import httpx
        from app.tsetmc.live_market_poller import HEADERS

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

                await asyncio.sleep(4.0 if market_open else 60.0)

    async def codal_scheduler_loop(self):
        await asyncio.sleep(45)
        while True:
            if not is_tehran_market_hours():
                if os.getenv('CODAL_ENABLE_BULK', '').lower() == 'true':
                    await self.run_codal_sync()
            else:
                logger.info("بازار باز است؛ همگام‌سازی سنگین کدال به پس از پایان معاملات موکول شد.")
            await asyncio.sleep(6 * 3600)

    async def monthly_scheduler_loop(self):
        # Bulk is opt-in. Share the Codal client's throttling and cooldown with financial ingestion.
        try:
            pages = int(os.getenv('CODAL_MONTHLY_PAGES', '1'))
            if not 1 <= pages <= 100:
                raise ValueError
        except ValueError:
            logger.error('CODAL_MONTHLY_PAGES must be an integer from 1 to 100; monthly schedule disabled')
            return
        await asyncio.sleep(60)
        while True:
            if not is_tehran_market_hours():
                try:
                    await self.monthly_syncer.run(pages=pages)
                except Exception:
                    logger.exception('Scheduled Codal monthly sync could not start')
            await asyncio.sleep(4 * 3600)

    async def close(self):
        try:
            await self.codal_syncer.close()
        except Exception as e:
            logger.warning(f"خطا در بستن CodalSyncService: {e}")


orchestrator: Optional[AnalyticsOrchestrator] = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global orchestrator
    redis_client = redis.from_url(REDIS_URL, decode_responses=False)
    orchestrator = AnalyticsOrchestrator(redis_client)

    # در دسترس قرار دادن سرویس‌های singleton در app.state برای DI در routerها
    app.state.redis = redis_client
    app.state.codal_service = orchestrator.codal_syncer

    tasks = [
        asyncio.create_task(orchestrator.symbol_scheduler_loop(), name="symbol-sync-loop"),
        asyncio.create_task(orchestrator.live_market_loop(), name="tsetmc-live-loop"),
        asyncio.create_task(ime_scheduler(), name="ime-sync-loop"),
        asyncio.create_task(orchestrator.codal_scheduler_loop(), name="codal-sync-loop"),
    ]
    if os.getenv('CODAL_ENABLE_MONTHLY_BULK', '').lower() == 'true':
        tasks.append(asyncio.create_task(orchestrator.monthly_scheduler_loop(), name='codal-monthly-loop'))
    logger.info("سرویس EyesWise Analytics با ۳ موتور هم‌زمان (نمادها، استریم زنده و کدال) فعال شد.")

    try:
        yield
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        if orchestrator is not None:
            await orchestrator.close()
        await redis_client.aclose()
        logger.info("تمامی تسک‌های پس‌زمینه و اتصالات Redis با ایمنی بسته شدند.")


app = FastAPI(
    title="EyesWiseFund Analytics & Data Ingestion Engine",
    version="2.1.0",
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
    if service_state["symbol_sync_in_progress"]:
        raise HTTPException(status_code=409, detail="یک عملیات همگام‌سازی نمادها در حال اجرا است.")

    background_tasks.add_task(orchestrator.run_symbol_sync, fetch_details)
    return {"message": "همگام‌سازی نمادها از TSETMC در پس‌زمینه آغاز شد."}


@app.post("/sync/codal")
async def trigger_codal_sync(background_tasks: BackgroundTasks, limit: Optional[int] = None):
    if not orchestrator:
        raise HTTPException(status_code=503, detail="Orchestrator not initialized")
    if service_state["codal_sync_in_progress"]:
        raise HTTPException(status_code=409, detail="یک عملیات همگام‌سازی کدال در حال اجرا است.")

    if limit != 1 and os.getenv('CODAL_ENABLE_BULK', '').lower() != 'true':
        return {"message": "دریافت گروهی کدال غیرفعال است."}
    background_tasks.add_task(orchestrator.run_codal_sync, limit)
    return {"message": "دریافت گزارشات مالی از کدال در پس‌زمینه آغاز شد."}