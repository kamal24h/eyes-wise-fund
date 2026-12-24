# src/analytics-python/app/api/fundamentals.py
from __future__ import annotations

import json
import logging
import os
import time
from typing import Any, Optional

import pyodbc
import redis.asyncio as redis
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.codal.quarterly_transformer import (
    RawReportRow,
    build_symbol_fundamental_response,
    transform_rows_to_quarters,
)

logger = logging.getLogger("FundamentalsApi")
router = APIRouter(tags=["Fundamentals"])

SQL_CONN_STR = os.getenv("SQL_CONNECTION_STRING", "")

# ------------------------------------------------------------
# Cooldown سراسری برای refresh=true — محافظت از IP کدال
# ------------------------------------------------------------
REFRESH_COOLDOWN_SECONDS = 60
_last_refresh_ts: float = 0.0


async def get_redis(request: Request) -> Optional[redis.Redis]:
    return getattr(request.app.state, "redis", None)


def _get_codal_service(request: Request):
    """سرویس singleton کدال که در lifespan ساخته شده؛ جلوگیری از ساخت rate-limiter جدید در هر درخواست."""
    return getattr(request.app.state, "codal_service", None)


def _row_to_raw(r: Any) -> RawReportRow:
    def _f(name: str, default: float = 0.0) -> float:
        try:
            v = getattr(r, name, None)
            return float(v) if v is not None else default
        except (TypeError, ValueError):
            return default

    def _opt(name: str) -> Optional[float]:
        try:
            v = getattr(r, name, None)
            return float(v) if v is not None else None
        except (TypeError, ValueError):
            return None

    return RawReportRow(
        fiscal_year=int(r.FiscalYear),
        period_months=int(r.PeriodMonths),
        is_audited=bool(r.IsAudited),
        revenue=_f("Revenue"),
        gross_profit=_f("GrossProfit"),
        operating_profit=_f("OperatingProfit"),
        net_profit=_f("NetProfit"),
        eps=_f("Eps"),
        total_assets=_f("TotalAssets"),
        total_liabilities=_f("TotalLiabilities"),
        shareholders_equity=_f("ShareholdersEquity"),
        admin_selling_cost=_f("AdminSellingCost"),
        financial_cost=_f("FinancialCost"),
        tax=_f("Tax"),
        retained_earnings=_opt("RetainedEarnings"),
    )


