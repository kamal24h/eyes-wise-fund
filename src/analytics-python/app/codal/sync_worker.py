import asyncio
import logging
import math
import os
import re
from contextlib import closing
from datetime import date, datetime
from decimal import Decimal

import jdatetime

from app.codal.http_client import SEARCH_BASE, CodalHttpClient, CodalRateLimitError, boolean
from app.codal.statement_extractor import extract_datasource, normalize_text, parse_sheet_metrics, split_codal_url

logger = logging.getLogger('CodalSyncWorker')
ALLOWED_PERIODS = (3, 6, 9, 12)
COLUMNS = ('Revenue', 'GrossProfit', 'OperatingProfit', 'NetProfit', 'Eps', 'TotalAssets',
           'TotalLiabilities', 'ShareholdersEquity', 'AdminSellingCost', 'FinancialCost', 'Tax', 'RetainedEarnings')
FIELDS = tuple(re.sub(r'(?<!^)([A-Z])', r'_\1', col).lower() for col in COLUMNS)
# BALANCE_TOLERANCE = 1000 # تلورانس توازن ترازنامه (به واحد همان اعداد)
BALANCE_TOLERANCE = Decimal("1000")
BALANCE_TOLERANCE_RATIO = Decimal("0.001")

# الگوی «شرکت تابعه» در انتهای Title: پرانتز حاوی کلمه‌ی «شرکت» یا «صندوق» یا «موسسه» در انتها
_SUBSIDIARY_TITLE_RE = re.compile(r'\s*\((?:شرکت|صندوق|موسسه|مؤسسه)[^()]*\)\s*$')


def publication(letter):
    raw = normalize_text(letter.get('PublishDateTime'))
    parts = re.findall(r'\d+', raw)
    if len(parts) < 3:
        return None
    try:
        return jdatetime.date(int(parts[0]), int(parts[1]), int(parts[2])).togregorian()
    except (ValueError, TypeError, OverflowError):
        return None


