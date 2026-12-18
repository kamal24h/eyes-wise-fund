import { connection } from 'next/server';
import { Metadata } from 'next';
import { TechnicalOverviewClient } from '@/components/technical/TechnicalOverviewClient';
import { MarketTick, SymbolInfo } from '@/types/market';

export const metadata: Metadata = {
  title: 'تحلیل تکنیکال و مشخصات تابلو نمادها | آیزوایزفاند',
  description: 'جدول جامع نمادهای بورس و فرابورس، نسبت P/E، حجم مبنا، سهام شناور و دسترسی سریع به نمودارهای تکنیکال',
};

const getApiBaseUrl = () =>
  process.env.INTERNAL_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:5000';

async function fetchTechnicalSymbolsData(): Promise<{
  symbols: SymbolInfo[];
  ticks: MarketTick[];
}> {
  const baseUrl = getApiBaseUrl();

  try {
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

export default async function TechnicalAnalysisPage() {
  await connection();
  const { symbols, ticks } = await fetchTechnicalSymbolsData();

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-xl font-extrabold text-white md:text-2xl">
          تحلیل تکنیکال و مشخصات جامع نمادها
        </h1>
        <p className="mt-1 text-xs text-slate-400 md:text-sm">
          مشاهده اطلاعات پایه، حجم مبنا، درصد سهام شناور، نسبت P/E لحظه‌ای و ورود به فضای نمودارهای تکنیکال هر نماد
        </p>
      </div>

      <TechnicalOverviewClient initialSymbols={symbols} initialTicks={ticks} />
    </div>
  );
}