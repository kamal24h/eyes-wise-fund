import { connection } from 'next/server';
import { Metadata } from 'next';
import { MarketOverviewClient } from '@/components/market/MarketOverviewClient';
import { MarketTick, SymbolInfo } from '@/types/market';

export const metadata: Metadata = {
  title: 'تابلو زنده اطلاعات بازار و دیده‌بان بورس | آیزوایزفاند',
  description: 'رصد لحظه‌ای قیمت سهام، حجم معاملات، قدرت خریدار به فروشنده و فیلترهای تابلوخوانی بازار بورس',
};

const getApiBaseUrl = () =>
  process.env.INTERNAL_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:5000';

async function fetchInitialMarketData(): Promise<{
  symbols: SymbolInfo[];
  ticks: MarketTick[];
}> {
  const baseUrl = getApiBaseUrl();

  try {
    // 1. دریافت لیست نمادهای فعال از SQL Server
    const symbolsRes = await fetch(`${baseUrl}/api/symbols`, {
      next: { revalidate: 60 },
    });

    if (!symbolsRes.ok) {
      return { symbols: [], ticks: [] };
    }

    const symbols: SymbolInfo[] = await symbolsRes.json();
    if (symbols.length === 0) {
      return { symbols: [], ticks: [] };
    }

    // 2. دریافت وضعیت زنده تمام نمادها از Redis در یک درخواست دسته‌ای
    const isins = symbols.map((s) => s.isin);
    const ticksRes = await fetch(`${baseUrl}/api/symbols/watchlist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(isins),
      cache: 'no-store',
    });

    const ticks: MarketTick[] = ticksRes.ok ? await ticksRes.json() : [];
    return { symbols, ticks };
  } catch {
    return { symbols: [], ticks: [] };
  }
}

export default async function MarketPage() {
  await connection();
  const { symbols, ticks } = await fetchInitialMarketData();

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-xl font-extrabold text-white md:text-2xl">
          تابلو زنده اطلاعات بازار
        </h1>
        <p className="mt-1 text-xs text-slate-400 md:text-sm">
          به‌روزرسانی لحظه‌ای قیمت‌ها، حجم معاملات و رصد ورود پول هوشمند از طریق جریان باینری بازار
        </p>
      </div>

      <MarketOverviewClient initialSymbols={symbols} initialTicks={ticks} />
    </div>
  );
}