def _fetch_symbol_and_reports(isin: str) -> tuple[Optional[dict[str, Any]], list[RawReportRow]]:
    with pyodbc.connect(SQL_CONN_STR) as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT TOP 1 Id, Isin, Ticker, CompanyName, TotalShares
            FROM [Market].[Symbols]
            WHERE UPPER(Isin) = UPPER(?) OR Ticker = ?
            """,
            (isin, isin),
        )
        sym_row = cursor.fetchone()
        if not sym_row:
            return None, []

        symbol_info = {
            "id": int(sym_row.Id),
            "isin": str(sym_row.Isin),
            "ticker": str(sym_row.Ticker),
            "companyName": str(sym_row.CompanyName or sym_row.Ticker),
            "totalShares": float(sym_row.TotalShares) if sym_row.TotalShares is not None else None,
        }

        cursor.execute(
            """
            SELECT FiscalYear, PeriodMonths, IsAudited,
                   Revenue, GrossProfit, OperatingProfit, NetProfit, Eps,
                   TotalAssets, TotalLiabilities, ShareholdersEquity,
                   AdminSellingCost, FinancialCost, Tax, RetainedEarnings
            FROM [Fundamental].[FinancialReports]
            WHERE SymbolId = ?
            ORDER BY FiscalYear ASC, PeriodMonths ASC
            """,
            (symbol_info["id"],),
        )
        report_rows: list[RawReportRow] = [_row_to_raw(r) for r in cursor.fetchall()]

        return symbol_info, report_rows


def _extract_last_price(live_hash: dict) -> Optional[float]:
    if not live_hash:
        return None
    # 1) اگر poller کلیدهای تخت نوشته باشد
    for key in (b"lastPrice", "lastPrice", b"price", "price"):
        if key in live_hash:
            try:
                return float(live_hash[key])
            except (TypeError, ValueError):
                pass
    # 2) اگر poller بسته msgpack در فیلد "data" نوشته باشد
    raw = live_hash.get(b"data") or live_hash.get("data")
    if raw:
        try:
            import msgpack
            arr = msgpack.unpackb(raw, raw=False)
            # MarketTickDto: [Isin, LastPrice, Volume, BuyerPower, Timestamp]
            if isinstance(arr, (list, tuple)) and len(arr) >= 2:
                return float(arr[1])
        except Exception as exc:
            logger.debug("msgpack decode of symbol:live failed: %s", exc)
    return None


@router.get("/api/fundamentals/{isin}")
@router.get("/api/v1/fundamentals/{isin}")
async def get_fundamentals_by_isin(
    isin: str,
    request: Request,
    refresh: bool = Query(default=False),
    redis_client: Optional[redis.Redis] = Depends(get_redis),
) -> dict[str, Any]:
    global _last_refresh_ts

    clean_key = isin.strip()
    cache_key = f"fundamental:v1:{clean_key.upper()}"

    # ------------------------------------------------------------
    # Cooldown برای refresh — جلوگیری از مسدود شدن IP کدال
    # ------------------------------------------------------------
    if refresh:
        now = time.time()
        elapsed = now - _last_refresh_ts
        if elapsed < REFRESH_COOLDOWN_SECONDS:
            wait = int(REFRESH_COOLDOWN_SECONDS - elapsed)
            raise HTTPException(
                status_code=429,
                detail=f"لطفاً {wait} ثانیه صبر کنید و دوباره تلاش کنید.",
            )
        _last_refresh_ts = now

    if not refresh and redis_client is not None:
        try:
            cached = await redis_client.get(cache_key)
            if cached:
                return json.loads(cached)
        except Exception as exc:
            logger.warning("Redis read error for %s: %s", clean_key, exc)

    symbol_info, report_rows = _fetch_symbol_and_reports(clean_key)
    if not symbol_info:
        raise HTTPException(status_code=404, detail=f"Symbol '{clean_key}' not found.")

    # اگر refresh درخواست شده یا هنوز گزارشی در دیتابیس نیست، همگام‌سازی on-demand
    if refresh or not report_rows:
        codal_service = _get_codal_service(request)
        if codal_service is not None:
            try:
                await codal_service.sync_single_symbol(
                    symbol_id=symbol_info["id"],
                    ticker=symbol_info["ticker"],
                    limit=3,  # کاهش از 6 به 3 برای فشار کمتر روی کدال
                )
                _, report_rows = _fetch_symbol_and_reports(clean_key)
            except Exception as exc:
                logger.warning("Codal on-demand sync failed for %s: %s", symbol_info["ticker"], exc)

    latest_price: Optional[float] = None
    if redis_client is not None:
        try:
            live_hash = await redis_client.hgetall(f"symbol:live:{symbol_info['isin']}")
            latest_price = _extract_last_price(live_hash)
        except Exception:
            pass

    quarters = transform_rows_to_quarters(report_rows)
    payload = build_symbol_fundamental_response(
        isin=symbol_info["isin"],
        ticker=symbol_info["ticker"],
        company_name=symbol_info["companyName"],
        quarters=quarters,
        latest_price_rials=latest_price,
        total_shares=symbol_info["totalShares"],
    )

    if redis_client is not None:
        try:
            await redis_client.set(cache_key, json.dumps(payload, ensure_ascii=False), ex=900)
        except Exception as exc:
            logger.warning("Redis write error for %s: %s", clean_key, exc)

    return payload