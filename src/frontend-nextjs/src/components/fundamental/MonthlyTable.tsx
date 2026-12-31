'use client';

import { useState } from 'react';
import { SortableTableHeader } from './SortableTableHeader';
import { compareSortValues, nextSort, type SortState } from '@/lib/table-sort';
import type { MonthlyReportDetail } from '@/lib/monthly-reports';

const fa = (s: string) => s.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
const keyValue = (text: string) => {
  const s = text.trim().replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) & 15));
  if (!s || /^[-–—]+$/.test(s)) return null;
  const n = s.replace(/[٬,\s]/g, '').replace('٫', '.').replace('−', '-').replace(/[٪%]$/, '').replace(/^\((.*)\)$/, '-$1');
  return /^[-+]?\d+(\.\d+)?$/.test(n) ? Number(n) : s;
};

export function MonthlyTable({ table, index }: { table: MonthlyReportDetail['tables'][number]; index: number }) {
  const [sort, setSort] = useState<SortState<string>>(null);
  const title = fa(table.title || `جدول ${index + 1}`);
  // Only reorder rectangular records. Merged/grouped rows and totals keep their published positions.
  const dataStart = table.rows.findIndex(row => row.some(cell => !cell.header));
  const header = dataStart === 1 ? table.rows[0] : undefined;
  const flat = header && table.rows.every(row => row.length === header.length && row.every(cell => cell.rowSpan === 1 && cell.colSpan === 1));
  const body = table.rows.slice(1).map((row, id) => ({ row, id }));
  const fixed = ({ row }: typeof body[number]) => row.every(c => c.header || !c.text.trim()) || /(?:^|\s)(?:جمع\s*کل|جمع|مجموع)(?:\s|$)/.test(row[0]?.text.trim() || '');
  const movable = flat ? body.filter(row => !fixed(row)) : [];
  if (sort && movable.length > 1) movable.sort((a, b) => compareSortValues(keyValue(a.row[Number(sort.key)].text), keyValue(b.row[Number(sort.key)].text), sort.direction));
  const interactive = flat && movable.length > 1;
  let at = 0;
  const render = (row: typeof table.rows[number], id: number) => <tr key={id} className="odd:bg-slate-950/40">{row.map((cell, i) => {
    const Tag = cell.header ? 'th' : 'td';
    return <Tag key={i} colSpan={cell.colSpan} rowSpan={cell.rowSpan} className="min-w-24 border border-slate-800 px-3 py-2 align-top"><bdi>{fa(cell.text)}</bdi></Tag>;
  })}</tr>;
  return <section className="space-y-2 rounded-xl border border-slate-800 bg-slate-900 p-3">
    <h3 className="font-semibold">{title}</h3>
    <div className="overflow-x-auto"><table aria-label={title} className="min-w-full border-collapse text-right text-sm">
      {interactive && <thead><tr>{header!.map((cell, i) => <SortableTableHeader key={i} className="min-w-24 border border-slate-800 px-3 py-2"
        label={fa(cell.text || `ستون ${i + 1}`)} direction={sort?.key === String(i) ? sort.direction : undefined}
        onClick={() => setSort(current => nextSort(current, String(i)))} />)}</tr></thead>}
      <tbody>{interactive ? body.map(item => {
        const { row, id } = fixed(item) ? item : movable[at++];
        return render(row, id);
      }) : table.rows.map(render)}</tbody>
    </table></div>
  </section>;
}
