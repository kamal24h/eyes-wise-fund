'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CandlestickChart, Layers, Search } from 'lucide-react';
import { marketSignalR } from '@/services/signalr/marketSignalR';
import { useMarketStore } from '@/store/useMarketStore';
import { MarketTick, SymbolInfo } from '@/types/market';

interface TechnicalOverviewClientProps {
  initialSymbols: SymbolInfo[];
  initialTicks: MarketTick[];
}

export function TechnicalOverviewClient({
  initialSymbols,
  initialTicks,
}: TechnicalOverviewClientProps) {
  const [search, setSearch] = useState('');
  const [selectedSector, setSelectedSector] = useState<string>('ALL');

  const setInitialTicks = useMarketStore((state) => state.setInitialTicks);
  const ticks = useMarketStore((state) => state.ticks);

  useEffect(() => {
    if (initialTicks.length > 0) {
      setInitialTicks(initialTicks);
    }

    const isins = initialSymbols.map((s) => s.isin);
    let isMounted = true;

    async function connectStream() {
      await marketSignalR.start();
      if (isMounted && isins.length > 0) {
        await marketSignalR.subscribeToWatchlist(isins);
      }
    }

    connectStream();
    return () => {
      isMounted = false;
    };
  }, [initialSymbols, initialTicks, setInitialTicks]);

  // استخراج لیست یکتای صنایع موجود برای فیلتر کشویی
  const sectors = useMemo(() => {
    const names = new Set<string>();
    initialSymbols.forEach((s) => {
      if (s.sectorName) names.add(s.sectorName);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'fa'));
  }, [initialSymbols]);

  const filteredSymbols = useMemo(() => {
    const q = search.trim();
    return initialSymbols.filter((s) => {
      const matchesSearch =
        !q ||
        s.ticker.includes(q) ||
        s.companyName.includes(q) ||
        s.isin.toLowerCase().includes(q.toLowerCase());

      const matchesSector =
        selectedSector === 'ALL' || s.sectorName === selectedSector;

      return matchesSearch && matchesSector;
    });
  }, [initialSymbols, search, selectedSector]);

  // 1 میلیارد تومان = 10^10 ریال | 1 همت = 10^13 ریال
  const formatMarketCapHemmat = (rialValue: number) => {
    if (!rialValue || rialValue <= 0) return '---';
    const hemmat = rialValue / 10_000_000_000_000;
    if (hemmat >= 1) {
      return `${hemmat.toLocaleString('fa-IR', { maximumFractionDigits: 1 })} همت`;
    }
    const billionToman = rialValue / 10_000_000_000;
    return `${billionToman.toLocaleString('fa-IR', { maximumFractionDigits: 0 })} م.ت`;
  };

  return (
    <div className="space-y-6">
      {/* نوار جستجو و انتخاب گروه صنعت */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900 p-4 md:flex-row md:items-center">
        <div className="relative w-full md:w-80">
          <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="جستجوی نماد، شرکت یا ISIN..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-3 pr-9 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2.5">
          <Layers className="h-4 w-4 text-slate-400" />
          <select
            value={selectedSector}
            onChange={(e) => setSelectedSector(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            <option value="ALL">همه گروه‌های صنعت ({initialSymbols.length})</option>
            {sectors.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* جدول جامع نمادها و پارامترهای تکنیکال و بنیادی تابلو */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900 shadow-lg">
        <table className="w-full text-right text-xs">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
              <th className="px-4 py-3.5 font-semibold">نماد / گروه صنعت</th>
              <th className="px-4 py-3.5 font-semibold">قیمت زنده (ریال)</th>
              <th className="px-4 py-3.5 font-semibold">حجم مبنا</th>
              <th className="px-4 py-3.5 font-semibold">شناور آزاد</th>
              <th className="px-4 py-3.5 font-semibold">EPS برآوردی</th>
              <th className="px-4 py-3.5 font-semibold">P/E سهم / گروه</th>
              <th className="px-4 py-3.5 font-semibold">ارزش بازار</th>
              <th className="px-4 py-3.5 text-center font-semibold">نمودار تکنیکال</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {filteredSymbols.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-slate-500">
                  نمادی مطابق با فیلتر انتخاب‌شده یافت نشد.
                </td>
              </tr>
            ) : (
              filteredSymbols.map((sym) => {
                const liveTick = ticks[sym.isin];
                const price = liveTick?.lastPrice ?? 0;

                // محاسبه P/E لحظه‌ای بر اساس قیمت زنده و EPS برآوردی
                const livePe =
                  price > 0 && sym.estimatedEps && sym.estimatedEps > 0
                    ? (price / sym.estimatedEps).toFixed(2)
                    : '---';

                const marketCap = price > 0 && sym.totalShares > 0 ? price * sym.totalShares : 0;

                return (
                  <tr key={sym.isin} className="transition-colors hover:bg-slate-800/40">
                    <td className="px-4 py-3.5">
                      <Link
                        href={`/symbols/${sym.isin}`}
                        className="font-bold text-white hover:text-emerald-400"
                      >
                        {sym.ticker}
                      </Link>
                      <span className="mt-0.5 block text-[11px] text-slate-400">
                        {sym.companyName}
                      </span>
                      {sym.sectorName && (
                        <span className="mt-1 inline-block rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                          {sym.sectorName}
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3.5 font-mono text-sm font-bold text-slate-100">
                      {price > 0 ? price.toLocaleString('fa-IR') : '---'}
                    </td>

                    <td className="px-4 py-3.5 font-mono text-slate-300">
                      {sym.baseVolume > 0 ? sym.baseVolume.toLocaleString('fa-IR') : '---'}
                    </td>

                    <td className="px-4 py-3.5 font-mono text-slate-300">
                      {sym.freeFloatPercent != null ? `${sym.freeFloatPercent}٪` : '---'}
                    </td>

                    <td className="px-4 py-3.5 font-mono text-slate-200">
                      {sym.estimatedEps != null ? sym.estimatedEps.toLocaleString('fa-IR') : '---'}
                    </td>

                    <td className="px-4 py-3.5 font-mono">
                      <span className="font-bold text-emerald-400">{livePe}</span>
                      <span className="mx-1 text-slate-600">/</span>
                      <span className="text-slate-400">
                        {sym.sectorPe != null ? sym.sectorPe.toFixed(2) : '---'}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 font-mono text-slate-300">
                      {formatMarketCapHemmat(marketCap)}
                    </td>

                    <td className="px-4 py-3.5 text-center">
                      <Link
                        href={`/symbols/${sym.isin}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 font-medium text-emerald-400 transition-colors hover:bg-emerald-500/20"
                      >
                        <CandlestickChart className="h-3.5 w-3.5" />
                        <span>چارت و عمق</span>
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