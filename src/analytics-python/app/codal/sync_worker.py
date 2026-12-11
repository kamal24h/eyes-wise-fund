# src/analytics-python/app/codal/sync_worker.py
import asyncio
import logging
import re
from decimal import Decimal
from typing import Optional

import pyodbc

from app.codal.http_client import SEARCH_BASE, CodalHttpClient, CodalRateLimitError
from app.codal.statement_extractor import (
    extract_datasource,
    normalize_text,
    parse_sheet_metrics,
    split_codal_url,
)

logger = logging.getLogger("CodalSyncWorker")

ALLOWED_PERIODS = (3, 6, 9, 12)


class CodalSyncService:
    def __init__(self, sql_conn_str: str, http_client: Optional[CodalHttpClient] = None):
        self.sql_conn_str = sql_conn_str
        self._owns_http = http_client is None
        self.http = http_client or CodalHttpClient(min_interval=2.5)

    # ---------- DB helpers ----------
    def _get_active_symbols(self, limit: int | None = None) -> list[tuple[int, str]]:
        with pyodbc.connect(self.sql_conn_str) as conn:
            cursor = conn.cursor()
            if limit:
                cursor.execute(
                    "SELECT TOP (?) Id, Ticker FROM [Market].[Symbols] WHERE IsActive = 1 ORDER BY Id",
                    (int(limit),),
                )
            else:
                cursor.execute(
                    "SELECT Id, Ticker FROM [Market].[Symbols] WHERE IsActive = 1 ORDER BY Id"
                )
            return [(int(row[0]), str(row[1])) for row in cursor.fetchall()]

    def _is_tracing_no_exists(self, tracing_no: str) -> bool:
        with pyodbc.connect(self.sql_conn_str) as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT 1 FROM [Fundamental].[FinancialReports] WHERE CodalTracingNo = ?",
                (tracing_no,),
            )
            return cursor.fetchone() is not None

    # ---------- Public API ----------
    async def sync_all_active_symbols(
        self,
        limit: int | None = None,
        max_reports_per_symbol: int = 4,
    ):
        await self.sync_all_symbols(
            max_reports_per_symbol=max_reports_per_symbol,
            limit_symbols=limit,
        )

    async def sync_all_symbols(
        self,
        max_reports_per_symbol: int = 4,
        limit_symbols: int | None = None,
    ):
        symbols = self._get_active_symbols(limit=limit_symbols)
        logger.info(f"شروع همگام‌سازی گزارشات کدال برای {len(symbols)} نماد...")

        for symbol_id, ticker in symbols:
            try:
                await self.sync_single_symbol(symbol_id, ticker, max_reports_per_symbol)
            except CodalRateLimitError as e:
                logger.warning(f"محدودیت نرخ کدال فعال شد. توقف به مدت {e.wait_seconds} ثانیه...")
                await asyncio.sleep(e.wait_seconds + 2)
            except Exception as e:
                logger.error(f"خطا در پردازش نماد {ticker}: {e}")

    async def sync_single_symbol(self, symbol_id: int, ticker: str, limit: int = 4):
        """متد عمومی همگام‌سازی یک نماد — قابل استفاده از API on-demand."""
        await self._sync_single_symbol(symbol_id, ticker, limit)

    async def close(self):
        if self._owns_http:
            await self.http.close()

    # ---------- Internal ----------
    async def _sync_single_symbol(self, symbol_id: int, ticker: str, limit: int):
        query = {
            "Symbol": normalize_text(ticker),
            "LetterType": 6,
            "Childs": "false",
            "Mains": "true",
            "Audited": "true",
            "NotAudited": "true",
            "Consolidatable": "true",
            "NotConsolidatable": "true",
            "PageNumber": 1,
            "search": "true",
        }
        res = await self.http.get_json(f"{SEARCH_BASE}/v2/q", query)
        if not isinstance(res, dict):
            return
        letters = res.get("Letters") or []

        processed = 0
        for letter in letters:
            if processed >= limit:
                break

            tracing_no = str(letter.get("TracingNo") or "")
            url = letter.get("Url") or ""
            has_html = bool(letter.get("HasHtml"))
            if not tracing_no or not url:
                continue
            # اگر کدال صریحاً HasHtml=false داده و لینک هم Decision.aspx نیست، رد کن
            if not has_html and "Decision.aspx" not in url:
                continue

            if self._is_tracing_no_exists(tracing_no):
                continue

            page_url, base_params = split_codal_url(url)

            # 1. دریافت برگه اول (صورت سود و زیان)
            html_income = await self.http.get_html(page_url, base_params)
            ds_income = extract_datasource(html_income)
            if not ds_income:
                continue

            period_months_raw = ds_income.get("period")
            year_end = normalize_text(ds_income.get("yearEndToDate"))
            fiscal_year = self._extract_fiscal_year(year_end)
            is_audited = bool(ds_income.get("isAudited"))

            period_months = self._coerce_period_months(period_months_raw)
            if period_months is None or not fiscal_year:
                logger.debug(
                    f"پرش از گزارش {tracing_no} نماد {ticker}: period={period_months_raw!r}, year={year_end!r}"
                )
                continue

            metrics: dict[str, Decimal] = {
                "revenue": Decimal("0"),
                "gross_profit": Decimal("0"),
                "operating_profit": Decimal("0"),
                "net_profit": Decimal("0"),
                "eps": Decimal("0"),
                "total_assets": Decimal("0"),
                "total_liabilities": Decimal("0"),
                "shareholders_equity": Decimal("0"),
                "admin_selling_cost": Decimal("0"),
                "financial_cost": Decimal("0"),
                "tax": Decimal("0"),
                "retained_earnings": Decimal("0"),
            }

            parse_sheet_metrics(ds_income, metrics)

            # 2. دریافت برگه ترازنامه (sheetId=0)
            balance_params = {**base_params, "sheetId": "0"}
            html_balance = await self.http.get_html(page_url, balance_params)
            ds_balance = extract_datasource(html_balance)
            if ds_balance:
                parse_sheet_metrics(ds_balance, metrics)

            self._save_report(
                symbol_id=symbol_id,
                fiscal_year=fiscal_year,
                period_months=period_months,
                is_audited=is_audited,
                tracing_no=tracing_no,
                metrics=metrics,
            )
            processed += 1
            logger.info(
                f"✅ گزارش کدال نماد {ticker} (سال {fiscal_year} - {period_months} ماهه | پیگیری: {tracing_no}) ذخیره شد."
            )

    @staticmethod
    def _coerce_period_months(raw) -> int | None:
        if raw is None:
            return None
        try:
            val = int(raw)
        except (TypeError, ValueError):
            return None
        return val if val in ALLOWED_PERIODS else None

    def _save_report(
        self,
        symbol_id: int,
        fiscal_year: int,
        period_months: int,
        is_audited: bool,
        tracing_no: str,
        metrics: dict[str, Decimal],
    ):
        sql = """
        MERGE INTO [Fundamental].[FinancialReports] AS Target
        USING (SELECT ? AS SymbolId, ? AS FiscalYear, ? AS PeriodMonths, ? AS IsAudited) AS Source
        ON (Target.SymbolId = Source.SymbolId
            AND Target.FiscalYear = Source.FiscalYear
            AND Target.PeriodMonths = Source.PeriodMonths
            AND Target.IsAudited = Source.IsAudited)
        WHEN MATCHED THEN
            UPDATE SET
                CodalTracingNo = ?,
                Revenue = ?,
                GrossProfit = ?,
                OperatingProfit = ?,
                NetProfit = ?,
                Eps = ?,
                TotalAssets = ?,
                TotalLiabilities = ?,
                ShareholdersEquity = ?,
                AdminSellingCost = ?,
                FinancialCost = ?,
                Tax = ?,
                RetainedEarnings = ?
        WHEN NOT MATCHED THEN
            INSERT (SymbolId, FiscalYear, PeriodMonths, IsAudited, PublishDate, CodalTracingNo,
                    Revenue, GrossProfit, OperatingProfit, NetProfit, Eps,
                    TotalAssets, TotalLiabilities, ShareholdersEquity,
                    AdminSellingCost, FinancialCost, Tax, RetainedEarnings)
            VALUES (?, ?, ?, ?, CAST(GETUTCDATE() AS DATE), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """
        with pyodbc.connect(self.sql_conn_str) as conn:
            cursor = conn.cursor()
            params = (
                symbol_id, fiscal_year, period_months, is_audited,
                # matched update
                tracing_no,
                metrics["revenue"], metrics["gross_profit"], metrics["operating_profit"],
                metrics["net_profit"], metrics["eps"], metrics["total_assets"],
                metrics["total_liabilities"], metrics["shareholders_equity"],
                metrics["admin_selling_cost"], metrics["financial_cost"],
                metrics["tax"], metrics["retained_earnings"],
                # not matched insert
                symbol_id, fiscal_year, period_months, is_audited, tracing_no,
                metrics["revenue"], metrics["gross_profit"], metrics["operating_profit"],
                metrics["net_profit"], metrics["eps"], metrics["total_assets"],
                metrics["total_liabilities"], metrics["shareholders_equity"],
                metrics["admin_selling_cost"], metrics["financial_cost"],
                metrics["tax"], metrics["retained_earnings"],
            )
            cursor.execute(sql, params)
            conn.commit()

    @staticmethod
    def _extract_fiscal_year(year_end_str: str) -> int | None:
        m = re.search(r"(14\d{2})", year_end_str)
        return int(m.group(1)) if m else None