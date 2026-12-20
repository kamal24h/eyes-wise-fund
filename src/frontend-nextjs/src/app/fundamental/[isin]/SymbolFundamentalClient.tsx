'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { RefreshCw } from 'lucide-react';
import { SymbolFundamentalView, type SymbolFundamentalData } from './SymbolFundamentalView';

const COOLDOWN_SECONDS = 30;

export function SymbolFundamentalClient({
  initialData,
  isin,
}: {
  initialData: SymbolFundamentalData;
  isin: string;
}) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const cooldownTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (cooldownTimer.current) clearInterval(cooldownTimer.current);
    };
  }, []);

  const handleRefresh = useCallback(async () => {
    if (loading || cooldown > 0) return;
    setLoading(true);
    setError(null);
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
      const res = await fetch(
        `${baseUrl}/api/fundamentals/${encodeURIComponent(isin)}?refresh=true`,
        { cache: 'no-store' }
      );
      if (!res.ok) {
        if (res.status === 429) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.detail || 'لطفاً کمی صبر کنید و دوباره تلاش کنید.');
        }
        if (res.status === 404) {
          throw new Error('نماد یافت نشد.');
        }
        throw new Error('خطا در دریافت داده از کدال');
      }
      const fresh: SymbolFundamentalData = await res.json();
      setData(fresh);
    } catch (e: any) {
      setError(e?.message || 'خطای ناشناخته');
    } finally {
      setLoading(false);
      setCooldown(COOLDOWN_SECONDS);
      if (cooldownTimer.current) clearInterval(cooldownTimer.current);
      cooldownTimer.current = setInterval(() => {
        setCooldown((c) => {
          if (c <= 1) {
            if (cooldownTimer.current) clearInterval(cooldownTimer.current);
            return 0;
          }
          return c - 1;
        });
      }, 1000);
    }
  }, [isin, loading, cooldown]);

  return (
    <div className="space-y-4">
      {/* نوار دکمه بارگذاری از کدال */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="text-sm text-slate-600">
          اگر داده‌ها قدیمی است، می‌توانید آخرین گزارش‌ها را از کدال دریافت کنید.
        </div>
        <button
          onClick={handleRefresh}
          disabled={loading || cooldown > 0}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          <RefreshCw
            className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
          />
          {loading
            ? 'در حال دریافت از کدال...'
            : cooldown > 0
            ? `صبر کنید (${cooldown} ثانیه)`
            : 'بارگذاری از کدال'}
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* نمایش داده */}
      <SymbolFundamentalView data={data} />
    </div>
  );
}