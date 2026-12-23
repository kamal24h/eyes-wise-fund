import { SymbolFundamentalView, type SymbolFundamentalData } from './report-view';

export const dynamic = 'force-dynamic';

function decodeSymbol(raw: string): string {
  try {
    const key = decodeURIComponent(raw).trim();
    return /[/\\\x00-\x1f]/.test(key) || key === '.' || key === '..' ? '' : key;
  } catch {
    return '';
  }
}

async function fetchFundamentalData(isin: string): Promise<SymbolFundamentalData | null> {
  try {
    const baseUrl =
      process.env.INTERNAL_API_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      'http://localhost:5000';
    const res = await fetch(`${baseUrl}/api/fundamental/${encodeURIComponent(isin)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export default async function SymbolFundamentalPage({
  params,
}: {
  params: Promise<{ isin: string }>;
}) {
  const isin = decodeSymbol((await params).isin);
  if (!isin) return <p dir="rtl" className="p-6">نشانی نماد معتبر نیست.</p>;
  const data = await fetchFundamentalData(isin);

  if (!data) {
    return (
      <div dir="rtl" className="p-6 max-w-5xl mx-auto">
        <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-2">
          <h1 className="text-lg font-bold text-slate-800">اطلاعات بنیادی نماد ({isin}) یافت نشد</h1>
          <p className="text-sm text-slate-500">
            گزارش‌های مالی این نماد از کدال هنوز همگام‌سازی نشده یا سرویس تحلیل بنیادی در حال پردازش است.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-6 max-w-7xl mx-auto">
      <SymbolFundamentalView data={data} />
    </div>
  );
}