import { connection } from 'next/server';
import { MarketOverviewClient } from '@/components/market/MarketOverviewClient';
import type { MarketTick, SymbolInfo } from '@/types/market';

export const metadata = { title: 'تابلو زنده اطلاعات بازار | آیزوایزفاند' };

export default async function MarketPage() {
  await connection();
  const base = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  let snapshot: { symbols: SymbolInfo[]; ticks: MarketTick[] };
  try {
    const res = await fetch(`${base}/api/symbols/overview`, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw Error(`HTTP ${res.status}`);
    snapshot = await res.json();
  } catch (error) {
    console.error('Market overview unavailable', error);
    return <p role="alert" className="p-6 text-amber-400">بارگذاری نمای بازار ممکن نشد. اتصال API و Redis را بررسی و صفحه را تازه کنید.</p>;
  }
  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <h1 className="text-xl font-extrabold text-white md:text-2xl">تابلو زنده اطلاعات بازار</h1>
      <p className="text-xs text-slate-400">خط تیره یعنی داده در دسترس نیست. حجم صفر یعنی منبع داده برای این نماد حجم صفر گزارش کرده است.</p>
      <MarketOverviewClient initialSymbols={snapshot.symbols} initialTicks={snapshot.ticks} />
    </div>
  );
}
