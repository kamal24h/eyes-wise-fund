"""Independent ingestion for Codal monthly activity reports (letter type 58)."""
import argparse
import asyncio
from contextlib import closing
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

    async def sync_symbol(self, symbol_id, ticker, pages=1, retry_source_only=False):
        existing = await asyncio.to_thread(self._existing, symbol_id)
        seen = set()
        stats = dict(tables=0, source_only=0, skipped=0, failed=0)
        for page in range(1, pages + 1):
            data = await self.http.get_json(f"{SEARCH_BASE}/v2/q", dict(
                Symbol=normalize_text(ticker), LetterType=58, PageNumber=page, search="true"))
            letters = data['Letters']
            if not letters:
                break
            page_ids = {str(letter.get('TracingNo')) for letter in letters if letter.get('TracingNo')}
            if page_ids and page_ids <= seen:
                break
            seen.update(page_ids)
            for letter in letters:
                meta = monthly_metadata(letter, ticker)
                if not meta:
                    continue
                prior = existing.get(meta['trace'])
                if prior and not (prior == 'source_only' and retry_source_only):
                    stats['skipped'] += 1
                    continue
                try:
                    raw = await self.http.get_html(meta['url']) if meta['url'] else ""
                    tables, unit = parse_monthly_page(raw)
                    status = 'tables' if tables else 'source_only'
                    await asyncio.to_thread(self._save, symbol_id, meta, status, tables, unit)
                    existing[meta['trace']] = status
                    stats[status] += 1
                except CodalRateLimitError:
                    raise
                except Exception:
                    stats['failed'] += 1
                    logger.exception('Monthly report failed: ticker=%s tracing=%s', ticker, meta['trace'])
        logger.info('Monthly sync %s: %s', ticker, stats)
        return stats

    async def run(self, ticker=None, limit=None, pages=1, retry_source_only=False):
        symbols = await asyncio.to_thread(self._symbols, ticker, limit)
        if not symbols:
            logger.warning('No matching active symbol in SQL Server: %s', ticker or '(all)')
            return False
        ok = True
        for symbol_id, symbol in symbols:
            try:
                stats = await self.sync_symbol(symbol_id, symbol, pages, retry_source_only)
                ok = ok and not stats['failed']
            except CodalRateLimitError as exc:
                logger.warning('Monthly sync stopped for Codal cooldown (%ds).', exc.wait_seconds)
                return False
            except Exception:
                logger.exception('Monthly sync failed for %s', symbol)
                ok = False
        return ok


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
