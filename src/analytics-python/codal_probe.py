"""Place beside requirements.txt and run python codal_probe.py فولاد. No SQL writes."""
import asyncio
import sys
import traceback
from pathlib import Path
from importlib.metadata import version, PackageNotFoundError
from app.codal.sync_worker import CodalSyncService
from app.codal.http_client import CodalHttpClient
from app.codal.statement_extractor import extract_datasource


class ProbeHttp(CodalHttpClient):
    stage = 'HOOK_SETUP'
    reached_save = False

    async def trace_response(self, response):
        print(self.stage, 'HTTP:', response.status_code, 'type:', response.headers.get('content-type'), 'retry-after:', response.headers.get('retry-after'))

    async def get_json(self, url, params=None):
        self.stage = 'SEARCH'
        result = await super().get_json(url, params)
        print('search keys:', list(result)[:25] if isinstance(result, dict) else type(result).__name__)
        if not isinstance(result, dict) or not isinstance(result.get('Letters'), list):
            raise ValueError('Missing or invalid Letters')
        print('letters:', len(result['Letters']))
        candidates = [x for x in result['Letters'] if isinstance(x, dict) and x.get('TracingNo') and x.get('Url') and (x.get('HasHtml') or 'Decision.aspx' in x['Url'])]
        print('eligible:', len(candidates))
        self.stage = 'NO_ELIGIBLE_REPORT' if result['Letters'] else 'EMPTY_SEARCH'
        if candidates:
            print('title:', candidates[0].get('Title'), 'code:', candidates[0].get('LetterCode'))
        return {**result, 'Letters': candidates[:1], 'Page': 1}

    async def get_html(self, url, params=None):
        self.stage = 'FIRST_HTML' if not hasattr(self, 'first_ds') else 'BALANCE_HTML'
        text = await super().get_html(url, params)
        ds = extract_datasource(text)
        if self.stage == 'FIRST_HTML':
            self.first_ds = ds
        else:
            self.balance_ds = ds
            print('identical datasource:', ds == self.first_ds)
        self.stage += '_PARSE' if ds else '_NO_DATASOURCE'
        print('sheet:', (params or {}).get('sheetId', 'default'), 'chars:', len(text), 'datasource:', bool(ds))
        if ds:
            print('period:', ds.get('period'), 'yearEndToDate:', ds.get('yearEndToDate'), 'sheets:', len(ds.get('sheets') or []))
        return text


class Probe(CodalSyncService):
    def _is_tracing_no_exists(self, tracing_no):
        print('eligible tracing:', tracing_no)
        return False

    def _save_report(self, **kwargs):
        self.http.reached_save = True
        print('DRY RUN, no SQL. Unverified metrics:', {k: str(v) for k, v in kwargs['metrics'].items()})


async def main():
    http = ProbeHttp(min_interval=5)
    try:
        for package in ('httpx', 'jdatetime', 'lxml'):
            try:
                print(package, version(package))
            except PackageNotFoundError:
                print(package, 'unknown')
        http._client.event_hooks['response'].append(http.trace_response)
        http.stage = 'WORKER_INIT'
        worker = Probe('', http)
        http.stage = 'WORKER_CALL'
        await worker.sync_single_symbol(0, sys.argv[1] if len(sys.argv)>1 else 'فولاد', 1)
        if not http.reached_save or not getattr(http, 'balance_ds', None):
            print('INCOMPLETE:', http.stage)
            raise SystemExit(2)
        print('REACHED_SAVE: no SQL executed; financial accuracy not verified')
    except Exception as exc:
        response = getattr(exc, 'response', None)
        print('stage:', http.stage, 'error:', type(exc).__name__, 'HTTP:', getattr(response, 'status_code', None), 'wait:', getattr(exc, 'wait_seconds', None))
        for frame in traceback.extract_tb(exc.__traceback__):
            print(Path(frame.filename).name, frame.lineno, frame.name)
        if isinstance(exc, AttributeError):
            print('object type:', type(exc.obj).__name__, 'missing attribute:', exc.name)
        raise SystemExit(1) from None
    finally:
        await http.close()


if __name__ == '__main__':
    asyncio.run(main())
