'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldAlert, ArrowRight } from 'lucide-react';
import { AdminUsersManager } from '@/components/admin/AdminUsersManager';
import { extractRoleFromStorage } from '@/lib/auth-role';

type GuardStatus = 'loading' | 'authorized' | 'unauthenticated' | 'forbidden';

function hasStoredToken(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    localStorage.getItem('ew_token') ||
      localStorage.getItem('token') ||
      localStorage.getItem('accessToken') ||
      localStorage.getItem('authToken') ||
      localStorage.getItem('jwt')
  );
}

export default function AdminUsersPage() {
  const router = useRouter();
  const [status, setStatus] = useState<GuardStatus>('loading');

  useEffect(() => {
    const evaluateAccess = () => {
      const hasToken = hasStoredToken();
      if (!hasToken) {
        setStatus('unauthenticated');
        return;
      }

      const role = extractRoleFromStorage();
      if (role?.toLowerCase() === 'admin') {
        setStatus('authorized');
      } else {
        setStatus('forbidden');
      }
    };

    evaluateAccess();
    window.addEventListener('storage', evaluateAccess);
    window.addEventListener('auth-changed', evaluateAccess);

    return () => {
      window.removeEventListener('storage', evaluateAccess);
      window.removeEventListener('auth-changed', evaluateAccess);
    };
  }, []);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/user-panel');
    }
  }, [status, router]);

  if (status === 'loading' || status === 'unauthenticated') {
    return (
      <div className="mx-auto max-w-7xl p-4 sm:p-6">
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
          در حال بررسی سطح دسترسی مدیر سیستم...
        </div>
      </div>
    );
  }

  if (status === 'forbidden') {
    return (
      <div className="mx-auto max-w-2xl p-4 sm:p-6">
        <div className="rounded-2xl border border-rose-500/30 bg-slate-900 p-6 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-extrabold text-white">عدم دسترسی به بخش مدیریت کاربران</h1>
          <p className="text-xs leading-6 text-slate-400">
            این صفحه فقط برای کاربران دارای نقش <span className="font-mono text-rose-300">Admin</span>{' '}
            فعال است. اگر اخیراً نقش حساب شما تغییر کرده، یک‌بار از حساب خارج شده و دوباره وارد شوید.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/market"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              <ArrowRight className="h-4 w-4" />
              بازگشت به تابلو بازار
            </Link>
            <Link
              href="/user-panel"
              className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500"
            >
              مدیریت حساب کاربری
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl p-3 sm:p-6">
      <AdminUsersManager />
    </div>
  );
}