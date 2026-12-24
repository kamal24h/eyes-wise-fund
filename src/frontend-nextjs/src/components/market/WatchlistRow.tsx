'use client';

import { useEffect, useRef, useState } from 'react';
import { useMarketStore } from '@/store/useMarketStore';
import { SymbolInfo } from '@/types/market';

interface WatchlistRowProps {
  symbol: SymbolInfo;
}

export function WatchlistRow({ symbol }: WatchlistRowProps) {
  // ✅ انتخابگر دقیق: این کامپوننت فقط با تغییر همین نماد دوباره رندر می‌شود
  const tick = useMarketStore((state) => state.ticks[symbol.isin]);

  const prevPriceRef = useRef<number | undefined>(undefined);
  const [flashClass, setFlashClass] = useState('');

  useEffect(() => {
    if (!tick) return;

    if (prevPriceRef.current !== undefined && prevPriceRef.current !== tick.lastPrice) {
      const isUp = tick.lastPrice > prevPriceRef.current;
      setFlashClass(isUp ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400');

      const timer = setTimeout(() => setFlashClass(''), 400);
      return () => clearTimeout(timer);
    }

    prevPriceRef.current = tick.lastPrice;
  }, [tick?.lastPrice]);

  return (
    <tr className="border-b border-slate-800 hover:bg-slate-900/50 transition-colors">
      <td className="py-3 px-4 font-bold text-slate-100">{symbol.ticker}</td>
      <td className="py-3 px-4 text-slate-400 text-sm">{symbol.companyName}</td>
      <td className={`py-3 px-4 font-mono transition-colors duration-300 rounded ${flashClass}`}>
        {tick ? tick.lastPrice.toLocaleString('fa-IR') : '---'}
      </td>
      <td className="py-3 px-4 font-mono text-slate-300">
        {tick ? tick.volume.toLocaleString('fa-IR') : '---'}
      </td>
      <td className="py-3 px-4 font-mono">
        {tick ? (
          <span className={tick.buyerPower >= 1 ? 'text-emerald-400' : 'text-rose-400'}>
            {tick.buyerPower >= 0 ? tick.buyerPower.toFixed(2) : '---'}
          </span>
        ) : (
          '---'
        )}
      </td>
    </tr>
  );
}