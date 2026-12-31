import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { faDigits, fetchMonthly, monthlyPath, publishedLabel, safeCodalUrl, type MonthlyReportDetail } from '@/lib/monthly-reports';

export const metadata: Metadata = { title: 'جزئیات گزارش فعالیت ماهانه | آیزوایزفاند' };
export const dynamic = 'force-dynamic';

export default async function MonthlyDetailPage({ params }: { params: Promise<{ tracingNo: string }> }) {
  const { tracingNo } = await params;
  if (!/^[1-9][0-9]{0,15}$/.test(tracingNo)) notFound();
  let report: MonthlyReportDetail | null;
  try { report = await fetchMonthly<MonthlyReportDetail>(`/${encodeURIComponent(tracingNo)}`); }
  catch (error) {
    console.error('Monthly report detail unavailable', error);
    return <main dir="rtl" className="mx-auto max-w-7xl space-y-4 p-6">
      <Link href={monthlyPath} className="text-emerald-300">بازگشت به گزارش‌های ماهانه</Link>
      <p role="alert" className="text-amber-200">دریافت جزئیات ممکن نشد. کمی بعد دوباره تلاش کنید.</p>
    </main>;
  }
  if (!report) notFound();
  const links = [
    { label: 'اصل اطلاعیه در کدال', href: safeCodalUrl(report.reportUrl) },
    { label: 'فایل اکسل', href: safeCodalUrl(report.excelUrl) },
    { label: 'فایل PDF', href: safeCodalUrl(report.pdfUrl) },
  ];

  return (
    <main dir="rtl" className="mx-auto max-w-7xl space-y-5 p-4 text-slate-100 md:p-6">
      <Link href={monthlyPath} className="text-sm text-emerald-300 hover:underline">بازگشت به گزارش‌های ماهانه</Link>
      <header className="space-y-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
        <p className="text-sm font-semibold text-emerald-300">{report.ticker} · {report.companyName}</p>
        <h1 className="text-xl font-extrabold md:text-2xl">{faDigits(report.title)}</h1>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-400">
          <span>پایان دوره: <bdi>{faDigits(report.periodEnd)}</bdi></span>
          <span>انتشار: <bdi>{publishedLabel(report.publishedAt)}</bdi></span>
          <span>شمارهٔ پیگیری: <bdi>{faDigits(report.tracingNo)}</bdi></span>
          {report.isCorrection && <span className="text-amber-300">اصلاحیه</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          {links.map(({ label, href }) => href && <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-emerald-300 hover:bg-slate-800">{label}</a>)}
        </div>
      </header>
      {report.unitNote && <p className="rounded-lg border border-slate-800 bg-slate-900 p-3 text-sm text-slate-300">{faDigits(report.unitNote)}</p>}
      {report.tables.length === 0 ? <p className="rounded-lg border border-slate-800 bg-slate-900 p-4 text-sm text-slate-300">
        جدول این گزارش در سامانه استخراج نشده است. در صورت وجود، از لینک منبع کدال یا فایل پیوست استفاده کنید.
      </p> : <>
        <p className="text-sm text-slate-400">مقادیر با واحد و ستون‌های گزارش ناشر نمایش داده می‌شوند. ستون ماه و ستون تجمعی را جداگانه بخوانید.</p>
        {report.tables.map((table, index) => <section key={index} className="space-y-2 rounded-xl border border-slate-800 bg-slate-900 p-3">
          <h2 className="font-semibold">{faDigits(table.title || `جدول ${index + 1}`)}</h2>
          <div className="overflow-x-auto">
            <table aria-label={table.title || `جدول ${faDigits(String(index + 1))}`} className="min-w-full border-collapse text-right text-sm">
              <tbody>
                {table.rows.map((row, rowIndex) => <tr key={rowIndex} className="odd:bg-slate-950/40">
                  {row.map((cell, colIndex) => {
                    const Tag = cell.header ? 'th' : 'td';
                    return <Tag key={colIndex} colSpan={cell.colSpan} rowSpan={cell.rowSpan} className="min-w-24 border border-slate-800 px-3 py-2 align-top">
                      <bdi>{faDigits(cell.text)}</bdi>
                    </Tag>;
                  })}
                </tr>)}
              </tbody>
            </table>
          </div>
        </section>)}
      </>}
    </main>
  );
}
