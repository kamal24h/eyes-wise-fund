'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock, ExternalLink, FileText, Search, X } from 'lucide-react';
import { FinancialReportItem } from '@/types/fundamental';

export function FinancialReportsClient({
  initialReports,
}: {
  initialReports: FinancialReportItem[];
}) {
  const [search, setSearch] = useState('');
  const [periodFilter, setPeriodFilter] = useState<number | 'ALL'>('ALL');
  const [auditedOnly, setAuditedOnly] = useState(false);
  const [selectedReport, setSelectedReport] = useState<FinancialReportItem | null>(null);

  const filteredReports = useMemo(() => {
    return initialReports.filter((item) => {
      const matchesSearch =
        !search.trim() ||
        item.ticker.includes(search.trim()) ||
        item.companyName.includes(search.trim());

      const matchesPeriod =
        periodFilter === 'ALL' || item.periodMonths === periodFilter;

      const matchesAudit = !auditedOnly || item.isAudited;

      return matchesSearch && matchesPeriod && matchesAudit;
    });
  }, [initialReports, search, periodFilter, auditedOnly]);

  return (
    <div className="space-y-6">
      {/* نوار فیلترها */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900 p-4 md:flex-row md:items-center">
        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="جستجوی نماد یا نام شرکت..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-3 pr-9 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-1 text-xs">
            {[
              { label: 'همه دوره‌ها', value: 'ALL' },
              { label: '۳ ماهه', value: 3 },
              { label: '۶ ماهه', value: 6 },
              { label: '۹ ماهه', value: 9 },
              { label: 'سالانه', value: 12 },
            ].map((tab) => (
              <button
                key={tab.label}
                onClick={() => setPeriodFilter(tab.value as number | 'ALL')}
                className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                  periodFilter === tab.value
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={auditedOnly}
              onChange={(e) => setAuditedOnly(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-0"
            />
            <span>فقط حسابرسی‌شده</span>
          </label>
        </div>
      </div>

      {/* جدول صورت‌های مالی */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900 shadow-lg">
        <table className="w-full text-right text-xs">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
              <th className="px-4 py-3.5 font-semibold">نماد</th>
              <th className="px-4 py-3.5 font-semibold">سال مالی / دوره</th>
              <th className="px-4 py-3.5 font-semibold">وضعیت</th>
              <th className="px-4 py-3.5 font-semibold">درآمد عملیاتی (میلیون ریال)</th>
              <th className="px-4 py-3.5 font-semibold">سود خالص (میلیون ریال)</th>
              <th className="px-4 py-3.5 font-semibold">EPS (ریال)</th>
              <th className="px-4 py-3.5 font-semibold">حاشیه سود</th>
              <th className="px-4 py-3.5 font-semibold">ROE</th>
              <th className="px-4 py-3.5 text-center font-semibold">جزئیات</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {filteredReports.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-slate-500">
                  گزارش مالی منطبق با فیلترهای انتخابی یافت نشد.
                </td>
              </tr>
            ) : (
              filteredReports.map((report) => (
                <tr
                  key={report.id}
                  className="transition-colors hover:bg-slate-800/40"
                >
                  <td className="px-4 py-3.5">
                    {/* ⚠️ لینک به صفحه بنیادی نماد (نه صفحه تکنیکال) */}
                    <Link
                      href={`/fundamental/${report.isin}`}
                      className="font-bold text-white hover:text-emerald-400"
                    >
                      {report.ticker}
                    </Link>
                    <span className="mt-0.5 block text-[11px] text-slate-400">
                      {report.companyName}
                    </span>
                  </td>

                  <td className="px-4 py-3.5 font-mono text-slate-200">
                    {report.fiscalYear} ({report.periodMonths} ماهه)
                  </td>

                  <td className="px-4 py-3.5">
                    {report.isAudited ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" />
                        حسابرسی‌شده
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-[11px] text-amber-400">
                        <Clock className="h-3 w-3" />
                        حسابرسی‌نشده
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-3.5 font-mono text-slate-200">
                    {report.revenue.toLocaleString('fa-IR')}
                  </td>

                  <td
                    className={`px-4 py-3.5 font-mono font-bold ${
                      report.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {report.netProfit.toLocaleString('fa-IR')}
                  </td>

                  <td
                    className={`px-4 py-3.5 font-mono font-bold ${
                      report.eps >= 0 ? 'text-slate-100' : 'text-rose-400'
                    }`}
                  >
                    {report.eps.toLocaleString('fa-IR')}
                  </td>

                  <td className="px-4 py-3.5 font-mono text-slate-300">
                    {report.netProfitMargin.toFixed(1)}٪
                  </td>

                  <td className="px-4 py-3.5 font-mono text-slate-300">
                    {report.roe.toFixed(1)}٪
                  </td>

                  <td className="px-4 py-3.5 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        onClick={() => setSelectedReport(report)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-300 transition-colors hover:border-emerald-500/50 hover:text-emerald-400"
                        title="نمایش خلاصه ترازنامه"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        ترازنامه
                      </button>
                      <Link
                        href={`/fundamental/${report.isin}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-700/50 bg-emerald-500/10 px-2.5 py-1.5 text-emerald-400 transition-colors hover:bg-emerald-500/20"
                        title="مشاهده صفحه کامل بنیادی نماد"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* پنجره نمایش خلاصه ترازنامه و سود و زیان */}
      {selectedReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  خلاصه صورت‌های مالی {selectedReport.ticker}
                </h3>
                <p className="text-xs text-slate-400">
                  دوره {selectedReport.periodMonths} ماهه منتهی به سال مالی {selectedReport.fiscalYear}
                </p>
              </div>
              <button
                onClick={() => setSelectedReport(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="flex justify-between rounded-lg bg-slate-950 p-3">
                <span className="text-slate-400">درآمد عملیاتی (فروش)</span>
                <span className="font-mono font-bold text-white">
                  {selectedReport.revenue.toLocaleString('fa-IR')} م.ریال
                </span>
              </div>
              <div className="flex justify-between rounded-lg bg-slate-950 p-3">
                <span className="text-slate-400">سود ناخالص</span>
                <span className="font-mono font-bold text-slate-200">
                  {selectedReport.grossProfit.toLocaleString('fa-IR')} م.ریال
                </span>
              </div>
              <div className="flex justify-between rounded-lg bg-slate-950 p-3">
                <span className="text-slate-400">سود عملیاتی</span>
                <span className="font-mono font-bold text-slate-200">
                  {selectedReport.operatingProfit.toLocaleString('fa-IR')} م.ریال
                </span>
              </div>
              <div className="flex justify-between rounded-lg bg-slate-950 p-3">
                <span className="text-slate-400">سود خالص</span>
                <span className="font-mono font-bold text-emerald-400">
                  {selectedReport.netProfit.toLocaleString('fa-IR')} م.ریال
                </span>
              </div>
              <div className="my-2 border-t border-slate-800" />
              <div className="flex justify-between rounded-lg bg-slate-950 p-3">
                <span className="text-slate-400">جمع دارایی‌ها</span>
                <span className="font-mono font-bold text-slate-200">
                  {selectedReport.totalAssets.toLocaleString('fa-IR')} م.ریال
                </span>
              </div>
              <div className="flex justify-between rounded-lg bg-slate-950 p-3">
                <span className="text-slate-400">جمع حقوق مالکانه</span>
                <span className="font-mono font-bold text-slate-200">
                  {selectedReport.shareholdersEquity.toLocaleString('fa-IR')} م.ریال
                </span>
              </div>
            </div>

            <div className="mt-5">
              <Link
                href={`/fundamental/${selectedReport.isin}`}
                className="block w-full rounded-lg bg-emerald-600 px-4 py-2 text-center text-sm font-bold text-white transition hover:bg-emerald-500"
              >
                مشاهده صفحه کامل بنیادی نماد
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}