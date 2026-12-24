'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { columns } from '@/lib/technical-columns';
import { isAdminUser } from '@/lib/auth-role';

const endpoint = `${process.env.NEXT_PUBLIC_API_URL || ''}/api/admin/technical-columns`;
function token() {
  return ['ew_token','token','accessToken','authToken','jwt'].map(k => localStorage.getItem(k)).find(Boolean);
}

export default function SettingsPage() {
  const router = useRouter();
  const [hidden, setHidden] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let controller: AbortController;
    async function load() {
      controller?.abort();
      controller = new AbortController();
      const {signal} = controller;
      setHidden(null);
      setMessage('');
      if (!token() || !isAdminUser()) return router.replace('/technical');
      try {
        const res = await fetch(endpoint, {signal, cache:'no-store', headers:{Authorization:`Bearer ${token()}`}});
        if (res.status === 401 || res.status === 403) return router.replace('/technical');
        if (!res.ok) throw Error();
        const data = await res.json();
        if (!signal.aborted) setHidden(data);
      } catch {
        if (!signal.aborted) setMessage('دریافت تنظیمات ممکن نشد. صفحه را دوباره بارگذاری کنید.');
      }
    }
    void load();
    window.addEventListener('storage', load);
    window.addEventListener('auth-changed', load);
    return () => {
      controller.abort();
      window.removeEventListener('storage', load);
      window.removeEventListener('auth-changed', load);
    };
  }, [router]);

  async function save() {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch(endpoint, {method:'PUT', headers:{Authorization:`Bearer ${token()}`, 'Content-Type':'application/json'}, body:JSON.stringify(hidden)});
      if (res.status === 401 || res.status === 403) return router.replace('/technical');
      if (!res.ok) throw Error();
      setMessage('ذخیره شد. تغییرات با بارگذاری مجدد صفحه تحلیل تکنیکال نمایش داده می‌شود.');
      router.refresh();
    } catch {
      setMessage('ذخیره نشد. دوباره تلاش کنید.');
    } finally { setBusy(false); }
  }

  if (!hidden) return <p role="status" className="p-6">{message || 'در حال بررسی دسترسی…'}</p>;
  return <main dir="rtl" className="mx-auto max-w-3xl space-y-5 p-6 text-slate-100">
    <h1 className="text-2xl font-bold">تنظیمات</h1>
    <fieldset disabled={busy} className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-5">
      <legend className="px-2 font-bold">ستون‌های تحلیل تکنیکال</legend>
      <p className="text-sm text-slate-300">ستون‌های انتخاب‌شده برای همه کاربران نمایش داده می‌شوند.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {columns.map(({key,label,fixed}) => <label key={key} className="flex items-center gap-3 rounded-xl bg-slate-950/60 p-4">
          <input type="checkbox" className="size-5 accent-emerald-500" disabled={fixed} checked={!!fixed || !hidden.includes(key)} onChange={e => {
            setMessage('');
            setHidden(e.target.checked ? hidden.filter(k => k !== key) : [...hidden,key]);
          }} />
          {label}{fixed && <span className="mr-auto text-xs text-emerald-400">همیشه فعال</span>}
        </label>)}
      </div>
      <div className="flex flex-wrap items-center gap-5">
        <button onClick={save} className="rounded-lg bg-emerald-500 px-5 py-2 font-bold text-slate-950">{busy ? 'در حال ذخیره…' : 'ذخیره تغییرات'}</button>
        <button onClick={() => { setHidden([]); setMessage(''); }}>انتخاب همه</button>
      </div>
    </fieldset>
    <p role="status">{message}</p>
  </main>;
}