def _as_date(value):
    """نرمال‌سازی مقدار PublishDate که ممکن است date یا datetime باشد."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return None


def is_subsidiary_letter(letter: dict) -> bool:
    """
    آیا این اطلاعیه مربوط به یک شرکت تابعه است (نه خودِ ناشر اصلی)?
    در کدال، گزارش‌های شرکت‌های تابعه در Title به شکل «... (شرکت ...)» می‌آیند.
    """
    title = normalize_text(letter.get('Title'))
    return bool(_SUBSIDIARY_TITLE_RE.search(title))


class CodalSyncService:
    def __init__(self, sql_conn_str: str, http_client=None):
        self.sql_conn_str = sql_conn_str
        self._owns_http = http_client is None
        self.http = http_client or CodalHttpClient(min_interval=8.0)
        self._locks: dict[int, asyncio.Lock] = {}

    def _connect(self):
        import pyodbc
        return closing(pyodbc.connect(self.sql_conn_str, timeout=12))

    def _get_active_symbols(self, limit=None):
        with self._connect() as conn:
            if limit is None:
                rows = conn.cursor().execute(
                    'SELECT Id,Ticker FROM [Market].[Symbols] WHERE IsActive=1 ORDER BY Id'
                )
            else:
                rows = conn.cursor().execute(
                    'SELECT TOP (CAST(? AS INT)) Id,Ticker FROM [Market].[Symbols] WHERE IsActive=1 ORDER BY Id',
                    max(0, int(limit)),
                )
            return [(int(r[0]), str(r[1])) for r in rows]

    def _is_tracing_no_exists(self, tracing_no):
        with self._connect() as conn:
            return conn.cursor().execute(
                'SELECT 1 FROM [Fundamental].[FinancialReports] WHERE CodalTracingNo=?', tracing_no
            ).fetchone() is not None

    async def sync_all_active_symbols(self, limit=None, max_reports_per_symbol=4):
        await self.sync_all_symbols(max_reports_per_symbol, limit)

    async def sync_all_symbols(self, max_reports_per_symbol=4, limit_symbols=None):
        if limit_symbols != 1 and os.getenv('CODAL_ENABLE_BULK', '').lower() != 'true':
            logger.warning('Bulk Codal sync disabled (CODAL_ENABLE_BULK != true); skipping.')
            return
        for symbol_id, ticker in await asyncio.to_thread(self._get_active_symbols, limit_symbols):
            try:
                await self.sync_single_symbol(symbol_id, ticker, max_reports_per_symbol)
            except CodalRateLimitError as e:
                logger.warning(f"Codal rate limited. Sleeping for {e.wait_seconds}s then ABORTING this batch.")
                await asyncio.sleep(e.wait_seconds + 5)
                return  # ← توقف کل batch، نه ادامه به نماد بعدی
            except Exception as exc:
                logger.error('Codal %s: %s: %s', ticker, type(exc).__name__, exc)

    async def sync_single_symbol(self, symbol_id, ticker, limit=4):
        lock = self._locks.setdefault(symbol_id, asyncio.Lock())
        async with lock:
            try:
                await self._sync_single_symbol(symbol_id, normalize_text(ticker), limit)
            except CodalRateLimitError:
                raise
            except (ValueError, KeyError) as exc:
                logger.warning('Codal sync failed for symbol %s: %s', ticker, exc)
                raise

    async def close(self):
        if self._owns_http:
            await self.http.close()

    async def _sync_single_symbol(self, symbol_id, ticker, limit):
        if not ticker or limit < 1:
            return
        query = dict(Symbol=ticker, LetterType=6, Childs='false', Mains='true', Audited='true',
                     NotAudited='true', Consolidatable='true', NotConsolidatable='true', search='true')
        seen, periods = set(), set()
        processed = 0
        page = 1
        total_pages = None

        while page <= 5:
            params = dict(query, PageNumber=page)
            logger.info('Codal search: GET %s/v2/q params=%s', SEARCH_BASE, params)
            result = await self.http.get_json(f'{SEARCH_BASE}/v2/q', params)
            letters = result['Letters']
            total_items = result.get('Total') or 0
            current_page = result.get('Page') or 1
            page_size = 20  # کدال به‌طور پیش‌فرض ۲۰ آیتم در هر صفحه برمی‌گرداند
            total_pages = max(1, math.ceil(total_items / page_size)) if total_items else current_page

            logger.info(
                'Codal search result: ticker=%s page=%d/%d items_on_page=%d total_items=%d',
                ticker, page, total_pages, len(letters), total_items,
            )

            before = len(seen)
            for letter in sorted(
                letters,
                key=lambda x: normalize_text(x.get('PublishDateTime')),
                reverse=True,
            ):
                trace = normalize_text(letter.get('TracingNo'))
                url = letter.get('Url') or ''
                title = normalize_text(letter.get('Title'))

                if not trace.isdecimal():
                    continue
                if trace in seen:
                    continue
                if normalize_text(letter.get('Symbol')) != ticker:
                    continue

                seen.add(trace)

                # فیلتر ۱: نوع اطلاعیه باید «ن-۱۰» (صورت‌های مالی) باشد
                letter_code = normalize_text(letter.get('LetterCode'))
                if letter_code != 'ن-10':
                    logger.debug('Skip letter %s: LetterCode=%r (not ن-۱۰)', trace, letter_code)
                    continue

                # فیلتر ۲: گزارش‌های شرکت‌های تابعه را رد کن
                if is_subsidiary_letter(letter):
                    logger.info('Skip letter %s: subsidiary company — title=%r', trace, title)
                    continue

                if not url:
                    continue

                # فیلتر ۳: باید HTML داشته باشد (یا لینک Decision.aspx معتبر باشد)
                has_html = boolean(letter.get('HasHtml')) if 'HasHtml' in letter else True
                if not has_html:
                    logger.debug('Skip letter %s: HasHtml=false', trace)
                    continue

                published = publication(letter)
                if not published:
                    logger.warning('Skip letter %s: cannot parse PublishDateTime=%r', trace, letter.get('PublishDateTime'))
                    continue

                if await asyncio.to_thread(self._is_tracing_no_exists, trace):
                    logger.info('Letter %s already exists in DB; counting toward limit (%d/%d)', trace, processed + 1, limit)
                    processed += 1
                else:
                    logger.info('Fetching letter %s: title=%r url=%s', trace, title, url)
                    try:
                        report = await self._extract(url, letter, trace)
                    except (TypeError, ValueError, KeyError) as exc:
                        logger.warning('Invalid statement %s: %s: %s', trace, type(exc).__name__, exc)
                        continue
                    if not report:
                        logger.warning('Incomplete statement %s (ticker=%s)', trace, ticker)
                        continue
                    year, months, audited, metrics = report
                    slot = (year, months, audited)
                    if slot in periods:
                        logger.info('Skip letter %s: slot %s already seen in this sync', trace, slot)
                        continue
                    periods.add(slot)
                    await asyncio.to_thread(
                        self._save_report, symbol_id=symbol_id, fiscal_year=year,
                        period_months=months, is_audited=audited, tracing_no=trace,
                        publish_date=published, metrics=metrics,
                    )
                    logger.info(
                        'Saved letter %s: year=%d months=%d audited=%s for %s',
                        trace, year, months, audited, ticker,
                    )
                    processed += 1

                if processed >= limit:
                    logger.info('Reached limit=%d for %s', limit, ticker)
                    return

            if len(seen) == before:
                logger.info('No new letters on page %d for %s; stopping pagination.', page, ticker)
                break
            if total_pages is not None and page >= total_pages:
                logger.info('Reached last page %d/%d for %s.', page, total_pages, ticker)
                break
            page += 1

    async def _extract(self, url, letter, trace=''):
        path, params = split_codal_url(url)
        params = {k: v for k, v in params.items() if k.lower() != 'sheetid'}
        title = normalize_text(letter.get('Title'))
        publish_text = normalize_text(letter.get('PublishDateTime'))
        end = re.search(r'1[34]\d{2}/\d{2}/\d{2}', title) or re.search(r'1[34]\d{2}/\d{2}/\d{2}', publish_text)
        duration = re.search(r'(\d+)\s*ماهه', title)
        metrics = dict.fromkeys(FIELDS)
        year = months = audited = None
        for sheet in ('1', '0'):
            sheet_params = dict(params, sheetId=sheet)
            logger.info('Codal HTML: GET %s params=%s (trace=%s sheetId=%s)', path, sheet_params, trace, sheet)
            html = await self.http.get_html(path, sheet_params)
            logger.info('Codal HTML: got %d bytes for trace=%s sheetId=%s', len(html), trace, sheet)
            ds = extract_datasource(html)
            if not ds:
                logger.warning('No datasource found in HTML (trace=%s sheetId=%s)', trace, sheet)
                return None
            if ds.get('symbol') and normalize_text(ds['symbol']) != normalize_text(letter['Symbol']):
                logger.info(
                    'Datasource symbol=%r mismatches letter symbol=%r (trace=%s)',
                    ds.get('symbol'), letter.get('Symbol'), trace,
                )
                return None
            period = self._coerce_period_months(ds.get('period') or (duration and duration[1]))
            fiscal = self._extract_fiscal_year(normalize_text(ds.get('yearEndToDate')))
            if period and duration and period != int(duration[1]):
                logger.info('Period mismatch: ds=%s title=%s (trace=%s)', period, duration[1], trace)
                return None
            if sheet == '1':
                year, months = fiscal, period
                if not year or not months:
                    logger.info('Missing year/months: year=%s months=%s (trace=%s)', year, months, trace)
                    return None
                if ds.get('isAudited') is not None:
                    audited = boolean(ds['isAudited'])
                elif 'حسابرسی' in title:
                    audited = 'حسابرسی شده' in title
                else:
                    logger.info('Missing audit status (trace=%s title=%r)', trace, title)
                    return None
            elif (period and period != months) or (fiscal and fiscal != year):
                logger.info('Balance sheet period/year mismatch (trace=%s)', trace)
                return None
            if end:
                ds.setdefault('periodEndToDate', end[0])
            parse_sheet_metrics(ds, metrics)

        if any(metrics[k] is None for k in FIELDS[:8]):
            missing = [k for k in FIELDS[:8] if metrics[k] is None]
            logger.info('Missing required metrics %s (trace=%s)', missing, trace)
            return None
        # چک توازن ترازنامه با تلورانس نسبی
        assets = metrics['total_assets']
        liab = metrics['total_liabilities']
        eq = metrics['shareholders_equity']
        tolerance = max(BALANCE_TOLERANCE, abs(assets) * BALANCE_TOLERANCE_RATIO)
        if abs(assets - liab - eq) > tolerance:
            logger.info('Balance mismatch (trace=%s): assets=%s liab=%s eq=%s', trace, assets, liab, eq)
            return None       
        
        # if abs(assets - metrics['total_liabilities'] - metrics['shareholders_equity']) > max(BALANCE_TOLERANCE, abs(assets) * 0.001):
        #     logger.info(
        #         'Balance mismatch (trace=%s): assets=%s liab=%s eq=%s',
        #         trace, assets, metrics['total_liabilities'], metrics['shareholders_equity'],
        #     )
        #     return None

        logger.info(
            'Extracted (trace=%s): year=%d months=%d audited=%s revenue=%s net=%s',
            trace, year, months, audited, metrics['revenue'], metrics['net_profit'],
        )
        return year, months, audited, metrics

    @staticmethod
    def _coerce_period_months(raw):
        value = normalize_text(raw)
        return int(value) if value.isdecimal() and int(value) in ALLOWED_PERIODS else None

    @staticmethod
    def _extract_fiscal_year(year_end_str):
        match = re.search(r'1[34]\d{2}', year_end_str)
        return int(match[0]) if match else None

    def _save_report(self, symbol_id, fiscal_year, period_months, is_audited, tracing_no, publish_date, metrics):
        columns = ('PublishDate', 'CodalTracingNo', *COLUMNS)
        values = (publish_date, tracing_no, *(metrics[k] for k in FIELDS))
        keys = (symbol_id, fiscal_year, period_months, is_audited)
        table = '[Fundamental].[FinancialReports]'
        with self._connect() as conn:
            cursor = conn.cursor()
            cursor.execute(
                f'SELECT Id,PublishDate,CodalTracingNo FROM {table} WITH (UPDLOCK,HOLDLOCK) '
                f'WHERE SymbolId=? AND FiscalYear=? AND PeriodMonths=? AND IsAudited=?',
                keys,
            )
            old = cursor.fetchone()
            if old is None:
                marks = ','.join('?' for _ in (*keys, *values))
                cursor.execute(
                    f'INSERT INTO {table} (SymbolId,FiscalYear,PeriodMonths,IsAudited,{",".join(columns)}) VALUES ({marks})',
                    keys + values,
                )
                logger.info('INSERT FinancialReports: symbol_id=%d year=%d months=%d audited=%s trace=%s',
                            symbol_id, fiscal_year, period_months, is_audited, tracing_no)
            else:
                old_date = _as_date(old[1])
                old_trace = int(old[2]) if old[2] and str(old[2]).isdecimal() else 0
                new_trace = int(tracing_no)
                if old_date is None or (publish_date, new_trace) > (old_date, old_trace):
                    assignments = ','.join(f'{col}=?' for col in columns)
                    cursor.execute(f'UPDATE {table} SET {assignments} WHERE Id=?', values + (old[0],))
                    logger.info('UPDATE FinancialReports: id=%d trace=%s (was %s)', old[0], tracing_no, old[2])
                else:
                    logger.info('SKIP update: existing is newer (trace=%s old=%s new_date=%s)',
                                tracing_no, old[2], publish_date)
            conn.commit()