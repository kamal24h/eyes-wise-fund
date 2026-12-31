import json
import unittest
from unittest.mock import AsyncMock, Mock

from app.codal.http_client import CodalRateLimitError
from app.codal.monthly_parser import parse_monthly_page
from app.codal.monthly_sync import MonthlyActivitySync, monthly_metadata


def letter(trace=150001, **fields):
    return dict({"TracingNo": trace, "Symbol": "فولاد",
                 "Title": "گزارش فعالیت ماهانه دوره ۱ ماهه منتهی به ۱۴۰۵/۰۷/۳۰",
                 "Url": "/Reports/Decision.aspx?id=1&amp;x=2",
                 "ExcelUrl": "https://excel.codal.ir/service/Excel/GetAll/1/0",
                 "PublishDateTime": "۱۴۰۵/۰۸/۰۶ ۱۶:۰۰:۲۱"}, **fields)


LEGACY = """<div><p>کلیه مبالغ به میلیون ریال است</p>
<table id='monthly'><caption>محصولات</caption><thead>
<tr><th colspan='3'>فعالیت ناشر</th></tr>
<tr><th>محصول</th><th>فروش ماه</th><th>فروش تجمعی</th></tr></thead>
<tbody><tr><td>ورق</td><td>۰</td><td>۱۵۰</td></tr></tbody></table>
<table hidden><tr><td>مقدار فروش و تولید</td><td>تست</td></tr><tr><td>خالی</td><td>۱</td></tr></table></div>"""


class MonthlyParserTests(unittest.TestCase):
    def test_structured_headers_keep_spans_and_missing_monthly_value(self):
        def cell(row, col, value, **kwargs):
            return dict(rowSequence=row, columnSequence=col, value=value, **kwargs)

        datasource = {"sheets": [{"tables": [{"title_Fa": "فعالیت", "cells": [
            cell(1, 1, 'محصول', cellGroupName='Header', rowSpan=2),
            cell(1, 2, 'فروش', cellGroupName='Header', colSpan=2),
            cell(2, 2, 'این ماه'), cell(2, 3, 'تجمعی'),
            cell(3, 1, 'ورق'), cell(3, 3, 500),
            cell(4, 1, 'پنهان', isVisible=False),
            cell(5, 1, 'میلگرد'), cell(5, 2, 0), cell(5, 3, 100),
        ]}]}]}
        tables, _ = parse_monthly_page('var datasource = ' + json.dumps(datasource) + ';')
        rows = tables[0]['rows']
        self.assertEqual(rows[0][0]['rowSpan'], 2)
        self.assertEqual(rows[0][1]['colSpan'], 2)
        self.assertEqual([c['text'] for c in rows[1]], ['این ماه', 'تجمعی'])
        self.assertEqual([c['text'] for c in rows[2]], ['ورق', '', '500'])
        self.assertEqual([c['text'] for c in rows[3]], ['میلگرد', '0', '100'])
        self.assertEqual(len(rows), 4)

    def test_legacy_html_table_and_unit_note(self):
        tables, unit = parse_monthly_page(LEGACY)
        self.assertEqual(len(tables), 1)
        self.assertEqual(tables[0]['rows'][0][0]['colSpan'], 3)
        self.assertEqual([c['text'] for c in tables[0]['rows'][2]], ['ورق', '0', '150'])
        self.assertEqual(unit, 'کلیه مبالغ به میلیون ریال است')
        self.assertEqual(parse_monthly_page('<p>بدون جدول</p>'), ([], None))

    def test_metadata_validates_period_symbol_and_source(self):
        meta = monthly_metadata(letter(Title=letter()['Title'] + ' (اصلاحیه)'), 'فولاد')
        self.assertEqual(meta['period'], '1405/07/30')
        self.assertEqual(meta['published'].strftime('%Y-%m-%d %H:%M:%S'), '2026-10-28 16:00:21')
        self.assertTrue(meta['correction'])
        self.assertEqual(meta['url'], 'https://codal.ir/Reports/Decision.aspx?id=1&x=2')
        self.assertIsNone(monthly_metadata(letter(Symbol='فملی'), 'فولاد'))
        self.assertIsNone(monthly_metadata(letter(Title=letter()['Title'].replace('۱ ماهه', '۳ ماهه')), 'فولاد'))
        self.assertIsNone(monthly_metadata(letter(Title=letter()['Title'].replace('۰۷/۳۰', '۰۷/۳۱')), 'فولاد'))
        self.assertIsNone(monthly_metadata(letter(Url='//external.example/report'), 'فولاد')['url'])
        self.assertIsNone(monthly_metadata(letter(Url='https://evilcodal.ir/report'), 'فولاد')['url'])


class MonthlySyncTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.http = Mock(get_json=AsyncMock(), get_html=AsyncMock())
        self.worker = MonthlyActivitySync('', self.http)
        self.worker._existing = Mock(return_value={'150001': 'tables'})
        self.worker._save = Mock()

    async def test_pages_deduplication_and_distinct_revision(self):
        self.http.get_json.side_effect = [
            {'Letters': [letter(), letter(150002, Title=letter()['Title'] + ' (اصلاحیه)',
                                          PublishDateTime='۱۴۰۵/۰۸/۰۷ ۰۹:۰۰:۰۰')]},
            {'Letters': [letter(150002), letter(150003)]},
            {'Letters': [letter(150003)]},
        ]
        self.http.get_html.side_effect = [LEGACY, '<p>بدون جدول</p>']
        stats = await self.worker.sync_symbol(42, 'فولاد', pages=5)
        self.assertEqual(stats, dict(tables=1, source_only=1, skipped=2, failed=0))
        self.assertEqual([c.args[1]['PageNumber'] for c in self.http.get_json.await_args_list], [1, 2, 3])
        self.assertEqual(self.http.get_json.await_args.args[1]['LetterType'], 58)
        self.assertTrue(self.worker._save.call_args_list[0].args[1]['correction'])
        self.assertEqual(self.worker._save.call_args_list[1].args[2], 'source_only')

    async def test_bulk_rotates_pages_and_downloads_one_month_across_symbols_first(self):
        def report(trace, symbol, month, **kwargs):
            return letter(trace, Symbol=symbol, Url=f'/Reports/Decision.aspx?id={trace}',
                          Title=letter()['Title'].replace('۰۷/۳۰', f'{month}/۳۰'), **kwargs)

        self.worker._symbols = Mock(return_value=[(42, 'فولاد'), (43, 'فملی'), (44, 'خودرو')])
        letters = {
            ('فولاد', 1): [report(150004, 'فولاد', '۰۶', PublishDateTime='۱۴۰۵/۰۹/۰۱'),
                           report(150001, 'فولاد', '۰۸'), report(150007, 'فولاد', '۰۸')],
            ('فملی', 1): [report(150005, 'فملی', '۰۷')],
            ('خودرو', 1): [],
            ('فولاد', 2): [report(150002, 'فولاد', '۰۸')],
            ('فملی', 2): [report(150006, 'فملی', '۰۸')],
        }
        events = []

        async def search(url, params):
            key = params['Symbol'], params['PageNumber']
            events.append(key)
            return {'Letters': letters[key]}

        async def download(url):
            events.append(int(url.split('id=')[1]))
            return LEGACY

        self.http.get_json.side_effect = search
        self.http.get_html.side_effect = download
        self.assertTrue(await self.worker.run(pages=2))
        self.assertEqual(events, list(letters) + [150007, 150006, 150002, 150005, 150004])
        self.assertEqual(self.worker._save.call_count, 5)

    async def test_rate_limit_is_not_saved_as_source_only(self):
        self.http.get_json.return_value = {'Letters': [letter(150002)]}
        self.http.get_html.side_effect = CodalRateLimitError(120)
        with self.assertRaises(CodalRateLimitError):
            await self.worker.sync_symbol(42, 'فولاد')
        self.worker._save.assert_not_called()

    async def test_retry_source_only_can_upgrade_report(self):
        self.worker._existing.return_value = {'150002': 'source_only'}
        self.http.get_json.return_value = {'Letters': [letter(150002)]}
        self.http.get_html.return_value = LEGACY
        stats = await self.worker.sync_symbol(42, 'فولاد', retry_source_only=True)
        self.assertEqual(stats['tables'], 1)
        self.assertEqual(self.worker._save.call_args.args[2], 'tables')
