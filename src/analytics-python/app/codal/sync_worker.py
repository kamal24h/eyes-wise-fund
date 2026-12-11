# src/analytics-python/app/codal/sync_worker.py
import asyncio
import logging
import re
from decimal import Decimal
import pyodbc

from app.codal.http_client import SEARCH_BASE, CodalHttpClient, CodalRateLimitError
from app.codal.statement_extractor import (
    extract_datasource,
    normalize_text,
    parse_sheet_metrics,
    split_codal_url,
)

logger = logging.getLogger("CodalSyncWorker")


class CodalSyncService:
    def __init__(self, sql_conn_str: str):
        self.sql_conn_str = sql_conn_str
        self.http = CodalHttpClient(min_interval=2.5)

    def _get_active_symbols(self) -> list[tuple[int, str]]:
        with pyodbc.connect(self.sql_conn_str) as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT Id, Ticker FROM [Market].[Symbols] WHERE IsActive = 1")
            return [(row[0], row[1]) for row in cursor.fetchall()]

    async def sync_all_active_symbols(self, limit: int | None = None):
        with pyodbc.connect(self.sql_conn_str) as conn:
            cursor = conn.cursor()
            query = "SELECT Id, Ticker FROM [Market].[Symbols] WHERE IsActive = 1 ORDER BY Id"
            if limit:
                query = f"SELECT TOP ({int(limit)}) Id, Ticker FROM [Market].[Symbols] WHERE IsActive = 1 ORDER BY Id"
            cursor.execute(query)
            rows = cursor.fetchall()

        for row in rows:
            try:
                await self.sync_symbol_reports(symbol_id=row.Id, ticker=row.Ticker)
                await asyncio.sleep(1.5)  # رعایت Rate Limit سایت کدال
            except Exception as e:
                logger.warning(f"عدم موفقیت در دریافت گزارش کدال برای نماد {row.Ticker}: {e}")

    def _is_tracing_no_exists(self, tracing_no: str) -> bool:
        with pyodbc.connect(self.sql_conn_str) as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT 1 FROM [Fundamental].[FinancialReports] WHERE CodalTracingNo = ?",
                (tracing_no,),
            )
            return cursor.fetchone() is not None

    async def sync_all_symbols(self, max_reports_per_symbol: int = 3):
        symbols = self._get_active_symbols()
        logger.info(f"شروع همگام‌سازی گزارشات کدال برای {len(symbols)} نماد...")

        for symbol_id, ticker in symbols:
            try:
                await self._sync_single_symbol(symbol_id, ticker, max_reports_per_symbol)
            except CodalRateLimitError as e:
                logger.warning(f"محدودیت نرخ کدال فعال شد. توقف به مدت {e.wait_seconds} ثانیه...")
                await asyncio.sleep(e.wait_seconds + 2)
            except Exception as e:
                logger.error(f"خطا در پردازش نماد {ticker}: {e}")

    async def _sync_single_symbol(self, symbol_id: int, ticker: str, limit: int):
        query = {
            "Symbol": normalize_text(ticker),
            "LetterType": 6,  # کد اختصاصی صورت‌های مالی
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
        letters = res.get("Letters") or []

        processed = 0
        for letter in letters:
            if processed >= limit:
                break

            tracing_no = str(letter.get("TracingNo") or "")
            url = letter.get("Url") or ""
            if not tracing_no or not letter.get("HasHtml") or "Decision.aspx" not in url:
                continue

            # اگر این گزارش قبلاً ذخیره شده، هیچ درخواست HTML به کدال نزن
            if self._is_tracing_no_exists(tracing_no):
                continue

            page_url, base_params = split_codal_url(url)

            # 1. دریافت برگه اول (صورت سود و زیان - پیش‌فرض)
            html_income = await self.http.get_html(page_url, base_params)
            ds_income = extract_datasource(html_income)
            if not ds_income:
                continue

            period_months = ds_income.get("period")
            year_end = normalize_text(ds_income.get("yearEndToDate"))
            fiscal_year = self._extract_fiscal_year(year_end)
            is_audited = bool(ds_income.get("isAudited"))

            if not period_months or not fiscal_year:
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
            }

            # پارس سود و زیان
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
                period_months=int(period_months),
                is_audited=is_audited,
                tracing_no=tracing_no,
                metrics=metrics,
            )
            processed += 1
            logger.info(
                f"✅ گزارش کدال نماد {ticker} (سال {fiscal_year} - {period_months} ماهه | پیگیری: {tracing_no}) ذخیره شد."
            )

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
                ShareholdersEquity = ?
        WHEN NOT MATCHED THEN
            INSERT (SymbolId, FiscalYear, PeriodMonths, IsAudited, PublishDate, CodalTracingNo,
                    Revenue, GrossProfit, OperatingProfit, NetProfit, Eps,
                    TotalAssets, TotalLiabilities, ShareholdersEquity)
            VALUES (?, ?, ?, ?, CAST(GETUTCDATE() AS DATE), ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """
        with pyodbc.connect(self.sql_conn_str) as conn:
            cursor = conn.cursor()
            params = (
                symbol_id, fiscal_year, period_months, is_audited,
                tracing_no, metrics["revenue"], metrics["gross_profit"], metrics["operating_profit"],
                metrics["net_profit"], metrics["eps"], metrics["total_assets"],
                metrics["total_liabilities"], metrics["shareholders_equity"],
                symbol_id, fiscal_year, period_months, is_audited, tracing_no,
                metrics["revenue"], metrics["gross_profit"], metrics["operating_profit"],
                metrics["net_profit"], metrics["eps"], metrics["total_assets"],
                metrics["total_liabilities"], metrics["shareholders_equity"],
            )
            cursor.execute(sql, params)
            conn.commit()

    @staticmethod
    def _extract_fiscal_year(year_end_str: str) -> int | None:
        m = re.search(r"(14\d{2})", year_end_str)
        return int(m.group(1)) if m else None