'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Briefcase,
  LogOut,
  PlusCircle,
  Star,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useMarketStore } from '@/store/useMarketStore';
import { marketSignalR } from '@/services/signalr/marketSignalR';
import { SymbolInfo } from '@/types/market';
import { notifyAuthChanged } from '@/lib/auth-role';
import { useTableSort } from '@/lib/use-table-sort';
import { SortableTableHeader } from '@/components/fundamental/SortableTableHeader';

interface UserProfile {
  id: number;
  fullName: string;
  email: string;
  role?: string;
  tier: string;
}

interface PortfolioItem {
  isin: string;
  ticker: string;
  quantity: number;
  averageBuyPrice: number;
}

interface WatchlistItem {
  id: number;
  isin: string;
  ticker: string;
  companyName: string;
}

function normalizeAuthPayload(raw: Record<string, unknown>): {
  token: string | null;
  user: UserProfile | null;
} {
  const tokenVal = raw.token ?? raw.Token;
  const token = typeof tokenVal === 'string' && tokenVal ? tokenVal : null;

  const rawUser = (raw.user ?? raw.User) as Record<string, unknown> | undefined;
  if (!rawUser || typeof rawUser !== 'object') {
    return { token, user: null };
  }

  const roleVal = rawUser.role ?? rawUser.Role;
  const tierVal = rawUser.tier ?? rawUser.Tier;

  const user: UserProfile = {
    id: Number(rawUser.id ?? rawUser.Id ?? 0),
    fullName: String(rawUser.fullName ?? rawUser.FullName ?? ''),
    email: String(rawUser.email ?? rawUser.Email ?? ''),
    role: typeof roleVal === 'string' ? roleVal : undefined,
    tier: tierVal != null ? String(tierVal) : 'Free',
  };

  return { token, user };
}

