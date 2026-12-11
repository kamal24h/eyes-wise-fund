# src/analytics-python/app/codal/pipeline.py
import re
import pyodbc
from app.codal.client import CodalClient
from app.codal.parser import CodalStatementParser


class CodalIngestionPipeline:
    def __init__(self, sql_connection_string: str):
        self.conn_str = sql_connection_string
        self.client = CodalClient()
        self.parser = CodalStatementParser()

    async def sync_symbol_reports(self, symbol_id: int, ticker: str, limit: int = 5):
        letters = await self.client.search_financial_statements(ticker)

        processed = 0
        for letter in letters:
            if processed >= limit:
                break

            tracing_no = str(letter.get("TracingNo", ""))
            title = letter.get("Title", "")
            report_url = letter.get("Url", "")

            # تشخیص دوره گزارش (3، 6، 9 یا 12 ماهه) و وضعیت حسابرسی از عنوان اطلاعیه
            period_months = self._detect_period_months(title)
            fiscal_year = self._detect_fiscal_year(title)
            is_audited = "حسابرسی شده" in title and "نشده" not in title

            if not period_months or not fiscal_year or not report_url:
                continue

            html = await self.client.fetch_report_content(report_url)
            metrics = self.parser.parse(html)

            self._upsert_to_sql(
                symbol_id=symbol_id,
                fiscal_year=fiscal_year,
                period_months=period_months,
                is_audited=is_audited,
                tracing_no=tracing_no,
                metrics=metrics,
            )
            processed += 1

    def _upsert_to_sql(
        self,
        symbol_id: int,
        fiscal_year: int,
        period_months: int,
        is_audited: bool,
        tracing_no: str,
        metrics: dict,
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
        with pyodbc.connect(self.conn_str) as conn:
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
    def _detect_period_months(title: str) -> int | None:
        normalized = title.translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789"))
        if "دوره 3 ماهه" in normalized or "۳ ماهه" in title:
            return 3
        if "دوره 6 ماهه" in normalized or "۶ ماهه" in title:
            return 6
        if "دوره 9 ماهه" in normalized or "۹ ماهه" in title:
            return 9
        if "سال مالی منتهی" in normalized or "12 ماهه" in normalized or "۱۲ ماهه" in title:
            return 12
        return None

    @staticmethod
    def _detect_fiscal_year(title: str) -> int | None:
        normalized = title.translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789"))
        match = re.search(r"14\d{2}", normalized)
        return int(match.group(0)) if match else None