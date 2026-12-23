'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, Menu, Search, TrendingUp, User } from 'lucide-react';
import { AdminUsersNavLink } from '@/components/navigation/AdminUsersNavLink';

interface TopNavbarProps {
  onToggleMobileMenu: () => void;
}

export function TopNavbar({ onToggleMobileMenu }: TopNavbarProps) {
  const [dateTimeStr, setDateTimeStr] = useState<string>('');

  // به‌روزرسانی ساعت و تاریخ شمسی هر ثانیه بدون تاثیر روی سایر بخش‌های صفحه
  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      const datePart = new Intl.DateTimeFormat('fa-IR', {
        weekday: 'short',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }).format(now);

      const timePart = new Intl.DateTimeFormat('fa-IR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(now);

      setDateTimeStr(`${datePart} | ${timePart}`);
    };

    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <header className="sticky top-0 z-40 flex h-14 w-full items-center justify-between border-b border-slate-800 bg-slate-900/95 px-4 backdrop-blur-md">
      {/* سمت راست: دکمه منو موبایل + نشان و نام آیزوایزفاند */}
      <div className="flex items-center gap-3">
        <button
          onClick={onToggleMobileMenu}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="باز کردن منو"
        >
          <Menu className="h-5 w-5" />
        </button>

        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-tr from-emerald-600 to-teal-400 shadow-md shadow-emerald-500/20">
            <TrendingUp className="h-5 w-5 stroke-[2.5] text-slate-950" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-black tracking-tight text-white">
              آیزوایزفاند
            </span>
            <span className="font-mono text-[10px] font-medium tracking-wider text-emerald-400">
              EyesWiseFund
            </span>
          </div>
        </Link>
      </div>

      {/* سمت چپ: لینک ادمین، ساعت و تاریخ، اعلان‌ها و نشان کاربر */}
      <div className="flex items-center gap-1 sm:gap-3 md:gap-4">
        <Link href="/search" title="جستجوی سهام" aria-label="جستجوی سهام" className="rounded-lg border border-teal-500/30 bg-teal-500/10 p-2 text-teal-300 hover:bg-teal-500/20">
          <Search className="h-4 w-4" />
        </Link>
        <div className="hidden sm:block">
          <AdminUsersNavLink />
        </div>
        {/* ساعت و تاریخ زنده */}  
        <div className="hidden rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-1 font-mono text-xs text-slate-300 md:block">
          {dateTimeStr || 'در حال بارگذاری...'}
        </div>

        {/* دکمه اعلان‌ها (Notifications) */}
        <button
          className="relative rounded-lg border border-slate-800 bg-slate-950/50 p-2 text-slate-400 transition-colors hover:border-slate-700 hover:text-white"
          title="اعلان‌ها و هشدارهای قیمتی"
          aria-label="اعلان‌ها"
        >
          <Bell className="h-4 w-4" />
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-slate-900" />
        </button>

        {/* نشان کاربر (User Badge) */}
        <Link
          href="/user-panel"
          className="flex items-center gap-2 rounded-full border border-slate-800 bg-slate-950/80 py-1 pl-3 pr-1.5 transition-colors hover:border-emerald-500/50"
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-800 text-emerald-400">
            <User className="h-4 w-4" />
          </div>
          <div className="hidden text-right md:block">
            <span className="block text-xs font-semibold text-slate-200">
              حساب کاربری
            </span>
            <span className="block text-[10px] text-emerald-400">اشتراک حرفه‌ای</span>
          </div>
        </Link>
      </div>
    </header>
  );
}