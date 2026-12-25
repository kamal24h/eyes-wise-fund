"""IME one-day imports. CLI is read-only unless --commit is given."""
import argparse
import asyncio
import json
import logging
import os
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

import httpx
import jdatetime

URLS = {
    'physical': 'https://www.ime.co.ir/subsystems/ime/services/home/imedata.asmx/GetAmareMoamelatList',
    'contracts': 'https://dataapi.ime.co.ir/api/CDC/CDCContracts',
    'cdc': 'https://dataapi.ime.co.ir/api/CDC/CDCTrades',
    'quotes': 'https://cdn.ime.co.ir/getFinancialMarketData',
}
TEHRAN = timezone(timedelta(hours=3, minutes=30))
log = logging.getLogger('ime')


def unpack(data):
    for _ in range(6):
        if isinstance(data, list) and all(isinstance(r, dict) for r in data):
            return data
        if isinstance(data, str):
            data = json.loads(data)
        elif isinstance(data, dict):
            data = next((data[k] for k in ('d','data','Data','items','result','rows') if k in data), None)
        else:
            break
    raise ValueError('Unexpected IME response envelope')


def number(value):
    if value is None or value in ('', '-', '--'):
        return None
    x = Decimal(str(value).replace(',', '').replace('٬', ''))
    if not x.is_finite():
        raise ValueError('Invalid IME number')
    return format(x, 'f')


def check_day(value, day):
    y,m,d = map(int, str(value).split('T')[0].split(' ')[0].replace('-', '/').split('/'))
    actual = jdatetime.date(y,m,d).togregorian() if y < 1700 else date(y,m,d)
    if actual != day:
        raise ValueError('IME returned an unexpected trading date')


def normalize(feed, row, day, config):
    if feed == 'physical':
        check_day(row['date'], day)
        symbol, product, producer = row['Symbol'], row['GoodsName'], row.get('ProducerName')
        fields = dict(price='Price', low='MinPrice', high='MaxPrice', base='ArzeBasePrice',
                      supply='arze', demand='taghaza', volume='Quantity', value='TotalPrice')
        info = {k:number(row.get(v)) for k,v in fields.items()}
        info.update(unit=row.get('Unit'), currency=row.get('Currency'), category=row.get('Category'),
                    seller=row.get('ArzehKonandeh'), contract=row.get('ContractType'),
                    delivery=row.get('DeliveryDate'), hall=row.get('Talar'), offerId=row.get('arzehPk'))
        # Unmatched offers can have Quantity=0 and Price=null.
        if 'Price' not in row or info['volume'] is None:
            raise ValueError('Missing physical price field or quantity')
    elif feed == 'contracts':
        symbol, product, producer = row['Code'], row['Description'], None
        info = dict(contractId=int(row['ID']), online=int(row['IsOnline']))
    else:
        mapping = config['fields']
        producer = None
        if feed == 'cdc':
            check_day(row[mapping['date']], day)
            symbol, product = config['code'], config.get('description')
            info = {k:number(row[mapping[k]]) for k in ('price','volume')}
            if None in info.values():
                raise ValueError('Missing CDC price or volume')
            info['contractId'] = int(config['id'])
        else:
            symbol = row[mapping['symbol']]
            product = row.get(mapping.get('product'))
            info = {k:number(row[mapping[k]]) for k in ('bid','bidVolume','ask','askVolume')}
        for k in ('low','high','close','last','turnover'):
            if k in mapping:
                info[k] = number(row[mapping[k]])
    if not symbol or not str(symbol).strip():
        raise ValueError('Missing symbol')
    return str(symbol).strip(), product, producer, info


def fetch(feed, day, config, commit=False):
    jalali = jdatetime.date.fromgregorian(date=day).strftime('%Y/%m/%d')
    scope, trade_day = 'latest', None
    with httpx.Client(timeout=35) as client:
        if feed == 'physical':
            scope, trade_day = day.isoformat(), day
            response = client.post(URLS[feed], json=dict(Language=8, fari=False, GregorianFromDate=jalali,
                GregorianToDate=jalali, MainCat=0, Cat=0, SubCat=0, Producer=0))
        elif feed == 'contracts':
            response = client.get(URLS[feed])
        elif feed == 'quotes':
            scope = config['tab']
            response = client.get(URLS[feed], params={'param':config['param']})
        else:
            scope, trade_day = f"{int(config['id'])}:{day.isoformat()}", day
            body = json.dumps(config['body'])
            if not any(key in body for key in ('{iso}', '{jalali}')):
                raise ValueError('CDC template must specify one trading day')
            body = body.replace('{iso}', day.isoformat()).replace('{jalali}', jalali)
            response = client.post(URLS[feed], json=json.loads(body))
        response.raise_for_status()
        data = response.json()
    for key in config.get('path', []):
        data = data[key]
    rows = unpack(data)
    print(feed, scope, 'rows:', len(rows), flush=True)
    if not rows:
        return 0
    if not commit:
        print(json.dumps(rows[0], ensure_ascii=False)[:1800])
    batch = []
    for i, row in enumerate(rows):
        symbol, product, producer, info = normalize(feed, row, day, config)
        batch.append((feed,scope,i,trade_day,symbol,product,producer,json.dumps(info,ensure_ascii=False),
                      json.dumps(row,ensure_ascii=False,allow_nan=False)))
    if commit:
        persist(batch)
    return len(batch)


def persist(batch):
    import pyodbc
    from contextlib import closing
    feed, scope = batch[0][:2]
    with closing(pyodbc.connect(os.environ['SQL_CONNECTION_STRING'], autocommit=False)) as conn:
        cur = conn.cursor()
        cur.execute('DELETE FROM Commodity.Reports WITH (HOLDLOCK) WHERE Feed=? AND ScopeKey=?', feed, scope)
        cur.executemany('''INSERT INTO Commodity.Reports
            (Feed,ScopeKey,RowNo,TradeDay,Symbol,Product,Producer,Details,SourceRow)
            VALUES (?,?,?,?,?,?,?,?,?)''', batch)
        conn.commit()


def configs(feed):
    if feed in ('physical','contracts'):
        return [{}]
    return json.loads(os.getenv('IME_'+feed.upper()+'_JSON') or '[]')


async def scheduler():
    if os.getenv('IME_ENABLED','true').lower() != 'true':
        return
    while True:
        today = datetime.now(TEHRAN).date()
        for feed in URLS:
            try:
                jobs = configs(feed)
            except ValueError:
                log.error('Invalid IME config: %s', feed)
                continue
            for config in jobs:
                for offset in (range(3) if feed in ('physical','cdc') else [0]):
                    try:
                        await asyncio.to_thread(fetch, feed, today-timedelta(days=offset), config, True)
                    except Exception as exc:
                        log.error('IME %s offset=%d failed: %s', feed, offset, type(exc).__name__)
                    await asyncio.sleep(2)
        await asyncio.sleep(3600)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('feed', choices=URLS)
    parser.add_argument('--day', type=date.fromisoformat, default=datetime.now(TEHRAN).date())
    parser.add_argument('--commit', action='store_true')
    args = parser.parse_args()
    jobs = configs(args.feed)
    if not jobs:
        parser.error('Missing IME_'+args.feed.upper()+'_JSON')
    for config in jobs:
        fetch(args.feed, args.day, config, args.commit)
