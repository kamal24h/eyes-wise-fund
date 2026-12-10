import { WatchlistTable } from '@/components/market/WatchlistTable';
import { SymbolInfo } from '@/types/market';

export const dynamic = 'force-dynamic';

async function getInitialSymbols(): Promise<SymbolInfo[]> {
  try {
    const apiUrl = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
    const res = await fetch(`${apiUrl}/api/symbols`, { cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export default async function WatchlistPage() {
  const initialSymbols = await getInitialSymbols();

  return (
    <div className="p-4">
      <WatchlistTable initialSymbols={initialSymbols} />
    </div>
  );
}