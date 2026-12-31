'use client';

import { useEffect } from 'react';
import { useTableSort } from '@/lib/use-table-sort';
import { SortableTableHeader } from '@/components/fundamental/SortableTableHeader';
import { marketSignalR } from '@/services/signalr/marketSignalR';
import { useMarketStore } from '@/store/useMarketStore';
import { WatchlistRow } from '@/components/market/WatchlistRow';
import { SymbolInfo } from '@/types/market';

export function WatchlistTable({ initialSymbols = [] }: { initialSymbols?: SymbolInfo[] }) {
  const setInitialTicks = useMarketStore((state) => state.setInitialTicks);

  useEffect(() => {
    if (!initialSymbols || initialSymbols.length === 0) return;

    const isins = initialSymbols.map((s) => s.isin);

    async function initRealtime() {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/symbols/watchlist`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(isins),
        });
        if (res.ok) {
          const initialTicks = await res.json();
          setInitialTicks(initialTicks);
        }

        await marketSignalR.start();
        await marketSignalR.subscribeToWatchlist(isins);
      } catch (err) {
        console.error('Failed to init watchlist realtime:', err);
      }
    }

    initRealtime();
  }, [initialSymbols, setInitialTicks]);

  const tickMap = useMarketStore(state => state.ticks);
  const sorted = useTableSort(initialSymbols, [
    { label: 'نماد', value: s => s.ticker },
    { label: 'نام شرکت', value: s => s.companyName },
    { label: 'آخرین قیمت', value: s => tickMap[s.isin]?.lastPrice },
    { label: 'حجم معاملات', value: s => tickMap[s.isin]?.volume },
    { label: 'قدرت خریدار', value: s => { const power = tickMap[s.isin]?.buyerPower; return power >= 0 ? power : null; } },
  ]);
  return (
    <table className="w-full text-right border-collapse">
      <thead>
        <tr className="text-slate-400 text-sm border-b border-slate-700">
          {sorted.headers.map(header => <SortableTableHeader key={header.label} {...header} className="py-3 px-4" />)}
        </tr>
      </thead>
      <tbody>
        {initialSymbols.length === 0 ? (
          <tr>
            <td colSpan={5} className="py-8 text-center text-slate-400">
              در حال دریافت اطلاعات نمادها یا دیده‌بان خالی است...
            </td>
          </tr>
        ) : (
          sorted.rows.map((symbol) => (
            <WatchlistRow key={symbol.isin} symbol={symbol} />
          ))
        )}
      </tbody>
    </table>
  );
}