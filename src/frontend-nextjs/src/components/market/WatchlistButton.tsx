'use client';

import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';

interface WatchlistButtonProps {
  isin: string;
  ticker: string;
}

export function WatchlistButton({ isin, ticker }: WatchlistButtonProps) {
  const [isSaved, setIsSaved] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [token, setToken] = useState<string | null>(null);

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

  useEffect(() => {
    const savedToken = localStorage.getItem('ew_token');
    setToken(savedToken);

    if (!savedToken) return;

    // بررسی اینکه آیا نماد از قبل در دیده‌بان کاربر هست یا خیر
    fetch(`${apiUrl}/api/auth/dashboard`, {
      headers: { Authorization: `Bearer ${savedToken}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.watchlist) {
          const exists = data.watchlist.some(
            (w: { isin: string }) => w.isin.toUpperCase() === isin.toUpperCase()
          );
          setIsSaved(exists);
        }
      })
      .catch(() => {});
  }, [isin, apiUrl]);

  async function handleToggle() {
    if (!token) {
      alert('برای افزودن نماد به دیده‌بان شخصی، ابتدا وارد حساب کاربری خود شوید.');
      return;
    }

    setIsLoading(true);
    try {
      if (isSaved) {
        const res = await fetch(`${apiUrl}/api/auth/watchlist/${encodeURIComponent(isin)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) setIsSaved(false);
      } else {
        const res = await fetch(`${apiUrl}/api/auth/watchlist`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ isin }),
        });
        if (res.ok) setIsSaved(true);
      }
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <button
      onClick={handleToggle}
      disabled={isLoading}
      title={isSaved ? `حذف ${ticker} از دیده‌بان` : `افزودن ${ticker} به دیده‌بان`}
      className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
        isSaved
          ? 'border-amber-500/40 bg-amber-500/15 text-amber-400 hover:bg-amber-500/20'
          : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600 hover:text-white'
      }`}
    >
      <Star className={`h-3.5 w-3.5 ${isSaved ? 'fill-amber-400 text-amber-400' : ''}`} />
      <span>{isSaved ? 'در دیده‌بان' : 'افزودن به دیده‌بان'}</span>
    </button>
  );
}