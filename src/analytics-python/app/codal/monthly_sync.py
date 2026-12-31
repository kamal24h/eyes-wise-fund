"""Independent ingestion for Codal monthly activity reports (letter type 58)."""
import argparse
import asyncio
from collections import defaultdict, deque
from contextlib import closing
from dataclasses import dataclass, field
from datetime import datetime
from html import unescape
import json
import logging
import os
import re
from urllib.parse import urljoin, urlsplit

import jdatetime
import pyodbc

from app.codal.http_client import CodalHttpClient, CodalRateLimitError, SEARCH_BASE, WWW_BASE
from app.codal.monthly_parser import parse_monthly_page
from app.codal.statement_extractor import normalize_text
from app.codal.sync_worker import is_subsidiary_letter

logger = logging.getLogger(__name__)
_DATE = r"(1[34]\d{2})\s*[/\-]\s*(\d{1,2})\s*[/\-]\s*(\d{1,2})"
_PERIOD = re.compile(r"منتهی\s+به\s*[:：]?\s*" + _DATE)
_DURATION = re.compile(r"(?:دوره\s+)?(\d+)\s*ماهه")
_TABLE = "[Fundamental].[MonthlyActivityReports]"


def _source_link(raw):
    raw = unescape(str(raw or "")).strip()
    if not raw or len(raw) > 1950 or re.search(r"[\\\x00-\x20\x7f]", raw):
        return None
    try:
        url = urljoin(WWW_BASE + '/', raw)
        parsed = urlsplit(url)
        host = parsed.hostname or ""
        if (parsed.scheme == "https" and (host == "codal.ir" or host.endswith(".codal.ir"))
                and not parsed.username and parsed.password is None and parsed.port in (None, 443)):
            return url
    except ValueError:
        pass
    return None


def _publication(raw):
    text = normalize_text(raw)
    match = re.match(_DATE, text)
    if not match:
        return None
    clock = re.search(r"(\d{1,2}):(\d{2})(?::(\d{2}))?", text[match.end():])
    try:
        day = jdatetime.date(*(int(v) for v in match.groups())).togregorian()
        return datetime(day.year, day.month, day.day, *(int(v or 0) for v in clock.groups())) if clock else datetime(day.year, day.month, day.day)
    except ValueError:
        return None


def monthly_metadata(letter, ticker):
    title = normalize_text(letter.get("Title"))
    if normalize_text(letter.get("Symbol")) != normalize_text(ticker) or is_subsidiary_letter(letter):
        return None
    if "فعالیت ماهانه" not in title:
        return None
    duration = _DURATION.search(title)
    match = _PERIOD.search(title)
    trace = str(letter.get("TracingNo") or "")
    if (not match or (duration and duration[1] != "1") or not re.fullmatch(r"[1-9][0-9]{0,15}", trace)):
        return None
    try:
        end = jdatetime.date(*(int(v) for v in match.groups()))
    except ValueError:
        return None
    return dict(trace=trace, title=title[:500], period=f"{end.year:04}/{end.month:02}/{end.day:02}",
                published=_publication(letter.get("PublishDateTime")), correction="اصلاحیه" in title,
                url=_source_link(letter.get("Url")), excel=_source_link(letter.get("ExcelUrl")),
                pdf=_source_link(letter.get("PdfUrl")))


@dataclass
class _SymbolScan:
    symbol_id: int
    ticker: str
    existing: dict = field(default_factory=dict)
    seen: set = field(default_factory=set)
    candidates: list = field(default_factory=list)
    stats: dict = field(default_factory=lambda: dict(tables=0, source_only=0, skipped=0, failed=0))


