'use client';

import { useMarketStore } from '@/store/useMarketStore';
import { OrderBook } from '@/types/market';

interface OrderBookTableProps {
  isin: string;
  initialOrderBook: OrderBook | null;
}

export function OrderBookTable({ isin, initialOrderBook }: OrderBookTableProps) {
  // انتخابگر دقیق: فقط با تغییر صف همین نماد رندر می‌شود
  const orderBook = useMarketStore((state) => state.orderBooks[isin]) ?? initialOrderBook;

  const bids = orderBook?.bids ?? [];
  const asks = orderBook?.asks ?? [];

  // محاسبه بیشترین حجم برای رسم نوار پیشرفت عمق بازار (Depth Bar)
  const maxVolume = Math.max(
    1,
    ...bids.map((b) => b.volume),
    ...asks.map((a) => a.volume)
  );

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 shadow-lg" dir="rtl">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-200">۵ مظنه برتر خرید و فروش</h3>
        <span className="text-[11px] text-slate-500">عمق بازار</span>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        {/* ستون تقاضا (خرید) */}
        <div>
          <div className="grid grid-cols-3 border-b border-slate-800 pb-2 text-[11px] text-slate-400">
            <span>تعداد</span>
            <span>حجم</span>
            <span className="text-left text-emerald-400">خرید</span>
          </div>
          <div className="divide-y divide-slate-800/50">
            {Array.from({ length: 5 }).map((_, idx) => {
              const row = bids[idx];
              const depthPct = row ? Math.min(100, (row.volume / maxVolume) * 100) : 0;

              return (
                <div key={`bid-${idx}`} className="relative grid grid-cols-3 py-2 font-mono text-[11px]">
                  {/* نوار عمق بازار سبز */}
                  <div
                    className="pointer-events-none absolute inset-y-0 left-0 bg-emerald-500/10 transition-all duration-200"
                    style={{ width: `${depthPct}%` }}
                  />
                  <span className="relative z-10 text-slate-300">
                    {row ? row.count.toLocaleString('fa-IR') : '-'}
                  </span>
                  <span className="relative z-10 text-slate-200">
                    {row ? row.volume.toLocaleString('fa-IR') : '-'}
                  </span>
                  <span className="relative z-10 text-left font-bold text-emerald-400">
                    {row ? row.price.toLocaleString('fa-IR') : '-'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* ستون عرضه (فروش) */}
        <div>
          <div className="grid grid-cols-3 border-b border-slate-800 pb-2 text-[11px] text-slate-400">
            <span className="text-rose-400">فروش</span>
            <span>حجم</span>
            <span className="text-left">تعداد</span>
          </div>
          <div className="divide-y divide-slate-800/50">
            {Array.from({ length: 5 }).map((_, idx) => {
              const row = asks[idx];
              const depthPct = row ? Math.min(100, (row.volume / maxVolume) * 100) : 0;

              return (
                <div key={`ask-${idx}`} className="relative grid grid-cols-3 py-2 font-mono text-[11px]">
                  {/* نوار عمق بازار قرمز */}
                  <div
                    className="pointer-events-none absolute inset-y-0 right-0 bg-rose-500/10 transition-all duration-200"
                    style={{ width: `${depthPct}%` }}
                  />
                  <span className="relative z-10 font-bold text-rose-400">
                    {row ? row.price.toLocaleString('fa-IR') : '-'}
                  </span>
                  <span className="relative z-10 text-slate-200">
                    {row ? row.volume.toLocaleString('fa-IR') : '-'}
                  </span>
                  <span className="relative z-10 text-left text-slate-300">
                    {row ? row.count.toLocaleString('fa-IR') : '-'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}