import type { Metadata } from 'next';
import Link from 'next/link';
import { asciiDigits, faDigits, fetchMonthly, monthlyPath, publishedLabel, type MonthlyReportPage } from '@/lib/monthly-reports';
import { nextSort, type SortState } from '@/lib/table-sort';
import { SortableTableHeader } from '@/components/fundamental/SortableTableHeader';

export const metadata: Metadata = { title: 'گزارش‌های فعالیت ماهانه | آیزوایزفاند' };
export const dynamic = 'force-dynamic';

type QueryValue = string | string[];
type Filters = Partial<Record<'search' | 'month' | 'page' | 'sort' | 'direction', QueryValue>>;
const columns = [
  { key: 'ticker', label: 'نماد / شرکت' },
  { key: 'title', label: 'گزارش' },
  { key: 'periodEnd', label: 'پایان دوره' },
  { key: 'publishedAt', label: 'تاریخ انتشار' },
  { key: 'status', label: 'وضعیت داده' },
] as const;
type MonthlyColumn = typeof columns[number]['key'];
const field = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() || '';
const panel = 'rounded-xl border border-slate-800 bg-slate-900 p-4';
const input = 'mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-slate-100';

export default async function MonthlyReportsPage({ searchParams }: { searchParams: Promise<Filters> }) {
  const filters = await searchParams;
  const search = field(filters.search).slice(0, 100);
  const month = asciiDigits(field(filters.month)).replace(/-/g, '/').replace(/\/(\d)$/, '/0$1');
  const requested = Number(asciiDigits(field(filters.page)));
  const page = Number.isInteger(requested) && requested > 0 && requested <= 10000 ? requested : 1;
  const column = columns.find(({ key }) => key === field(filters.sort));
  const direction = field(filters.direction);
  const sort: SortState<MonthlyColumn> = column && (direction === 'asc' || direction === 'desc')
    ? { key: column.key, direction } : null;
  const suffix = (p: number, order = sort) => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (month) params.set('month', month);
    if (order) {
      params.set('sort', order.key);
      params.set('direction', order.direction);
    }
    if (p > 1) params.set('page', String(p));
    return params.size ? `?${params}` : '';
  };
  const invalidMonth = Boolean(month && !/^1[34]\d{2}\/(0[1-9]|1[0-2])$/.test(month));
  let data: MonthlyReportPage | null = null;
  if (!invalidMonth) {
    try { data = await fetchMonthly<MonthlyReportPage>(suffix(page)); }
    catch (error) { console.error('Monthly reports list unavailable', error); }
  }

  return (
    <main dir="rtl" className="mx-auto max-w-7xl space-y-5 p-4 text-slate-100 md:p-6">
      <header>
        <p className="mb-1 text-xs font-semibold text-emerald-400">تحلیل بنیادی</p>
        <h1 className="text-2xl font-extrabold text-white">گزارش‌های فعالیت ماهانه</h1>
        <p className="mt-2 text-sm leading-7 text-slate-400">اطلاعیه‌های ماهانهٔ شرکت‌ها در کدال و جداول فعالیت آن‌ها؛ جدا از صورت‌های مالی دوره‌ای.</p>
      </header>
      <form action={monthlyPath} className={`${panel} grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end`}>
        {sort && <>
          <input type="hidden" name="sort" value={sort.key} />
          <input type="hidden" name="direction" value={sort.direction} />
        </>}
        <label className="text-sm text-slate-300">نماد یا نام شرکت
          <input name="search" maxLength={100} defaultValue={search} placeholder="مثلاً فولاد" className={input} />
        </label>
        <label className="text-sm text-slate-300">ماه پایان دوره (شمسی)
          <input name="month" dir="ltr" maxLength={7} defaultValue={faDigits(month).slice(0, 7)} placeholder="۱۴۰۵/۰۷" className={input} />
        </label>
        <div className="flex items-center gap-3">
          <button className="min-h-11 rounded-lg bg-emerald-500 px-4 text-sm font-semibold text-slate-950 hover:bg-emerald-400">جست‌وجو</button>
          {(search || month) && <Link href={sort ? `${monthlyPath}?${new URLSearchParams({ sort: sort.key, direction: sort.direction })}` : monthlyPath} className="px-2 text-sm text-slate-300 hover:text-white">پاک‌کردن</Link>}
        </div>
      </form>
      {invalidMonth ? <p role="alert" className={`${panel} text-amber-200`}>ماه شمسی را به شکل ۱۴۰۵/۰۷ وارد کنید.</p>
        : !data ? <p role="alert" className={`${panel} text-amber-200`}>دریافت گزارش‌ها ممکن نشد. کمی بعد دوباره تلاش کنید.</p>
        : !data.items.length ? <p className={`${panel} text-slate-300`}>برای این فیلترها در این صفحه گزارشی پیدا نشد. فیلترها را تغییر دهید یا بعد از همگام‌سازی دوباره بررسی کنید.</p>
        : <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900">
          <table className="w-full min-w-[36rem] text-right text-sm">
            <thead className="bg-slate-950 text-slate-300"><tr>
              {columns.map(({ key, label }) => <SortableTableHeader key={key} label={label}
                direction={sort?.key === key ? sort.direction : undefined}
                href={`${monthlyPath}${suffix(1, nextSort(sort, key))}`} className="px-4 py-3"
              />)}
            </tr></thead>
            <tbody className="divide-y divide-slate-800">
              {data.items.map(report => <tr key={report.tracingNo} className="hover:bg-slate-800/50">
                <td className="px-4 py-3 font-semibold">{report.ticker}<div className="mt-1 text-xs font-normal text-slate-400">{report.companyName}</div></td>
                <td className="px-4 py-3">
                  <Link prefetch={false} href={`${monthlyPath}/${encodeURIComponent(report.tracingNo)}`} className="font-medium text-emerald-300 hover:underline">{faDigits(report.title)}</Link>
                  {report.isCorrection && <span className="mr-2 rounded-md border border-amber-700/50 px-1.5 py-0.5 text-xs text-amber-300">اصلاحیه</span>}
                </td>
                <td className="whitespace-nowrap px-4 py-3"><bdi>{faDigits(report.periodEnd)}</bdi></td>
                <td className="whitespace-nowrap px-4 py-3"><bdi>{publishedLabel(report.publishedAt)}</bdi></td>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-300">{report.extractionStatus === 'tables' ? 'جدول در دسترس' : 'فقط منبع'}</td>
              </tr>)}
            </tbody>
          </table>
        </div>}
      {data && (page > 1 || (data.hasMore && page < 10000)) && <nav aria-label="صفحه‌بندی گزارش‌ها" className="flex items-center gap-4 text-sm">
        {page > 1 && <Link className="rounded-lg border border-slate-700 px-3 py-2 text-emerald-300" href={`${monthlyPath}${suffix(page - 1)}`}>صفحهٔ قبل</Link>}
        <span className="text-slate-300">صفحهٔ {faDigits(String(page))}</span>
        {data.hasMore && page < 10000 && <Link className="rounded-lg border border-slate-700 px-3 py-2 text-emerald-300" href={`${monthlyPath}${suffix(page + 1)}`}>صفحهٔ بعد</Link>}
      </nav>}
    </main>
  );
}
