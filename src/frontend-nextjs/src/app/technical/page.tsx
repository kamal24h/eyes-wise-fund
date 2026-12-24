import { connection } from 'next/server';
import { TechnicalOverviewClient } from '@/components/technical/TechnicalOverviewClient';
import type { MarketTick, SymbolInfo } from '@/types/market';

export const metadata = { title: 'تحلیل تکنیکال و مشخصات تابلو نمادها | آیزوایزفاند' };

async function load<T>(path: string): Promise<T | null> {
  const base = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  try {
    const res = await fetch(`${base}/api/symbols/${path}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    return await res.json();
  } catch (err) {
    console.error(path, err);
    return null;
  }
}

export default async function TechnicalAnalysisPage() {
  await connection();
  const [data, groups, hidden] = await Promise.all([
    load<{ symbols: SymbolInfo[]; ticks: MarketTick[] }>('overview'),
    load<{ sectorId: number; sectorName: string }[]>('industry-groups'),
    load<string[]>('technical-columns'),
  ]);
  if (!data) return <p role="alert">دریافت اطلاعات نمادها ناموفق بود. اتصال به API را بررسی کنید.</p>;
  const names = new Map(groups?.map(g => [g.sectorId, g.sectorName] as const));
  const symbols = data.symbols.map(s => ({ ...s, sectorName: names.get(s.sectorId) ?? s.sectorName }));
  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <h1 className="text-xl font-extrabold text-white">تحلیل تکنیکال و مشخصات جامع نمادها</h1>
      {!groups?.length && <p className="text-amber-400">{groups ? 'جدول گروه‌های صنعت هنوز خالی است.' : 'دریافت فهرست صنایع ناموفق بود.'}</p>}
      {!hidden && <p role="alert">تنظیمات ستون‌ها دریافت نشد؛ همه ستون‌ها نمایش داده می‌شوند.</p>}
      <TechnicalOverviewClient key={hidden?.join(',')} hidden={hidden ?? []} initialSymbols={symbols} initialTicks={data.ticks} sectors={groups ?? []} />
    </div>
  );
}
