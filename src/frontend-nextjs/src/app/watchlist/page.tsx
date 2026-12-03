'use client';

import { useEffect } from 'react';
import { marketSignalR } from '@/services/signalr/marketSignalR';
import { useMarketStore } from '@/store/useMarketStore';
import { WatchlistRow } from '@/components/market/WatchlistRow';
import { SymbolInfo } from '@/types/market';

export default function WatchlistPage({ initialSymbols }: { initialSymbols: SymbolInfo[] }) {
  const setInitialTicks = useMarketStore((state) => state.setInitialTicks);

  useEffect(() => {
    const isins = initialSymbols.map((s) => s.isin);

    async function initRealtime() {
      // 1. دریافت آخرین قیمت از Redis Hash از طریق REST API برای جلوگیری از صفحه خالی
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/symbols/watchlist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isins),
      });
      if (res.ok) {
        const initialTicks = await res.json();
        setInitialTicks(initialTicks);
      }

      // 2. اتصال زنده SignalR و عضویت در گروه نمادها
      await marketSignalR.start();
      await marketSignalR.subscribeToWatchlist(isins);
    }

    initRealtime();
  }, [initialSymbols, setInitialTicks]);

  return (
    <table className="w-full text-right border-collapse">
      <thead>
        <tr className="text-slate-400 text-sm border-b border-slate-700">
          <th className="py-3 px-4">نماد</th>
          <th className="py-3 px-4">نام شرکت</th>
          <th className="py-3 px-4">آخرین قیمت</th>
          <th className="py-3 px-4">حجم معاملات</th>
          <th className="py-3 px-4">قدرت خریدار</th>
        </tr>
      </thead>
      <tbody>
        {initialSymbols.map((symbol) => (
          <WatchlistRow key={symbol.isin} symbol={symbol} />
        ))}
      </tbody>
    </table>
  );
}