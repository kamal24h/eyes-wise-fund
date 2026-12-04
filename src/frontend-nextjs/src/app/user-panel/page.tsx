'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Briefcase, LogOut, Star, UserCheck } from 'lucide-react';
import { useMarketStore } from '@/store/useMarketStore';
import { marketSignalR } from '@/services/signalr/marketSignalR';

interface UserProfile {
  id: number;
  fullName: string;
  email: string;
  tier: string;
}

interface PortfolioItem {
  isin: string;
  ticker: string;
  quantity: number;
  averageBuyPrice: number;
}

export default function UserPanelPage() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>([]);

  // فرم ورود / ثبت‌نام
  const [isRegister, setIsRegister] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const ticks = useMarketStore((state) => state.ticks);
  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

  useEffect(() => {
    const savedToken = localStorage.getItem('ew_token');
    const savedUser = localStorage.getItem('ew_user');
    if (savedToken && savedUser) {
      setToken(savedToken);
      setUser(JSON.parse(savedUser));
      fetchDashboard(savedToken);
    }
  }, []);

  async function fetchDashboard(jwt: string) {
    const res = await fetch(`${apiUrl}/api/auth/dashboard`, {
      headers: { Authorization: `Bearer ${jwt}` },
    });
    if (res.ok) {
      const data = await res.json();
      setPortfolio(data.portfolio ?? []);

      const isins = (data.portfolio ?? []).map((p: PortfolioItem) => p.isin);
      if (isins.length > 0) {
        await marketSignalR.start();
        await marketSignalR.subscribeToWatchlist(isins);
      }
    }
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';
    const body = isRegister ? { fullName, email, password } : { email, password };

    const res = await fetch(`${apiUrl}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const data = await res.json();
    if (!res.ok) {
      setError(data.message || 'خطا در احراز هویت');
      return;
    }

    localStorage.setItem('ew_token', data.token);
    localStorage.setItem('ew_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    await fetchDashboard(data.token);
  }

  function handleLogout() {
    localStorage.removeItem('ew_token');
    localStorage.removeItem('ew_user');
    setToken(null);
    setUser(null);
    setPortfolio([]);
  }

  // نمایش فرم ورود/ثبت‌نام در صورت عدم احراز هویت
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

          {error && (
            <div className="mt-4 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-400">
              {error}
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
      {/* کارت پروفایل کاربر */}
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

      {/* جدول پرتفوی زنده */}
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 shadow-lg">
        <div className="mb-4 flex items-center gap-2">
          <Briefcase className="h-5 w-5 text-emerald-400" />
          <h2 className="text-base font-bold text-white">پرتفوی و ارزش لحظه‌ای دارایی‌ها</h2>
        </div>

        {portfolio.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 py-8 text-center text-xs text-slate-400">
            هنوز سهمی در پرتفوی شما ثبت نشده است. از{' '}
            <Link href="/market" className="text-emerald-400 underline">
              تابلو بازار
            </Link>{' '}
            نمادهای خود را اضافه کنید.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-3">نماد</th>
                  <th className="py-3">تعداد</th>
                  <th className="py-3">میانگین خرید</th>
                  <th className="py-3">قیمت زنده</th>
                  <th className="py-3">سود / زیان لحظه‌ای</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {portfolio.map((pos) => {
                  const livePrice = ticks[pos.isin]?.lastPrice ?? pos.averageBuyPrice;
                  const pnl = (livePrice - pos.averageBuyPrice) * pos.quantity;
                  const pnlPct = ((livePrice - pos.averageBuyPrice) / pos.averageBuyPrice) * 100;

                  return (
                    <tr key={pos.isin}>
                      <td className="py-3 font-bold text-white">{pos.ticker}</td>
                      <td className="py-3 font-mono">{pos.quantity.toLocaleString('fa-IR')}</td>
                      <td className="py-3 font-mono">{pos.averageBuyPrice.toLocaleString('fa-IR')}</td>
                      <td className="py-3 font-mono text-white">{livePrice.toLocaleString('fa-IR')}</td>
                      <td className={`py-3 font-mono font-bold ${pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {pnl.toLocaleString('fa-IR')} ({pnlPct.toFixed(1)}٪)
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}