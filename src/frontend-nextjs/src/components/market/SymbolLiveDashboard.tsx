'use client';

import { useEffect } from 'react';
import { marketSignalR } from '@/services/signalr/marketSignalR';
import { useMarketStore } from '@/store/useMarketStore';
import { LiveCandlestickChart } from '@/components/charts/LiveCandlestickChart';
import { OrderBookTable } from '@/components/market/OrderBookTable';
import { CandleData, MarketTick, OrderBook, SymbolInfo } from '@/types/market';
import { WatchlistButton } from '@/components/market/WatchlistButton';


interface SymbolLiveDashboardProps {
  symbol: SymbolInfo;
  initialLive: MarketTick | null;
  initialOrderBook: OrderBook | null;
  initialCandles: CandleData[];
}

export function SymbolLiveDashboard({
  symbol,
  initialLive,
  initialOrderBook,
  initialCandles,
}: SymbolLiveDashboardProps) {
  const upsertTick = useMarketStore((state) => state.upsertTick);
  const upsertOrderBook = useMarketStore((state) => state.upsertOrderBook);
  const isConnected = useMarketStore((state) => state.isConnected);

  // انتخابگر دقیق برای آپدیت هدر قیمت فقط با تغییر همین نماد
  const liveTick = useMarketStore((state) => state.ticks[symbol.isin]) ?? initialLive;
  
  useEffect(() => {
    // 1. مقداردهی اولیه Zustand با داده‌های دریافت‌شده از SSR
    if (initialLive) {
      upsertTick(initialLive);
    }
    if (initialOrderBook) {
      upsertOrderBook(initialOrderBook);
    }

    // 2. اتصال به SignalR و عضویت در گروه اختصاصی این نماد (دریافت هم‌زمان Tick و OrderBook)
    let isMounted = true;

    async function connectAndSubscribe() {
      await marketSignalR.start();
      if (isMounted) {
        await marketSignalR.subscribeToSymbol(symbol.isin);
      }
    }

    connectAndSubscribe();

    // 3. لغو عضویت هنگام خروج از صفحه
    return () => {
      isMounted = false;
      marketSignalR.unsubscribeFromSymbol(symbol.isin);
    };
  }, [symbol.isin, initialLive, initialOrderBook, upsertTick, upsertOrderBook]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6" dir="rtl">
      {/* بخش اول: هدر اطلاعات نماد و کارت‌های آماری لحظه‌ای */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/90 p-5 shadow-md md:flex-row md:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-extrabold text-white">{symbol.ticker}</h1>
            <WatchlistButton isin={symbol.isin} ticker={symbol.ticker} />

            <span className="rounded-md bg-slate-800 px-2.5 py-1 font-mono text-xs text-slate-300">
              {symbol.isin}
            </span>
            <span
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs ${
                isConnected
                  ? 'bg-emerald-500/10 text-emerald-400'
                  : 'bg-amber-500/10 text-amber-400'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isConnected ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'
                }`}
              />
              {isConnected ? 'زنده' : 'در حال اتصال...'}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-400">{symbol.companyName}</p>
        </div>

        {/* کارت‌های آماری */}
        <div className="grid grid-cols-3 gap-3 md:gap-4 border-t border-slate-800 pt-4 md:border-t-0 md:pt-0">
          <div className="rounded-lg bg-slate-950/60 px-4 py-2.5 text-center">
            <span className="block text-xs text-slate-400">آخرین قیمت</span>
            <span className="mt-1 block font-mono text-lg font-bold text-white">
              {liveTick ? liveTick.lastPrice.toLocaleString('fa-IR') : '---'}
            </span>
          </div>

          <div className="rounded-lg bg-slate-950/60 px-4 py-2.5 text-center">
            <span className="block text-xs text-slate-400">حجم معاملات</span>
            <span className="mt-1 block font-mono text-lg font-bold text-slate-200">
              {liveTick ? liveTick.volume.toLocaleString('fa-IR') : '---'}
            </span>
          </div>

          <div className="rounded-lg bg-slate-950/60 px-4 py-2.5 text-center">
            <span className="block text-xs text-slate-400">قدرت خریدار</span>
            <span
              className={`mt-1 block font-mono text-lg font-bold ${
                liveTick && liveTick.buyerPower >= 1 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {liveTick && liveTick.buyerPower >= 0 ? liveTick.buyerPower.toFixed(2) : '---'}
            </span>
          </div>
        </div>
      </div>

      {/* بخش دوم: چیدمان دو ستونه (نمودار تکنیکال + جدول ۵ مظنه خرید و فروش) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* ستون اصلی (8 از 12): نمودار کندل‌استیک زنده */}
        <div className="lg:col-span-8">
          <LiveCandlestickChart isin={symbol.isin} initialCandles={initialCandles} />
        </div>

        {/* ستون کناری (4 از 12): جدول ۵ مظنه برتر خرید و فروش */}
        <div className="space-y-6 lg:col-span-4">
          <OrderBookTable isin={symbol.isin} initialOrderBook={initialOrderBook} />

          {/* کارت اطلاعات پایه سهم */}
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-xs shadow-lg">
            <h3 className="mb-3 font-bold text-slate-200">اطلاعات پایه نماد</h3>
            <div className="space-y-2.5">
              <div className="flex justify-between border-b border-slate-800/70 pb-2">
                <span className="text-slate-400">کد صنعت</span>
                <span className="font-mono text-slate-200">{symbol.sectorId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">شناسه بازار</span>
                <span className="font-mono text-slate-200">{symbol.insCode || '—'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}