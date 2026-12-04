import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SymbolLiveDashboard } from '@/components/market/SymbolLiveDashboard';
import { CandleData, MarketTick, OrderBook, SymbolInfo } from '@/types/market';

interface SymbolDetailsResponse {
  info: SymbolInfo;
  live: MarketTick | null;
  orderBook: OrderBook | null; // ✅ افزودن وضعیت اولیه صف‌های خرید و فروش
}

interface PageProps {
  params: Promise<{ isin: string }>;
}

const getApiBaseUrl = () =>
  process.env.INTERNAL_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:5000';

async function fetchSymbolData(isin: string): Promise<{
  details: SymbolDetailsResponse | null;
  candles: CandleData[];
}> {
  const baseUrl = getApiBaseUrl();

  const [detailsRes, candlesRes] = await Promise.all([
    fetch(`${baseUrl}/api/symbols/${encodeURIComponent(isin)}`, {
      cache: 'no-store', // دریافت همیشه به‌روز از Redis
    }),
    fetch(`${baseUrl}/api/symbols/${encodeURIComponent(isin)}/candles?days=180`, {
      next: { revalidate: 300 },
    }),
  ]);

  if (!detailsRes.ok) {
    return { details: null, candles: [] };
  }

  const details: SymbolDetailsResponse = await detailsRes.json();
  const candles: CandleData[] = candlesRes.ok ? await candlesRes.json() : [];

  return { details, candles };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { isin } = await params;
  const { details } = await fetchSymbolData(isin);

  if (!details) {
    return { title: 'نماد یافت نشد | آیزوایزفاند' };
  }

  return {
    title: `تابلو معاملات و نمودار ${details.info.ticker} (${details.info.companyName}) | آیزوایزفاند`,
    description: `مشاهده قیمت لحظه‌ای، ۵ مظنه خرید و فروش، قدرت خریدار و چارت کندل‌استیک نماد ${details.info.ticker}.`,
  };
}

export default async function SymbolPage({ params }: PageProps) {
  const { isin } = await params;
  const { details, candles } = await fetchSymbolData(isin);

  if (!details) {
    notFound();
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <SymbolLiveDashboard
        symbol={details.info}
        initialLive={details.live}
        initialOrderBook={details.orderBook}
        initialCandles={candles}
      />
    </div>
  );
}