import json
import unittest
from unittest.mock import patch

import httpx

from app.codal.http_client import CodalHttpClient, parse_search
from app.codal.sync_worker import CodalSyncService
from app.codal.statement_extractor import parse_sheet_metrics


class TestCodal(unittest.IsolatedAsyncioTestCase):
    def test_xml(self):
        raw = b'<SearchReportListDto xmlns="urn:codal"><Letters><CodalLetterHeaderDto><HasHtml>false</HasHtml></CodalLetterHeaderDto></Letters></SearchReportListDto>'
        self.assertIs(parse_search(raw)['Letters'][0]['HasHtml'], False)

    def test_missing_current(self):
        metrics = {'revenue': None}
        cells = [{'address': f'{c}1', 'value': v} for c, v in zip('ABC', ['فروش خالص', '', '900'])]
        parse_sheet_metrics({'sheets': [{'tables': [{'cells': cells}]}]}, metrics)
        self.assertIsNone(metrics['revenue'])

    async def test_report(self):
        def handle(request):
            if request.url.host == 'search.codal.ir':
                return httpx.Response(200, json={'Letters': [dict(Symbol='فولاد', TracingNo=123, LetterCode='ن-۱۰',
                    PublishDateTime='۱۴۰۵/۰۷/۳۰ ۱۴:۳۷:۱۳', Url='/Reports/Decision.aspx?abc=1', HasHtml=True)]})
            items = [('جمع دارایی ها', 300), ('جمع بدهی ها', 100), ('جمع حقوق مالکانه', 200)]
            if request.url.params['sheetId'] == '1':
                items = [('فروش خالص', 400), ('سود ناخالص', 70), ('سود عملیاتی', 40), ('سود خالص', 0), ('سود پایه هر سهم', 0)]
            cells = [dict(address=f'{col}{i}', value=v) for i, pair in enumerate(items, 1) for col, v in zip('ABC', (*pair, 999))]
            ds = dict(period=6, yearEndToDate='1405/12/29', isAudited='false', sheets=[dict(tables=[dict(cells=cells)])])
            return httpx.Response(200, text='var datasource = '+json.dumps(ds)+';')

        client = CodalHttpClient(0)
        await client.close()
        async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as mock:
            client._client = mock
            worker = CodalSyncService('', client)
            with patch.object(worker, '_is_tracing_no_exists', return_value=False), patch.object(worker, '_save_report') as save:
                await worker.sync_single_symbol(1, 'فولاد', 1)
                save.assert_called_once()
                report = save.call_args.kwargs
                self.assertFalse(report['is_audited'])
                self.assertEqual(report['metrics']['eps'], 0)
                self.assertIsNone(report['metrics']['tax'])
                self.assertEqual(str(report['publish_date']), '2026-10-22')
