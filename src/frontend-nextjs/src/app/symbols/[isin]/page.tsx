import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SymbolLiveDashboard } from '@/components/market/SymbolLiveDashboard';
import { CandleData, MarketTick, SymbolInfo } from '@/types/market';

interface SymbolDetailsResponse {
  info: SymbolInfo;
  live: MarketTick | null;
}

interface PageProps {
  params: Promise<{ isin: string }>;
}

// استفاده از آدرس شبکه داخلی داکر در SSR برای سرعت حداکثری
const getApiBaseUrl = () =>
  process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

async function fetchSymbolData(isin: string): Promise<{
  details: SymbolDetailsResponse | null;
  candles: CandleData[];
}> {
  const baseUrl = getApiBaseUrl();

  // دریافت هم‌زمان اطلاعات نماد و تاریخچه 180 روزه کندل‌ها
  const [detailsRes, candlesRes] = await Promise.all([
    fetch(`${baseUrl}/api/symbols/${encodeURIComponent(isin)}`, {
      cache: 'no-store', // دریافت همیشه به‌روز وضعیت زنده از Redis
    }),
    fetch(`${baseUrl}/api/symbols/${encodeURIComponent(isin)}/candles?days=180`, {
      next: { revalidate: 300 }, // کش کردن تاریخچه کندل‌ها به مدت 5 دقیقه
    }),
  ]);

  if (!detailsRes.ok) {
    return { details: null, candles: [] };
  }

  const details: SymbolDetailsResponse = await detailsRes.json();
  const candles: CandleData[] = candlesRes.ok ? await candlesRes.json() : [];

  return { details, candles };
}

// تولید عنوان و توضیحات پویا برای سئو (SEO)
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { isin } = await params;
  const { details } = await fetchSymbolData(isin);

  if (!details) {
    return { title: 'نماد یافت نشد | EyesWiseFund' };
  }

  return {
    title: `قیمت لحظه‌ای و نمودار تکنیکال ${details.info.ticker} (${details.info.companyName}) | EyesWiseFund`,
    description: `مشاهده تابلو معاملات زنده، قدرت خریدار به فروشنده و چارت کندل‌استیک نماد ${details.info.ticker} در بازار بورس.`,
  };
}

export default async function SymbolPage({ params }: PageProps) {
  const { isin } = await params;
  const { details, candles } = await fetchSymbolData(isin);

  if (!details) {
    notFound();
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <SymbolLiveDashboard
        symbol={details.info}
        initialLive={details.live}
        initialCandles={candles}
      />
    </main>
  );
}