export default function UserPanelPage() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>([]);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [availableSymbols, setAvailableSymbols] = useState<SymbolInfo[]>([]);

  const [selectedIsin, setSelectedIsin] = useState('');
  const [quantity, setQuantity] = useState('');
  const [avgPrice, setAvgPrice] = useState('');
  const [formMsg, setFormMsg] = useState('');

  const [isRegister, setIsRegister] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');

  const ticks = useMarketStore((state) => state.ticks);
  const priceOf = (p: PortfolioItem) => ticks[p.isin]?.lastPrice ?? p.averageBuyPrice;
  const sortedPortfolio = useTableSort(portfolio, [
    { label: 'نماد', value: p => p.ticker },
    { label: 'تعداد', value: p => p.quantity },
    { label: 'میانگین خرید', value: p => p.averageBuyPrice },
    { label: 'قیمت زنده', value: priceOf },
    { label: 'ارزش روز (ریال)', value: p => priceOf(p) * p.quantity },
    { label: 'سود / زیان لحظه‌ای', value: p => (priceOf(p) - p.averageBuyPrice) * p.quantity },
    { label: 'حذف', sortLabel: 'حذف (بر اساس نماد)', value: p => p.ticker, className: 'py-3 text-center' },
  ]);
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

  useEffect(() => {
    fetch(`${apiUrl}/api/symbols`)
      .then((res) => (res.ok ? res.json() : []))
      .then((list: SymbolInfo[]) => {
        setAvailableSymbols(list);
        if (list.length > 0) setSelectedIsin(list[0].isin);
      })
      .catch(() => {});

    const savedToken =
      localStorage.getItem('ew_token') || localStorage.getItem('token');
    const savedUser =
      localStorage.getItem('ew_user') || localStorage.getItem('user');

    if (savedToken && savedUser) {
      try {
        const parsedUser = JSON.parse(savedUser) as UserProfile;
        localStorage.setItem('ew_token', savedToken);
        localStorage.setItem('token', savedToken);
        localStorage.setItem('ew_user', JSON.stringify(parsedUser));
        localStorage.setItem('user', JSON.stringify(parsedUser));
        notifyAuthChanged();

        setToken(savedToken);
        setUser(parsedUser);
        fetchDashboard(savedToken);
      } catch {
        // نادیده گرفتن JSON نامعتبر
      }
    }
  }, [apiUrl]);

  async function fetchDashboard(jwt: string) {
    const res = await fetch(`${apiUrl}/api/auth/dashboard`, {
      headers: { Authorization: `Bearer ${jwt}` },
    });

    if (res.ok) {
      const data = await res.json();
      const loadedPortfolio: PortfolioItem[] = data.portfolio ?? data.Portfolio ?? [];
      const loadedWatchlist: WatchlistItem[] = data.watchlist ?? data.Watchlist ?? [];

      setPortfolio(loadedPortfolio);
      setWatchlist(loadedWatchlist);

      const allIsins = Array.from(
        new Set([
          ...loadedPortfolio.map((p) => p.isin),
          ...loadedWatchlist.map((w) => w.isin),
        ])
      );

      if (allIsins.length > 0) {
        await marketSignalR.start();
        await marketSignalR.subscribeToWatchlist(allIsins);
      }
    }
  }

  async function handleAddPortfolio(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !selectedIsin) return;
    setFormMsg('');

    const res = await fetch(`${apiUrl}/api/auth/portfolio`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        isin: selectedIsin,
        quantity: Number(quantity),
        averageBuyPrice: Number(avgPrice),
      }),
    });

    const data = await res.json();
    if (res.ok) {
      setFormMsg(data.message || data.Message || 'دارایی با موفقیت ثبت شد.');
      setQuantity('');
      setAvgPrice('');
      await fetchDashboard(token);
    } else {
      setFormMsg(data.message || data.Message || 'خطا در ثبت دارایی');
    }
  }

  async function handleRemovePortfolio(isin: string) {
    if (!token) return;
    const res = await fetch(`${apiUrl}/api/auth/portfolio/${encodeURIComponent(isin)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setPortfolio((prev) => prev.filter((p) => p.isin !== isin));
    }
  }

  async function handleRemoveWatchlist(isin: string) {
    if (!token) return;
    const res = await fetch(`${apiUrl}/api/auth/watchlist/${encodeURIComponent(isin)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setWatchlist((prev) => prev.filter((w) => w.isin !== isin));
    }
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';
    const body = isRegister ? { fullName, email, password } : { email, password };

    const res = await fetch(`${apiUrl}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      setAuthError(String(data.message ?? data.Message ?? 'خطا در احراز هویت'));
      return;
    }

    const { token: nextToken, user: nextUser } = normalizeAuthPayload(data);
    if (!nextToken || !nextUser) {
      setAuthError('پاسخ احراز هویت نامعتبر است.');
      return;
    }

    localStorage.setItem('ew_token', nextToken);
    localStorage.setItem('token', nextToken);
    localStorage.setItem('ew_user', JSON.stringify(nextUser));
    localStorage.setItem('user', JSON.stringify(nextUser));
    notifyAuthChanged();

    setToken(nextToken);
    setUser(nextUser);
    await fetchDashboard(nextToken);
  }

  function handleLogout() {
    localStorage.removeItem('ew_token');
    localStorage.removeItem('token');
    localStorage.removeItem('accessToken');
    localStorage.removeItem('ew_user');
    localStorage.removeItem('user');
    notifyAuthChanged();

    setToken(null);
    setUser(null);
    setPortfolio([]);
    setWatchlist([]);
  }

  if (!token || !user) {
    return (
      <div className="flex min-h-[80vh] items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
          <h1 className="text-lg font-extrabold text-white">
            {isRegister ? 'ایجاد حساب کاربری در آیزوایزفاند' : 'ورود به پنل کاربری'}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            برای مدیریت پرتفوی لحظه‌ای و دیده‌بان شخصی وارد شوید
          </p>

          {authError && (
            <div className="mt-4 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-400">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4 text-xs">
            {isRegister && (
              <div>
                <label className="mb-1 block text-slate-300">نام و نام خانوادگی</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-slate-300">ایمیل</label>
              <input
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-left text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-slate-300">رمز عبور</label>
              <input
                type="password"
                required
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-left text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-500 py-2.5 font-bold text-slate-950 transition-colors hover:bg-emerald-400"
            >
              {isRegister ? 'ثبت‌نام و ورود' : 'ورود به حساب'}
            </button>
          </form>

          <button
            onClick={() => setIsRegister((prev) => !prev)}
            className="mt-4 w-full text-center text-xs text-slate-400 hover:text-emerald-400"
          >
            {isRegister ? 'قبلاً ثبت‌نام کرده‌اید؟ وارد شوید' : 'حساب کاربری ندارید؟ ثبت‌نام کنید'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900 p-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <UserCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">{user.fullName}</h1>
            <p className="font-mono text-xs text-slate-400">{user.email}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-400">
            سطح اشتراک: {user.tier}
          </span>
          <button
            onClick={handleLogout}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-rose-400 hover:border-rose-500/50"
          >
            <LogOut className="h-3.5 w-3.5" />
            خروج
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-lg">
        <div className="mb-4 flex items-center gap-2">
          <PlusCircle className="h-5 w-5 text-emerald-400" />
          <h2 className="text-base font-bold text-white">ثبت یا ویرایش دارایی در پرتفوی</h2>
        </div>

        <form onSubmit={handleAddPortfolio} className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-slate-400">انتخاب نماد</label>
            <select
              value={selectedIsin}
              onChange={(e) => setSelectedIsin(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white focus:border-emerald-500 focus:outline-none"
            >
              {availableSymbols.map((s) => (
                <option key={s.isin} value={s.isin}>
                  {s.ticker} - {s.companyName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-slate-400">تعداد سهام</label>
            <input
              type="number"
              min="1"
              required
              placeholder="مثلاً 10000"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-slate-400">میانگین قیمت خرید (ریال)</label>
            <input
              type="number"
              min="1"
              step="any"
              required
              placeholder="مثلاً 4150"
              value={avgPrice}
              onChange={(e) => setAvgPrice(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              className="w-full rounded-lg bg-emerald-500 py-2.5 font-bold text-slate-950 transition-colors hover:bg-emerald-400"
            >
              ثبت در پرتفوی
            </button>
          </div>
        </form>

        {formMsg && <p className="mt-3 text-xs text-emerald-400">{formMsg}</p>}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-lg">
        <div className="mb-4 flex items-center gap-2">
          <Briefcase className="h-5 w-5 text-emerald-400" />
          <h2 className="text-base font-bold text-white">پرتفوی و ارزش لحظه‌ای دارایی‌ها</h2>
        </div>

        {portfolio.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 py-8 text-center text-xs text-slate-400">
            هنوز سهمی در پرتفوی شما ثبت نشده است. از فرم بالا اولین دارایی خود را اضافه کنید.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  {sortedPortfolio.headers.map(header => <SortableTableHeader key={header.label} {...header} className={header.className ?? 'py-3'} />)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {sortedPortfolio.rows.map((pos) => {
                  const livePrice = priceOf(pos);
                  const currentValue = livePrice * pos.quantity;
                  const pnl = (livePrice - pos.averageBuyPrice) * pos.quantity;
                  const pnlPct = ((livePrice - pos.averageBuyPrice) / pos.averageBuyPrice) * 100;

                  return (
                    <tr key={pos.isin} className="hover:bg-slate-800/30">
                      <td className="py-3 font-bold">
                        <Link href={`/symbols/${pos.isin}`} className="text-white hover:text-emerald-400">
                          {pos.ticker}
                        </Link>
                      </td>
                      <td className="py-3 font-mono">{pos.quantity.toLocaleString('fa-IR')}</td>
                      <td className="py-3 font-mono">{pos.averageBuyPrice.toLocaleString('fa-IR')}</td>
                      <td className="py-3 font-mono text-white">{livePrice.toLocaleString('fa-IR')}</td>
                      <td className="py-3 font-mono text-slate-200">{Math.round(currentValue).toLocaleString('fa-IR')}</td>
                      <td className={`py-3 font-mono font-bold ${pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {Math.round(pnl).toLocaleString('fa-IR')} ({pnlPct.toFixed(1)}٪)
                      </td>
                      <td className="py-3 text-center">
                        <button
                          onClick={() => handleRemovePortfolio(pos.isin)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/10 hover:text-rose-400"
                          title="حذف از پرتفوی"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-lg">
        <div className="mb-4 flex items-center gap-2">
          <Star className="h-5 w-5 text-amber-400" />
          <h2 className="text-base font-bold text-white">دیده‌بان شخصی من</h2>
        </div>

        {watchlist.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 py-6 text-center text-xs text-slate-400">
            دیده‌بان شخصی شما خالی است. در صفحه هر نماد روی دکمه «افزودن به دیده‌بان» کلیک کنید.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {watchlist.map((item) => {
              const liveTick = ticks[item.isin];
              return (
                <div
                  key={item.isin}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
                >
                  <div>
                    <Link href={`/symbols/${item.isin}`} className="text-sm font-bold text-white hover:text-emerald-400">
                      {item.ticker}
                    </Link>
                    <p className="text-[11px] text-slate-400">{item.companyName}</p>
                    <p className="mt-1 font-mono text-xs text-emerald-400">
                      {liveTick ? `${liveTick.lastPrice.toLocaleString('fa-IR')} ریال` : 'در انتظار نرخ...'}
                    </p>
                  </div>
                  <button
                    onClick={() => handleRemoveWatchlist(item.isin)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
                    title="حذف از دیده‌بان"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}