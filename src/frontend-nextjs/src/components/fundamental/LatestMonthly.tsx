import Link from 'next/link';
import { fetchLatestMonthly, fetchMonthly, faDigits, publishedLabel, type MonthlyReportDetail } from '@/lib/monthly-reports';
import { monthlyReportPath } from '@/lib/stock-links';
import { MonthlyTable } from './MonthlyTable';

export async function LatestMonthly({ isin }: { isin: string }) {
  try {
    const [latest] = await fetchLatestMonthly([isin]);
    if (!latest) return <p>برای این سهم گزارش ماهانه‌ای ثبت نشده است.</p>;
    const report = latest.extractionStatus === 'tables' ? await fetchMonthly<MonthlyReportDetail>(`/${latest.tracingNo}`).catch(() => null) : null;
    return <>
      <Link prefetch={false} href={monthlyReportPath(latest.tracingNo)} className="text-teal-300 hover:underline">{faDigits(latest.title)} · مشاهده گزارش کامل</Link>
      <p className="text-sm">پایان دوره: <bdi>{faDigits(latest.periodEnd)}</bdi> · انتشار: <bdi>{publishedLabel(latest.publishedAt)}</bdi> {latest.isCorrection && ' · اصلاحیه'}</p>
      {report?.unitNote && <p>{faDigits(report.unitNote)}</p>}
      {report?.tables.length ? <details><summary className="cursor-pointer text-teal-200">جدول‌های فعالیت ماهانه و تجمعی</summary>
        {report.tables.map((table,i) => <MonthlyTable key={i} table={table} index={i}/>)}
      </details> : <p>{latest.extractionStatus === 'source_only' ? 'جدول استخراج نشده است؛ منبع کدال را در گزارش کامل ببینید.' : 'جدول‌ها در دسترس نیستند.'}</p>}
    </>;
  } catch { return <p role="alert">دریافت گزارش ماهانه ممکن نشد.</p>; }
}
