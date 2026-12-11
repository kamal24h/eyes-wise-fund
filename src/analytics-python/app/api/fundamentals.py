# src/analytics-python/app/api/fundamentals.py
from __future__ import annotations

import json
import logging
import os
from typing import Any, Optional

import pyodbc
import redis.asyncio as redis
from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app.codal.quarterly_transformer import (
    RawReportRow,
    build_symbol_fundamental_response,
    transform_rows_to_quarters,
)
from app.codal.sync_worker import CodalSyncService

logger = logging.getLogger("FundamentalsApi")
router = APIRouter(tags=["Fundamentals"])

SQL_CONN_STR = os.getenv("SQL_CONNECTION_STRING", "")


async def get_redis(request: Request) -> Optional[redis.Redis]:
    return getattr(request.app.state, "redis", None)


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
                   TotalAssets, TotalLiabilities, ShareholdersEquity
            FROM [Fundamental].[FinancialReports]
            WHERE SymbolId = ?
            ORDER BY FiscalYear ASC, PeriodMonths ASC
            """,
            (symbol_info["id"],),
        )
        report_rows: list[RawReportRow] = []
        for r in cursor.fetchall():
            report_rows.append(
                RawReportRow(
                    fiscal_year=int(r.FiscalYear),
                    period_months=int(r.PeriodMonths),
                    is_audited=bool(r.IsAudited),
                    revenue=float(r.Revenue or 0),
                    gross_profit=float(r.GrossProfit or 0),
                    operating_profit=float(r.OperatingProfit or 0),
                    net_profit=float(r.NetProfit or 0),
                    eps=float(r.Eps or 0),
                    total_assets=float(r.TotalAssets or 0),
                    total_liabilities=float(r.TotalLiabilities or 0),
                    shareholders_equity=float(r.ShareholdersEquity or 0),
                )
            )

        return symbol_info, report_rows


@router.get("/api/fundamentals/{isin}")
@router.get("/api/v1/fundamentals/{isin}")
async def get_fundamentals_by_isin(
    isin: str,
    refresh: bool = Query(default=False),
    redis_client: Optional[redis.Redis] = Depends(get_redis),
) -> dict[str, Any]:
    clean_key = isin.strip()
    cache_key = f"fundamental:v1:{clean_key.upper()}"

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

    # اگر refresh درخواست شده یا هنوز گزارشی در دیتابیس نیست، یک بار همگام‌سازی کدال را اجرا کن
    if refresh or not report_rows:
        try:
            sync_service = CodalSyncService(SQL_CONN_STR)
            await sync_service._sync_single_symbol(
                symbol_id=symbol_info["id"],
                ticker=symbol_info["ticker"],
                limit=6,
            )
            await sync_service.http.close()
            _, report_rows = _fetch_symbol_and_reports(clean_key)
        except Exception as exc:
            logger.warning("Codal on-demand sync failed for %s: %s", symbol_info["ticker"], exc)

    latest_price: Optional[float] = None
    if redis_client is not None:
        try:
            live_hash = await redis_client.hgetall(f"symbol:live:{symbol_info['isin']}")
            if live_hash and (b"lastPrice" in live_hash or "lastPrice" in live_hash):
                raw_lp = live_hash.get(b"lastPrice") or live_hash.get("lastPrice")
                latest_price = float(raw_lp)
        except Exception:
            pass

    quarters = transform_rows_to_quarters(report_rows)
    payload = build_symbol_fundamental_response(
        isin=symbol_info["isin"],
        ticker=symbol_info["ticker"],
        company_name=symbol_info["companyName"],
        quarters=quarters,
        latest_price=latest_price,
        total_shares=symbol_info["totalShares"],
    )

    if redis_client is not None:
        try:
            await redis_client.set(cache_key, json.dumps(payload, ensure_ascii=False), ex=900)
        except Exception as exc:
            logger.warning("Redis write error for %s: %s", clean_key, exc)

    return payload