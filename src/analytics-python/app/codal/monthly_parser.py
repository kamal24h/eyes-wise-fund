"""Extract display tables, not financial-statement metrics, from Codal monthly pages."""
from collections import defaultdict
import json
import re
from html import unescape
from itertools import islice

from lxml import etree, html as lxml_html

from app.codal.statement_extractor import normalize_text

MAX_TABLES = 30
MAX_ROWS = 500
MAX_COLUMNS = 100
MAX_TEXT = 1000


def _cell(text, col_span=1, row_span=1, header=False):
    return {"text": normalize_text(text)[:MAX_TEXT], "colSpan": col_span,
            "rowSpan": row_span, "header": header}


def _integer(value, default=0):
    try:
        return int(value)
    except (ValueError, TypeError, OverflowError):
        return default


def _datasource(page):
    for match in re.finditer(r'\bdatasource\s*=\s*', page, re.I):
        try:
            data, _ = json.JSONDecoder().raw_decode(page, match.end())
        except ValueError:
            continue
        if isinstance(data, dict) and isinstance(data.get("sheets"), list):
            return data
    return {}


def _data_tables(data):
    for sheet in data.get("sheets") or []:
        if not isinstance(sheet, dict):
            continue
        for table in sheet.get("tables") or []:
            if not isinstance(table, dict):
                continue
            grid = defaultdict(dict)
            for c in table.get("cells") or []:
                if not isinstance(c, dict):
                    continue
                row = _integer(c.get("rowSequence"), -1)
                col = _integer(c.get("columnSequence"), -1)
                if row < 0 or not 0 <= col <= MAX_COLUMNS:
                    continue
                value = c.get("value")
                if isinstance(value, (dict, list)):
                    continue
                visible = str(c.get("isVisible", True)).lower() not in {"false", "0"}
                grid[row][col] = (value, visible, str(c.get("cellGroupName", "")).lower() == "header",
                                  max(1, _integer(c.get("colSpan"), 1)),
                                  max(1, min(30, _integer(c.get("rowSpan"), 1))))
            visible_rows = {n for n, row in grid.items()
                            if any(visible and normalize_text(value) for value, visible, *_ in row.values())}
            if not visible_rows:
                continue
            visible_cells = [grid[n] for n in visible_rows]
            start = min(min(row) for row in visible_cells)
            end = min(start + MAX_COLUMNS, max(col + c[3] for row in visible_cells for col, c in row.items()))
            use_rows = set(visible_rows)
            for n in visible_rows:
                for _, _, _, _, height in grid[n].values():
                    use_rows.update(range(n + 1, n + height))
            rows = []
            covered_until = {}
            for n in sorted(use_rows)[:MAX_ROWS]:
                cells = []
                col = start
                while col < end:
                    if covered_until.get(col, 0) > n:
                        col += 1
                        continue
                    # Keep sparse positions: never shift a cumulative value into a monthly column.
                    value, visible, header, width, height = grid[n].get(col, ('', True, False, 1, 1))
                    width = min(width, end - col)
                    for other in range(col + 1, col + width):
                        if covered_until.get(other, 0) > n:
                            width = other - col
                            break
                    cells.append(_cell(value if visible else '', width, height, header))
                    for other in range(col, col + width):
                        covered_until[other] = n + height
                    col += width
                rows.append(cells)
            if rows:
                title = table.get("title_Fa") or sheet.get("title_Fa") or table.get("title")
                yield {"title": normalize_text(title)[:MAX_TEXT], "rows": rows}


def _html_tables(page):
    try:
        tree = lxml_html.fromstring(page, parser=lxml_html.HTMLParser(no_network=True))
    except etree.ParserError:
        return
    for table in tree.xpath("//table"):
        if table.xpath("ancestor-or-self::*[@hidden or @aria-hidden='true' or "
                       "contains(translate(@style, ' ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'), 'display:none')]"):
            continue
        direct = table.xpath("./thead/tr | ./tbody/tr | ./tfoot/tr | ./tr")
        caption = normalize_text(" ".join(c.text_content() for c in table.xpath("./caption")))
        attributes = (table.get("id", "") + " " + table.get("class", "")).lower()
        header_text = normalize_text(" ".join(c.text_content() for r in direct[:5]
                                               for c in r.xpath("./th | ./td[not(.//table)]")))
        report_words = ("مقدار", "فروش", "تولید", "دوره", "درآمد", "خسارت", "سپرده", "تسهیلات", "حق بیمه", "محصول")
        if not (re.search(r"product|gv(?:bank|insur|service)|monthly", attributes)
                or sum(word in caption + " " + header_text for word in report_words) >= 2):
            continue
        rows = []
        for row in direct:
            if row.get("hidden") is not None or "display:none" in re.sub(r"\s+", "", row.get("style", "")).lower():
                continue
            cells = []
            for cell in row.xpath("./th[not(.//table)] | ./td[not(.//table)]")[:MAX_COLUMNS]:
                text = " ".join(cell.xpath(".//text()[not(ancestor::script or ancestor::style)]"))
                cells.append(_cell(text,
                                   max(1, min(MAX_COLUMNS, _integer(cell.get("colspan"), 1))),
                                   max(1, min(MAX_ROWS, _integer(cell.get("rowspan"), 1))),
                                   cell.tag == "th" or row.getparent().tag == "thead"))
            if cells:
                rows.append(cells)
                if len(rows) >= MAX_ROWS:
                    break
        if len(rows) > 1:
            yield {"title": caption[:MAX_TEXT], "rows": rows}


def parse_monthly_page(page):
    """Return displayed tables and the publisher's unit note, without guessing standard units."""
    if not page or not page.strip():
        return [], None
    data = _datasource(page)
    tables = list(islice(_data_tables(data), MAX_TABLES))
    if not tables:
        tables = list(islice(_html_tables(page), MAX_TABLES))
    unit = None
    for match in re.finditer(r'>\s*([^<>]{0,120}(?:مبالغ|ارقام)[^<>]{0,120})\s*<', page):
        note = normalize_text(unescape(match[1]))
        if "ریال" in note and len(note) <= 200:
            unit = note
            break
    return tables, unit
