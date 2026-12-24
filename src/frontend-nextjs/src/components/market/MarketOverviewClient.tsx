'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpDown,
  Filter,
  Radio,
  Search,
  TrendingUp,
} from 'lucide-react';
import { marketSignalR } from '@/services/signalr/marketSignalR';
import { useMarketStore } from '@/store/useMarketStore';
import { MarketTick, SymbolInfo } from '@/types/market';

interface MarketOverviewClientProps {
  initialSymbols: SymbolInfo[];
  initialTicks: MarketTick[];
}

type SortField = 'ticker' | 'lastPrice' | 'volume' | 'buyerPower';

export function MarketOverviewClient({
  initialSymbols,
  initialTicks,
}: MarketOverviewClientProps) {
  const [search, setSearch] = useState('');
  const [onlySmartMoney, setOnlySmartMoney] = useState(false); // فیلتر قدرت خریدار > 1.2
  const [sortBy, setSortBy] = useState<SortField>('volume');
  const [sortAsc, setSortAsc] = useState(false);

  const setInitialTicks = useMarketStore((state) => state.setInitialTicks);
  const isConnected = useMarketStore((state) => state.isConnected);
  const ticks = useMarketStore((state) => state.ticks);

  useEffect(() => {
    // 1. مقداردهی اولیه Zustand با قیمت‌های خوانده‌شده از Redis در SSR
    if (initialTicks.length > 0) {
      setInitialTicks(initialTicks);
    }

    // 2. اتصال به SignalR و عضویت در گروه تمام نمادهای جدول
    const isins = initialSymbols.map((s) => s.isin);
    let isMounted = true;

    async function initMarketStream() {
      await marketSignalR.start();
      if (isMounted && isins.length > 0) {
        await marketSignalR.subscribeToWatchlist(isins);
      }
    }

    initMarketStream().catch(console.error);

    return () => {
      isMounted = false;
      marketSignalR.unsubscribeWatchlist(isins).catch(console.error);
    };
  }, [initialSymbols, initialTicks, setInitialTicks]);

  // محاسبه آمار خلاصه بالای صفحه بر اساس آخرین تیک‌های زنده
  const marketStats = useMemo(() => {
    const activeTicks = initialSymbols.map(s => ticks[s.isin]).filter(Boolean);
    const totalVolume = activeTicks.reduce((sum, t) => sum + t.volume, 0);
    const strongBuyersCount = activeTicks.filter((t) => t.buyerPower >= 1.2).length;

    return {
      covered: activeTicks.length,
      hasPower: activeTicks.some(t => t.buyerPower >= 0),
      activeCount: initialSymbols.length,
      totalVolume,
      strongBuyersCount,
    };
  }, [ticks, initialSymbols]);

  // فیلتر و مرتب‌سازی لیست نمادها
  const processedSymbols = useMemo(() => {
    const query = search.trim();

    const filtered = initialSymbols.filter((sym) => {
      const matchesQuery =
        !query ||
        sym.ticker.includes(query) ||
        sym.companyName.includes(query) ||
        sym.isin.toLowerCase().includes(query.toLowerCase());

      if (!matchesQuery) return false;

      if (onlySmartMoney) {
        const tick = ticks[sym.isin];
        return tick ? tick.buyerPower >= 1.2 : false;
      }

      return true;
    });

    return filtered.sort((a, b) => {
      const tickA = ticks[a.isin];
      const tickB = ticks[b.isin];

      let comparison = 0;
      if (sortBy === 'ticker') {
        comparison = a.ticker.localeCompare(b.ticker, 'fa');
      } else {
        const valA = tickA ? tickA[sortBy] : -1;
        const valB = tickB ? tickB[sortBy] : -1;
        comparison = valA - valB;
      }

      return sortAsc ? comparison : -comparison;
    });
  }, [initialSymbols, ticks, search, onlySmartMoney, sortBy, sortAsc]);

  const handleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortBy(field);
      setSortAsc(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* کارت‌های خلاصه وضعیت کل بازار */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow-sm">
          <span className="text-xs text-slate-400">تعداد نمادهای فعال</span>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-extrabold text-white">
              {marketStats.activeCount.toLocaleString('fa-IR')}
            </span>
            <span className="flex items-center gap-1.5 text-xs text-emerald-400">
              <Radio className={`h-3.5 w-3.5 ${isConnected ? 'animate-pulse' : 'text-amber-400'}`} />
              {isConnected ? 'جریان داده متصل' : 'در حال اتصال...'} · دارای داده: {marketStats.covered.toLocaleString('fa-IR')}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow-sm">
          <span className="text-xs text-slate-400">مجموع حجم معاملات رصدشده</span>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-extrabold text-slate-100">
              {marketStats.covered ? marketStats.totalVolume.toLocaleString('fa-IR') : '—'}
            </span>
            <span className="text-xs text-slate-500">سهم</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow-sm">
          <span className="text-xs text-slate-400">نمادهای با ورود پول قدرتمند</span>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-extrabold text-emerald-400">
              {marketStats.hasPower ? marketStats.strongBuyersCount.toLocaleString('fa-IR') : '—'}
            </span>
            <span className="flex items-center gap-1 text-xs text-emerald-400/80">
              <TrendingUp className="h-3.5 w-3.5" />
              قدرت خریدار بالای ۱.۲
            </span>
          </div>
        </div>
      </div>

      {/* نوار ابزار جستجو و فیلترهای تابلوخوانی */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900 p-4 md:flex-row md:items-center">
        <div className="relative w-full md:w-80">
          <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="جستجوی نماد، نام شرکت یا کد ISIN..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-3 pr-9 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => setOnlySmartMoney((prev) => !prev)}
            className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
              onlySmartMoney
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400'
                : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            <span>فیلتر ورود پول هوشمند (قدرت خریدار &gt; ۱.۲)</span>
          </button>
        </div>
      </div>

      {/* جدول زنده معاملات بازار */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900 shadow-lg">
        <table className="w-full text-right text-xs">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
              <th className="px-4 py-3.5">
                <button
                  onClick={() => handleSort('ticker')}
                  className="flex items-center gap-1 font-semibold hover:text-white"
                >
                  <span>نماد / شرکت</span>
                  <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-4 py-3.5">
                <button
                  onClick={() => handleSort('lastPrice')}
                  className="flex items-center gap-1 font-semibold hover:text-white"
                >
                  <span>آخرین قیمت (ریال)</span>
                  <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-4 py-3.5">
                <button
                  onClick={() => handleSort('volume')}
                  className="flex items-center gap-1 font-semibold hover:text-white"
                >
                  <span>حجم معاملات</span>
                  <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-4 py-3.5">
                <button
                  onClick={() => handleSort('buyerPower')}
                  className="flex items-center gap-1 font-semibold hover:text-white"
                >
                  <span>قدرت خریدار</span>
                  <ArrowUpDown className="h-3 w-3" />
                </button>
              </th>
              <th className="px-4 py-3.5 text-center font-semibold">نمودار و عمق بازار</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {processedSymbols.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-slate-500">
                  نمادی با مشخصات مورد نظر یافت نشد.
                </td>
              </tr>
            ) : (
              processedSymbols.map((symbol) => {
                const tick = ticks[symbol.isin];
                return (
                  <tr
                    key={symbol.isin}
                    className="transition-colors hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3.5">
                      <Link
                        href={`/full/${encodeURIComponent(symbol.isin)}/${encodeURIComponent(symbol.ticker)}`}
                        prefetch={false}
                        className="font-bold text-white hover:text-emerald-400"
                      >
                        {symbol.ticker}
                      </Link>
                      <span className="mt-0.5 block text-[11px] text-slate-400">
                        {symbol.companyName}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 font-mono text-sm font-bold text-slate-100">
                      {tick ? tick.lastPrice.toLocaleString('fa-IR') : '---'}
                    </td>

                    <td className="px-4 py-3.5 font-mono text-slate-300">
                      {tick ? tick.volume.toLocaleString('fa-IR') : '---'}
                    </td>

                    <td className="px-4 py-3.5 font-mono">
                      {tick && tick.buyerPower >= 0 ? (
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 font-bold ${
                            tick.buyerPower >= 1.2
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : tick.buyerPower >= 1
                              ? 'text-emerald-400'
                              : 'bg-rose-500/10 text-rose-400'
                          }`}
                        >
                          {tick.buyerPower.toFixed(2)}
                        </span>
                      ) : (
                        '---'
                      )}
                    </td>

                    <td className="px-4 py-3.5 text-center">
                      <Link
                        href={`/symbols/${symbol.isin}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-slate-300 transition-colors hover:border-emerald-500/50 hover:text-emerald-400"
                      >
                        مشاهده تابلو
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}