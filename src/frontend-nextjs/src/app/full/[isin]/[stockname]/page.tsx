import { Suspense } from "react";
import { notFound } from "next/navigation";
import { SymbolLiveDashboard } from "@/components/market/SymbolLiveDashboard";
import { LatestMonthly } from "@/components/fundamental/LatestMonthly";
import type {
  SymbolInfo,
  MarketTick,
  OrderBook,
  CandleData,
} from "@/types/market";
import type { SymbolFundamentalData } from "../../../fundamental/[isin]/report-view";
import { Technical, Finance } from "./charts";

export const dynamic = "force-dynamic";
type Details = {
  info: SymbolInfo;
  live: MarketTick | null;
  orderBook: OrderBook | null;
};
const api =
  process.env.INTERNAL_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:5000";
async function get<T>(path: string, timeout = 10000): Promise<T | null> {
  try {
    const r = await fetch(`${api}/api/${path}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(timeout),
    });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}
async function Reports({
  request,
}: {
  request: Promise<SymbolFundamentalData | null>;
}) {
  const data = await request;
  if (!data?.chartSeries?.length)
    return (
      <p className="p-6">
        {data
          ? "گزارش مالی برای این نماد ثبت نشده است."
          : "دریافت اطلاعات بنیادی ممکن نشد. کمی بعد دوباره تلاش کنید."}
      </p>
    );
  return <Finance data={data} />;
}
function key(raw: string) {
  try {
    const s = decodeURIComponent(raw).trim();
    if (s && !/[\\/\x00-\x1f]/.test(s) && s !== "." && s !== "..") return s;
  } catch {}
  return "";
}
export default async function Stock({
  params,
}: {
  params: Promise<{ isin: string; stockname: string }>;
}) {
  const route = await params;
  const code = key(route.isin);
  if (!code) notFound();
  let isin = code;
  if (/[\u0600-\u06ff]/.test(code)) {
    const rows = await get<SymbolInfo[]>(
      `symbols?search=${encodeURIComponent(code)}`,
    );
    const match = rows?.find((r) => r.ticker === code);
    if (match) isin = match.isin;
  }
  const id = encodeURIComponent(isin);
  const reports = get<SymbolFundamentalData>(`fundamental/${id}`, 60000);
  const [details, history] = await Promise.all([
    get<Details>(`symbols/${id}`),
    get<CandleData[]>(`symbols/${id}/candles?days=365`),
  ]);
  const candles = (history || [])
    .filter((c) => Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.time.localeCompare(b.time));
  const s = details?.info;
  return (
    <div dir="rtl" className="min-w-0 bg-[#070e1d] text-slate-100 p-2 md:p-6">
      <div className="max-w-7xl mx-auto space-y-5">
        <header
          className="rounded-3xl border border-teal-300/20 p-6 md:p-9"
          style={{
            background:
              "radial-gradient(ellipse at 10% 10%, #174970, transparent 50%),linear-gradient(120deg,#121d39,#093431)",
          }}
        >
          <div className="text-teal-200 text-xs">
            پرونده سهم　 /　 TSETMC + CODAL
          </div>
          <div className="flex flex-wrap items-center gap-4 my-5">
            <strong className="text-3xl font-black">{s?.ticker || code}</strong>
            <span>{s?.companyName}</span>
            <bdi className="text-slate-300 font-mono text-sm">{isin}</bdi>
          </div>
          {s && (
            <dl className="grid grid-cols-2 md:grid-cols-5 gap-4">
              {[
                ["گروه", s.sectorName],
                ["تعداد سهام", s.totalShares],
                ["حجم مبنا", s.baseVolume],
                ["شناوری (٪)", s.freeFloatPercent],
                ["P/E گروه", s.sectorPe],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-slate-300 mb-2">{k}</dt>
                  <dd>
                    {typeof v === "number"
                      ? v.toLocaleString("fa-IR")
                      : v || "—"}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </header>
        <section id="monthly" className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5" aria-labelledby="monthly-title">
          <h2 id="monthly-title" className="text-lg font-bold">آخرین گزارش فعالیت ماهانه کدال</h2>
          <Suspense fallback={<p>در حال دریافت گزارش ماهانه…</p>}>
            <LatestMonthly isin={isin} />
          </Suspense>
        </section>
        <nav className="flex flex-wrap gap-2 text-sm">
          {[
            ["monthly", "گزارش ماهانه"],
            ["market", "تابلو و سفارش‌ها"],
            ["technical", "تحلیل تکنیکال"],
            ["reports", "سودآوری کدال"],
            ["statement", "صورت‌های مالی"],
          ].map(([a, b]) => (
            <a
              className="rounded-full bg-slate-800 px-4 py-2 hover:bg-teal-700"
              href={"#" + a}
              key={a}
            >
              {b}
            </a>
          ))}
        </nav>
        <section id="market" className="overflow-x-auto">
          {details ? (
            <SymbolLiveDashboard
              symbol={details.info}
              initialLive={details.live}
              initialOrderBook={details.orderBook}
              initialCandles={candles}
            />
          ) : (
            <p>
              تابلوی بازار در دسترس نیست. شناسه سهم و اتصال سرویس را بررسی کنید.
            </p>
          )}
        </section>
        <section id="technical">
          <Technical candles={candles} />
        </section>
        <section id="reports">
          <Suspense
            fallback={
              <p className="animate-pulse p-6">در حال دریافت گزارش‌های کدال…</p>
            }
          >
            <Reports request={reports} />
          </Suspense>
        </section>
      </div>
    </div>
  );
}