class MonthlyActivitySync:
    def __init__(self, connection_string, http):
        self.connection_string = connection_string
        self.http = http

    def _symbols(self, ticker=None, limit=None):
        with closing(pyodbc.connect(self.connection_string, timeout=10)) as db:
            cur = db.cursor()
            if ticker:
                cur.execute("SELECT Id, Ticker FROM [Market].[Symbols] WHERE IsActive=1 AND "
                            "REPLACE(REPLACE(REPLACE(Ticker,N'ي',N'ی'),N'ى',N'ی'),N'ك',N'ک')=? ORDER BY Id",
                            normalize_text(ticker))
            else:
                cur.execute("SELECT Id, Ticker FROM [Market].[Symbols] WHERE IsActive=1 ORDER BY Id")
            return [(int(row.Id), row.Ticker) for row in (cur.fetchmany(limit) if limit else cur.fetchall())]

    def _existing(self, symbol_id):
        with closing(pyodbc.connect(self.connection_string, timeout=10)) as db:
            return {row.TracingNo: row.ExtractionStatus for row in db.cursor().execute(
                f"SELECT TracingNo, ExtractionStatus FROM {_TABLE} WHERE SymbolId=?", symbol_id)}

    def _save(self, symbol_id, m, status, tables, unit):
        payload = json.dumps(tables, ensure_ascii=False, separators=(",", ":"))
        with closing(pyodbc.connect(self.connection_string, timeout=10)) as db:
            db.cursor().execute(f"""
                UPDATE {_TABLE} WITH (UPDLOCK, HOLDLOCK)
                SET ExtractionStatus=?, TablesJson=?, UnitNote=?
                WHERE TracingNo=? AND SymbolId=? AND ExtractionStatus='source_only' AND ?='tables';
                IF NOT EXISTS (SELECT 1 FROM {_TABLE} WITH (UPDLOCK, HOLDLOCK) WHERE TracingNo=?)
                    INSERT INTO {_TABLE} (TracingNo, SymbolId, Title, PeriodEnd, PublishedAt, IsCorrection,
                        ReportUrl, ExcelUrl, PdfUrl, ExtractionStatus, TablesJson, UnitNote)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                """, status, payload, unit, m['trace'], symbol_id, status, m['trace'], m['trace'],
                symbol_id, m['title'], m['period'], m['published'], m['correction'], m['url'], m['excel'],
                m['pdf'], status, payload, unit)
            db.commit()

    async def _scan_page(self, scan, page, retry_source_only):
        if page == 1:
            scan.existing = await asyncio.to_thread(self._existing, scan.symbol_id)
        data = await self.http.get_json(f"{SEARCH_BASE}/v2/q", dict(
            Symbol=normalize_text(scan.ticker), LetterType=58, PageNumber=page, search="true"))
        letters = data['Letters']
        if not letters:
            return False
        page_ids = {str(letter.get('TracingNo')) for letter in letters if letter.get('TracingNo')}
        if not (page_ids - scan.seen):
            return False
        for letter in letters:
            meta = monthly_metadata(letter, scan.ticker)
            if not meta:
                continue
            trace = meta['trace']
            prior = scan.existing.get(trace)
            if trace in scan.seen or (prior and not (prior == 'source_only' and retry_source_only)):
                scan.stats['skipped'] += 1
            else:
                scan.candidates.append(meta)
            scan.seen.add(trace)
        scan.seen.update(page_ids)
        return True

    async def _download(self, scan, meta):
        try:
            raw = await self.http.get_html(meta['url']) if meta['url'] else ""
            tables, unit = parse_monthly_page(raw)
            status = 'tables' if tables else 'source_only'
            await asyncio.to_thread(self._save, scan.symbol_id, meta, status, tables, unit)
            scan.stats[status] += 1
        except CodalRateLimitError:
            raise
        except Exception:
            scan.stats['failed'] += 1
            logger.exception('Monthly report failed: ticker=%s tracing=%s', scan.ticker, meta['trace'])

    async def _sync(self, scans, pages, retry_source_only, *, isolate_errors):
        # Discover one search page per symbol per pass, before any HTML requests.
        pending = scans
        for page in range(1, pages + 1):
            if not pending:
                break
            logger.info('Monthly search pass: page=%d symbols=%d', page, len(pending))
            next_pass = []
            for scan in pending:
                try:
                    if await self._scan_page(scan, page, retry_source_only):
                        next_pass.append(scan)
                except CodalRateLimitError:
                    raise
                except Exception:
                    if not isolate_errors:
                        raise
                    scan.stats['failed'] += 1
                    logger.exception('Monthly search failed: ticker=%s page=%d', scan.ticker, page)
            pending = next_pass

        # A recently published correction can refer to an old month. Prioritize
        # the Jalali reporting month, and rotate symbols within each month.
        by_month = defaultdict(deque)
        for scan in scans:
            groups = defaultdict(deque)
            for meta in sorted(scan.candidates, key=lambda m: (
                    m['period'], m['published'] or datetime.min, int(m['trace'])), reverse=True):
                groups[meta['period'][:7]].append(meta)
            for month, reports in groups.items():
                by_month[month].append((scan, reports))
        for month in sorted(by_month, reverse=True):
            queue = by_month[month]
            logger.info('Monthly download pass: period=%s symbols=%d reports=%d',
                        month, len(queue), sum(len(reports) for _, reports in queue))
            while queue:
                scan, reports = queue.popleft()
                await self._download(scan, reports.popleft())
                if reports:
                    queue.append((scan, reports))

        for scan in scans:
            logger.info('Monthly sync %s: %s', scan.ticker, scan.stats)

    async def sync_symbol(self, symbol_id, ticker, pages=1, retry_source_only=False):
        scan = _SymbolScan(symbol_id, ticker)
        await self._sync([scan], pages, retry_source_only, isolate_errors=False)
        return scan.stats

    async def run(self, ticker=None, limit=None, pages=1, retry_source_only=False):
        symbols = await asyncio.to_thread(self._symbols, ticker, limit)
        if not symbols:
            logger.warning('No matching active symbol in SQL Server: %s', ticker or '(all)')
            return False
        scans = [_SymbolScan(symbol_id, symbol) for symbol_id, symbol in symbols]
        try:
            await self._sync(scans, pages, retry_source_only, isolate_errors=True)
        except CodalRateLimitError as exc:
            logger.warning('Monthly sync stopped for Codal cooldown (%ds).', exc.wait_seconds)
            return False
        return all(not scan.stats['failed'] for scan in scans)


async def _cli(args):
    connection = os.environ.get('SQL_CONNECTION_STRING')
    if not connection:
        raise SystemExit('SQL_CONNECTION_STRING is required')
    http = CodalHttpClient()
    try:
        return await MonthlyActivitySync(connection, http).run(args.ticker, args.limit, args.pages, args.retry_source_only)
    finally:
        await http.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    scope = parser.add_mutually_exclusive_group(required=True)
    scope.add_argument('--ticker')
    scope.add_argument('--all', action='store_true')
    parser.add_argument('--limit', type=int, help='Maximum number of symbols (only with --all)')
    parser.add_argument('--pages', type=int, default=1, help='Maximum Codal search pages per symbol')
    parser.add_argument('--retry-source-only', action='store_true')
    args = parser.parse_args()
    if not 1 <= args.pages <= 100 or (args.limit is not None and (args.limit < 1 or not args.all)):
        parser.error('--pages must be 1..100; --limit requires --all and must be positive')
    logging.basicConfig(level=logging.INFO)
    raise SystemExit(0 if asyncio.run(_cli(args)) else 1)
