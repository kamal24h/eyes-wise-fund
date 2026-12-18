import json
import logging
import re
from decimal import Decimal
from html import unescape
from urllib.parse import parse_qsl, urlsplit

from app.codal.http_client import WWW_BASE
from app.codal.normalizer import ACCOUNT_ALIASES, PERSIAN_DIGITS

logger = logging.getLogger('CodalExtractor')


def normalize_text(text):
    text = '' if text is None else str(text)
    return ' '.join(text.translate(PERSIAN_DIGITS).translate(str.maketrans('يىك\u200c', 'ییک ', '\u200e\u200f\ufeff')).split())


def key(text):
    return re.sub(r'[\s،,:()ـ]+', '', normalize_text(text))


FIELDS = {key(alias): name for name, aliases in ACCOUNT_ALIASES.items() for alias in aliases}
FIELDS.update({key(s): 'eps' for s in (
    'سود (زیان) پایه هر سهم (ریال)',
    'سود (زیان) خالص هر سهم (ریال)',
    'سود (زیان) خالص هر سهم',
    'سود (زیان) هر سهم (ریال)',
)})
FIELDS[key('جمع کل دارایی ها')] = 'total_assets'
FIELDS[key('جمع کل بدهی ها')] = 'total_liabilities'


def amount(raw):
    s = normalize_text(raw).replace('−', '-').replace('٫', '.').replace('٬', ',').replace(' ', '')
    if s.startswith('(') and s.endswith(')'):
        s = '-' + s[1:-1]
    if not re.fullmatch(r'[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?', s):
        return None
    return Decimal(s.replace(',', ''))


def split_codal_url(relative_url):
    u = urlsplit(unescape(relative_url))
    return WWW_BASE + '/' + u.path.lstrip('/'), dict(parse_qsl(u.query))


def extract_datasource(html):
    for match in re.finditer(r'\bdatasource\s*=\s*', html, re.I):
        try:
            ds, _ = json.JSONDecoder().raw_decode(html, match.end())
            if isinstance(ds, dict) and ds.get('sheets'):
                return ds
        except ValueError:
            continue
    logger.warning('extract_datasource: no datasource found in HTML (len=%d)', len(html))
    return None


def column(cell):
    seq = cell.get('columnSequence')
    if seq is not None:
        try:
            return int(seq)
        except (TypeError, ValueError):
            pass
    letters = re.match('[A-Z]+', str(cell.get('address', '')).upper())
    n = 0
    for char in letters[0] if letters else '':
        n = n * 26 + ord(char) - 64
    return n


def parse_sheet_metrics(ds, target_metrics):
    end = normalize_text(ds.get('periodEndToDate') or ds.get('toDate'))[:10]
    sheets = ds.get('sheets') or []
    logger.debug(
        'parse_sheet_metrics: end=%r sheets=%d target_fields=%d',
        end, len(sheets), len(target_metrics),
    )
    for sheet in sheets:
        sheet_name = sheet.get('name') or sheet.get('title') or '?'
        tables = sheet.get('tables') or []
        logger.debug('sheet %r: %d tables', sheet_name, len(tables))
        for table in tables:
            rows, notes, dates = {}, set(), {}
            cells = table.get('cells') or []
            logger.debug('table: %d cells', len(cells))
            for c in cells:
                if not isinstance(c, dict):
                    continue
                if str(c.get('isVisible', True)).lower() in ('false', '0'):
                    continue
                col = column(c)
                text = normalize_text(c.get('value'))
                row = c.get('rowSequence')
                if row is None:
                    row = re.sub(r'\D', '', str(c.get('address', '')))
                if 'یادداشت' in text:
                    notes.add(col)
                match = re.search(r'1[34]\d\d/\d\d/\d\d', text)
                if match and (str(c.get('cellGroupName')).lower() == 'header' or key(text) not in FIELDS):
                    dates.setdefault(col, set()).add(match[0])
                rows.setdefault(row, {})[col] = c

            logger.debug('table parsed: %d rows, %d note columns, %d date columns', len(rows), len(notes), len(dates))

            for cells_by_col in rows.values():
                for label, cell in sorted(cells_by_col.items()):
                    label_text = normalize_text(cell.get('value'))
                    field = FIELDS.get(key(label_text))
                    if not field:
                        continue
                    if field not in target_metrics:
                        continue
                    if target_metrics[field] is not None:
                        continue
                    cols = [i for i in sorted(cells_by_col) if i > label and i not in notes]
                    if not cols:
                        continue
                    if dates and end:
                        current = [i for i in cols if end in dates.get(i, ())]
                        if current:
                            cols = current
                        elif cols[0] in dates:
                            continue
                    first = cols[0]
                    if first != label + 1 and label + 1 not in notes and first not in dates:
                        continue
                    raw_val = cells_by_col[first].get('value')
                    val = amount(raw_val)
                    if val is not None:
                        target_metrics[field] = val
                        logger.info('Extracted %s = %s from label=%r (col=%s raw=%r)',
                                    field, val, label_text[:60], first, raw_val)
                    else:
                        logger.debug('Non-numeric value for %s (label=%r raw=%r)', field, label_text[:60], raw_val)