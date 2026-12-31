'use client';

import React from 'react';
import { useTableSort } from '@/lib/use-table-sort';
import { SortableTableHeader } from './SortableTableHeader';

export interface QuarterlyIncomeRow {
  label: string;
  isHighlight?: boolean;
  isMargin?: boolean;
  values: (number | string)[]; // ستون‌ها از جدیدترین فصل به قدیم‌تر
}

export interface ProductMixItem {
  name: string;
  recentShare: number;
  avgShare: number;
  delta: number;
  color: string;
}

interface Props {
  ticker: string;
  companyName: string;
  marketLabel: string;
  peTtm: string;
  lastReportTitle: string;
  marketCapText: string;
  grossMarginRecent: string;
  grossMarginAvg: string;
  periods: string[];
  rows: QuarterlyIncomeRow[];
  productMix: ProductMixItem[];
}

function formatNum(val: number | string): string {
  if (typeof val === 'string') return val;
  const absFormatted = Math.abs(val).toLocaleString('fa-IR', {
    maximumFractionDigits: 1,
  });
  return val < 0 ? `(${absFormatted})` : absFormatted;
}

export function FundamentalOverview({
  ticker,
  companyName,
  marketLabel,
  peTtm,
  lastReportTitle,
  marketCapText,
  grossMarginRecent,
  grossMarginAvg,
  periods,
  rows,
  productMix,
}: Props) {
  const products = useTableSort(productMix, [
    { label: 'شرح محصول', value: p => p.name },
    { label: 'فصل اخیر', value: p => p.recentShare },
    { label: 'میانگین', value: p => p.avgShare },
    { label: 'تغییر (Δ)', value: p => p.delta },
  ]);
  const statement = useTableSort(rows, [
    { label: 'شرح اقلام (میلیارد تومان)', value: row => row.label, className: 'py-3 px-4 text-right font-bold sticky right-0 bg-slate-100 z-10 min-w-[210px]' },
    ...periods.map((period, i) => ({ label: period, value: (row: QuarterlyIncomeRow) => row.values[i], className: `py-3 px-4 text-center font-bold min-w-[115px] ${i === 0 ? 'bg-sky-50 text-sky-900' : ''}` })),
  ]);
  return (
    <div dir="rtl" className="space-y-5 bg-slate-50 text-slate-900 p-4 md:p-6 rounded-2xl border border-slate-200">
      {/* هدر نماد و وضعیت گزارش */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-bold text-slate-900">{ticker}</h1>
          <span className="text-sm font-medium text-slate-600">{companyName}</span>
          <span className="text-xs px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-medium">
            {marketLabel}
          </span>
          <span className="text-xs px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 font-medium">
            P/E سهم (TTM): {peTtm}
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200">
            آخرین گزارش: {lastReportTitle}
          </span>
          <span className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600">
            مبالغ به میلیارد تومان
          </span>
        </div>
      </div>

      {/* نوار شاخص‌های کلیدی (KPI) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center justify-between">
          <span className="text-sm text-slate-500 font-medium">ارزش بازار (مارکت کپ)</span>
          <span className="text-lg font-extrabold text-slate-900">{marketCapText}</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center justify-between">
          <div>
            <div className="text-sm text-slate-500 font-medium">حاشیه سود ناخالص فصل</div>
            <div className="text-xs text-slate-400 mt-0.5">میانگین ۸ فصل: {grossMarginAvg}</div>
          </div>
          <span className="text-lg font-extrabold text-amber-600">{grossMarginRecent}</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center justify-between">
          <span className="text-sm text-slate-500 font-medium">وضعیت پایش کدال</span>
          <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-sky-50 text-sky-700">
            گزارش تفسیری و ماهانه
          </span>
        </div>
      </div>

      {/* ترکیب و سهم سود ناخالص محصولات */}
      <div className="bg-white p-4 md:p-5 rounded-xl border border-slate-200">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-800">
            ترکیب و سهم سود ناخالص محصولات (گزارش تفسیری کدال)
          </h2>
          <span className="text-xs text-slate-400">مقایسه فصل اخیر با میانگین</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 text-xs">
                {products.headers.map((header, i) => <SortableTableHeader key={header.label} {...header} className={`py-2.5 px-3 font-semibold ${i === 0 ? 'text-right' : 'text-center'}`} />)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.rows.map((item) => {
                const isPos = item.delta > 0;
                const isNeg = item.delta < 0;
                return (
                  <tr key={item.name} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-3 font-medium text-slate-800 flex items-center gap-2">
                      <span
                        className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.name}
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold text-slate-900">
                      {item.recentShare.toLocaleString('fa-IR')}٪
                    </td>
                    <td className="py-2.5 px-3 text-center text-slate-600">
                      {item.avgShare.toLocaleString('fa-IR')}٪
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-md text-xs font-bold ${
                          isPos
                            ? 'bg-emerald-50 text-emerald-700'
                            : isNeg
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {isPos ? `+${item.delta.toLocaleString('fa-IR')}٪` : `${item.delta.toLocaleString('fa-IR')}٪`}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* جدول اقلام صورت سود و زیان فصلی */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-800">اقلام صورت سود و زیان فصلی</h2>
          <span className="text-xs text-slate-400">اعداد منفی در پرانتز نمایش داده می‌شوند</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-slate-100/80 text-slate-700 text-xs border-b border-slate-200">
                {statement.headers.map((header, i) => <SortableTableHeader key={i} {...header} />)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {statement.rows.map((row) => (
                <tr
                  key={row.label}
                  className={
                    row.isHighlight
                      ? 'bg-slate-50/90 font-bold text-slate-900'
                      : row.isMargin
                      ? 'text-amber-700 font-semibold bg-amber-50/30'
                      : 'text-slate-700 hover:bg-slate-50/60'
                  }
                >
                  <td
                    className={`py-2.5 px-4 text-right sticky right-0 z-10 ${
                      row.isHighlight ? 'bg-slate-50' : row.isMargin ? 'bg-amber-50/40' : 'bg-white'
                    }`}
                  >
                    {row.label}
                  </td>
                  {row.values.map((val, i) => {
                    const isNegativeNum = typeof val === 'number' && val < 0;
                    return (
                      <td
                        key={`${row.label}-${i}`}
                        className={`py-2.5 px-4 text-center tabular-nums ${
                          isNegativeNum ? 'text-rose-600 font-semibold' : ''
                        } ${i === 0 ? 'bg-sky-50/40 font-semibold' : ''}`}
                      >
                        {formatNum(val)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}