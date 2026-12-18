import json
import re
from decimal import Decimal
from html import unescape
from urllib.parse import parse_qsl, urlsplit

from app.codal.http_client import WWW_BASE
from app.codal.normalizer import ACCOUNT_ALIASES, PERSIAN_DIGITS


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
    for sheet in ds.get('sheets') or []:
        for table in sheet.get('tables') or []:
            rows, notes, dates = {}, set(), {}
            for c in table.get('cells') or []:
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

            for cells in rows.values():
                for label, cell in sorted(cells.items()):
                    field = FIELDS.get(key(cell.get('value')))
                    if not field or field not in target_metrics or target_metrics[field] is not None:
                        continue
                    cols = [i for i in sorted(cells) if i > label and i not in notes]
                    if not cols:
                        continue
                    # Standard Codal sheets: title, optional note, current, comparatives.
                    if dates and end:
                        current = [i for i in cols if end in dates.get(i, ())]
                        if current:
                            cols = current
                        elif cols[0] in dates:
                            continue
                    first = cols[0]
                    if first != label + 1 and label + 1 not in notes and first not in dates:
                        continue
                    val = amount(cells[first].get('value'))
                    if val is not None:
                        target_metrics[field] = val