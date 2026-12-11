from __future__ import annotations

import json
import logging
from typing import Any

import redis.asyncio as redis
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.codal.quarterly_transformer import (
    CumulativePeriodReport,
    build_fundamental_payload,
    deaccumulate_fiscal_year,
)

logger = logging.getLogger("FundamentalsRouter")
router = APIRouter(tags=["Fundamentals"])


async def get_redis_client(request: Request) -> redis.Redis | None:
    # در صورت ذخیره کلاینت ردیس در app.state از آن استفاده می‌کند
    return getattr(request.app.state, "redis", None)


async def load_codal_quarterly_from_source(isin: str, refresh: bool = False) -> dict[str, Any] | None:
    """
    این تابع را به سرویس/پایپ‌لاین کدال خود (مثلاً sync_worker / pipeline / normalizer / DB) وصل کنید.
    اگر هنوز داده واقعی برای ISIN ثبت نشده باشد، None برمی‌گرداند.
    """
    # TODO: اتصال به دیتابیس/کش یا فراخوانی sync_worker / pipeline برای دریافت گزارش‌های نرمال‌شده کدال
    # مثال تبدیل گزارش‌های تجمعی هر سال مالی به فصلی:
    # raw_by_fiscal_year: dict[int, list[CumulativePeriodReport]] = ...
    # all_quarters: list[dict] = []
    # for fy in sorted(raw_by_fiscal_year.keys()):
    #     all_quarters.extend(deaccumulate_fiscal_year(raw_by_fiscal_year[fy]))
    # return build_fundamental_payload(...)
    _ = (isin, refresh)
    return None


@router.get("/api/fundamentals/{isin}")
@router.get("/api/v1/fundamentals/{isin}")
async def get_symbol_fundamentals(
    isin: str,
    refresh: bool = Query(default=False, description="اجبار به دریافت مجدد از منبع کدال"),
    redis_client: redis.Redis | None = Depends(get_redis_client),
) -> dict[str, Any]:
    normalized_isin = isin.strip().upper()
    cache_key = f"codal:fundamental:{normalized_isin}"

    # ۱. بررسی کش Redis در صورت عدم درخواست refresh
    if not refresh and redis_client is not None:
        try:
            cached_raw = await redis_client.get(cache_key)
            if cached_raw:
                return json.loads(cached_raw)
        except Exception as exc:
            logger.warning("Redis read failed for %s: %s", normalized_isin, exc)

    # ۲. دریافت و تبدیل داده‌های کدال
    payload = await load_codal_quarterly_from_source(normalized_isin, refresh=refresh)
    if not payload:
        raise HTTPException(
            status_code=404,
            detail=f"Fundamental data for symbol '{normalized_isin}' not found in Codal pipeline.",
        )

    # ۳. ذخیره در کش Redis به مدت ۳۰ دقیقه (۱۸۰۰ ثانیه)
    if redis_client is not None:
        try:
            await redis_client.set(cache_key, json.dumps(payload, ensure_ascii=False), ex=1800)
        except Exception as exc:
            logger.warning("Redis write failed for %s: %s", normalized_isin, exc)

    return payload