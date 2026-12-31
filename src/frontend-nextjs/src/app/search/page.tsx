"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Search,
  X,
  CandlestickChart,
  FileSpreadsheet,
  Layers,
} from "lucide-react";
import type { SymbolInfo } from "@/types/market";
import { fullStockPath, monthlyReportPath } from "@/lib/stock-links";
type Row = Pick<SymbolInfo, "isin" | "ticker" | "companyName"> & {
  monthly: { tracingNo: string; periodEnd: string } | null;
  monthlyUnavailable: boolean;
};
export default function SearchPage() {
  const [input, setInput] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const q = input.trim();
  function update(value: string) {
    if (value.trim() !== q) {
      setRows(null);
      setError(false);
    }
    setInput(value);
  }
  useEffect(() => {
    if (!q) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/search/results?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw Error();
        const data = await res.json();
        if (!Array.isArray(data)) throw Error();
        if (!controller.signal.aborted) setRows(data);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, retry]);
  return (
    <div
      dir="rtl"
      className="min-h-screen bg-slate-950 px-3 py-8 text-slate-100 md:px-8"
    >
      <div className="mx-auto max-w-5xl">
        <section className="rounded-3xl border border-teal-400/20 bg-gradient-to-bl from-teal-950 via-slate-900 to-indigo-950 p-5 md:p-9">
          <h1 className="text-2xl font-black">جستجوی سهام</h1>
          <p className="mt-3 text-sm text-slate-300">
            نماد یا بخشی از نام شرکت را بنویسید و نمای موردنظر را انتخاب کنید.
          </p>
          <div
            role="search"
            className="mt-6 flex items-center gap-3 rounded-2xl border border-slate-600 bg-slate-950/80 px-4 focus-within:border-teal-300"
          >
            <Search className="size-5 shrink-0 text-teal-300" />
            <input
              autoFocus
              type="text"
              maxLength={150}
              aria-label="نماد یا نام شرکت"
              autoComplete="off"
              value={input}
              onKeyDown={(e) => {
                if (e.key === "Escape") update("");
              }}
              onChange={(e) => update(e.target.value)}
              placeholder="مثلاً فولاد یا فولاد مبارکه اصفهان"
              className="min-w-0 flex-1 bg-transparent py-5 text-sm outline-none md:text-base"
            />
            {input && (
              <button aria-label="پاک کردن جستجو" onClick={() => update("")}>
                <X className="size-5" />
              </button>
            )}
          </div>
          {!q && (
            <div className="mt-4 flex flex-wrap gap-2">
              {["فولاد", "فملی", "خودرو", "آب"].map((t) => (
                <button
                  key={t}
                  onClick={() => update(t)}
                  className="rounded-full bg-white/10 px-4 py-1.5 text-xs hover:bg-teal-600"
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </section>
        <div role="status" className="my-5 text-sm text-slate-300">
          {!q ? null : error ? (
            <>
              دریافت نتایج ممکن نشد.{" "}
              <button
                className="text-teal-300"
                onClick={() => {
                  setError(false);
                  setRetry((n) => n + 1);
                }}
              >
                تلاش دوباره
              </button>
            </>
          ) : !rows ? (
            "در حال جستجو…"
          ) : !rows.length ? (
            "نتیجه‌ای یافت نشد. عبارت کوتاه‌تری بنویسید."
          ) : rows.length === 100 ? (
            "۱۰۰ نتیجه اول نمایش داده می‌شود. برای محدود کردن نتایج، عبارت دقیق‌تری وارد کنید."
          ) : (
            `${rows.length.toLocaleString("fa-IR")} نتیجه برای «${q}»`
          )}
        </div>
        <ul className="space-y-3">
          {q &&
            rows?.map((r) => {
              const id = encodeURIComponent(r.isin);
              const style =
                "flex items-center justify-center gap-1 rounded-xl px-2 py-3 text-xs font-bold transition hover:brightness-125 md:px-4";
              return (
                <li
                  key={r.isin}
                  className="flex flex-col gap-5 rounded-2xl border border-slate-800 bg-slate-900 p-5 hover:border-slate-600 md:flex-row md:items-center md:justify-between"
                >
                  <div>
                    <h2 className="text-lg font-black">
                      {r.ticker}{" "}
                      <bdi className="mr-2 font-mono text-xs font-normal text-slate-400">
                        {r.isin}
                      </bdi>
                    </h2>
                    <p className="mt-1 text-sm text-slate-300">
                      {r.companyName}
                    </p>
                    {r.monthly ? (
                      <Link prefetch={false} href={monthlyReportPath(r.monthly.tracingNo)} className="mt-2 inline-block text-sm text-emerald-300 hover:underline">
                        آخرین گزارش ماهانه <bdi>{r.monthly.periodEnd.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])}</bdi>
                      </Link>
                    ) : (
                      <p className="mt-2 text-xs text-slate-400">{r.monthlyUnavailable ? 'گزارش ماهانه فعلاً در دسترس نیست.' : 'گزارش ماهانه‌ای ثبت نشده است.'}</p>
                    )}
                  </div>
                  <div className="grid shrink-0 grid-cols-3 gap-2">
                    <Link
                      prefetch={false}
                      href={`/symbols/${id}`}
                      className={style + " bg-sky-400/10 text-sky-300"}
                    >
                      <CandlestickChart className="hidden size-4 sm:block" />
                      تکنیکال
                    </Link>
                    <Link
                      prefetch={false}
                      href={`/fundamental/${id}`}
                      className={style + " bg-violet-400/10 text-violet-300"}
                    >
                      <FileSpreadsheet className="hidden size-4 sm:block" />
                      بنیادی
                    </Link>
                    <Link
                      prefetch={false}
                      href={fullStockPath(r.isin, r.ticker)}
                      className={style + " bg-teal-300 text-slate-950"}
                    >
                      <Layers className="hidden size-4 sm:block" />
                      نمای کامل
                    </Link>
                  </div>
                </li>
              );
            })}
        </ul>
      </div>
    </div>
  );
}
