"use client";
import { useState } from "react";
import { useTableSort } from "@/lib/use-table-sort";
import { SortableTableHeader } from "@/components/fundamental/SortableTableHeader";
import type { CandleData } from "@/types/market";
import type { SymbolFundamentalData } from "../../../fundamental/[isin]/report-view";
const panel =
  "rounded-3xl border border-slate-700/60 bg-slate-900 p-4 md:p-6 min-w-0";
const fmt = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n)
    ? "—"
    : n.toLocaleString("fa-IR", { maximumFractionDigits: 2 });
const colors = ["#2dd4bf", "#a78bfa", "#fbbf24"];
type Line = { label: string; values: (number | null)[] };
function Plot({
  labels,
  lines,
  unit,
  rsi = false,
}: {
  labels: string[];
  lines: Line[];
  unit: string;
  rsi?: boolean;
}) {
  const [focus, set] = useState<number | null>(null);
  const i = Math.min(focus ?? labels.length - 1, labels.length - 1);
  const nums = lines
    .flatMap((l) => l.values)
    .filter((x): x is number => x != null && Number.isFinite(x));
  if (!nums.length)
    return (
      <p className="py-6 text-slate-400">
        داده کافی برای رسم نمودار وجود ندارد.
      </p>
    );
  const min = Math.min(...nums),
    max = Math.max(...nums),
    pad = (max - min) * 0.08 || 1;
  const lo = rsi ? 0 : min - pad,
    hi = rsi ? 100 : max + pad;
  const x = (j: number) =>
      labels.length === 1 ? 300 : 8 + (584 * j) / (labels.length - 1),
    y = (v: number) => 190 - (180 * (v - lo)) / (hi - lo);
  return (
    <div className="mt-4">
      <div className="flex flex-wrap justify-between gap-3 text-xs text-slate-300">
        <bdi>{labels[i]}</bdi>
        <span>{unit}</span>
      </div>
      <div className="flex flex-wrap gap-4 my-3 text-sm">
        {lines.map((l, k) => (
          <span key={l.label} style={{ color: colors[k] }}>
            {l.label}　<bdi className="font-bold">{fmt(l.values[i])}</bdi>
          </span>
        ))}
      </div>
      <div dir="ltr" className="flex gap-1">
        <div className="flex flex-col justify-between py-1 text-[10px] text-slate-400">
          {[hi, (hi + lo) / 2, lo].map((n) => (
            <span key={n}>{fmt(n)}</span>
          ))}
        </div>
        <svg
          viewBox="0 0 600 200"
          preserveAspectRatio="none"
          className="h-48 w-full min-w-0 touch-pan-y"
          onPointerMove={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            set(
              Math.max(
                0,
                Math.min(
                  labels.length - 1,
                  Math.round(
                    ((((e.clientX - b.left) * 600) / b.width - 8) *
                      (labels.length - 1)) /
                      584,
                  ),
                ),
              ),
            );
          }}
          onPointerLeave={() => set(null)}
        >
          {[10, 55, 100, 145, 190].map((h) => (
            <path key={h} d={`M0 ${h}H600`} stroke="#25334b" />
          ))}
          {(rsi ? [30, 70] : lo < 0 && hi > 0 ? [0] : []).map((n) => (
            <path
              key={n}
              d={`M0 ${y(n)}H600`}
              stroke="#94a3b8"
              strokeDasharray="5 5"
            />
          ))}
          <path d={`M${x(i)} 0V200`} stroke="#64748b" strokeDasharray="3 4" />
          {lines.map((l, k) => (
            <g key={l.label} stroke={colors[k]}>
              <path
                fill="none"
                strokeWidth="2.4"
                vectorEffect="non-scaling-stroke"
                d={l.values
                  .map((v, j) =>
                    v == null
                      ? ""
                      : `${l.values[j - 1] == null ? "M" : "L"}${x(j)} ${y(v)}`,
                  )
                  .join(" ")}
              />
              {l.values.map((v, j) =>
                v != null && (j === i || labels.length <= 10) ? (
                  <circle
                    key={j}
                    cx={x(j)}
                    cy={y(v)}
                    r={j === i ? 5 : 3}
                    fill={colors[k]}
                  />
                ) : null,
              )}
            </g>
          ))}
        </svg>
      </div>
      <div dir="ltr" className="flex justify-between text-xs text-slate-400">
        <bdi>{labels[0]}</bdi>
        <bdi>{labels.at(-1)}</bdi>
      </div>
      {labels.length > 1 && (
        <input
          dir="ltr"
          aria-label="انتخاب دوره نمودار"
          type="range"
          className="w-full mt-4 accent-teal-400"
          min={0}
          max={labels.length - 1}
          value={i}
          onChange={(e) => set(Number(e.target.value))}
        />
      )}
    </div>
  );
}
export function indicators(prices: number[]) {
  let gain = 0,
    loss = 0;
  const rsi = prices.map((p, i) => {
    if (!i) return null;
    const d = p - prices[i - 1];
    const up = Math.max(d, 0),
      down = Math.max(-d, 0);
    gain = i <= 14 ? gain + up / 14 : (gain * 13 + up) / 14;
    loss = i <= 14 ? loss + down / 14 : (loss * 13 + down) / 14;
    return i < 14
      ? null
      : gain + loss === 0
        ? 50
        : (100 * gain) / (gain + loss);
  });
  const sma = (n: number) =>
    prices.map((_, i) =>
      i + 1 < n
        ? null
        : prices.slice(i + 1 - n, i + 1).reduce((a, b) => a + b, 0) / n,
    );
  return { rsi, short: sma(20), long: sma(50) };
}
export function Technical({ candles }: { candles: CandleData[] }) {
  const [days, change] = useState(90);
  const prices = candles.map((c) => c.close);
  const { rsi, short, long } = indicators(prices);
  const labels = candles.slice(-days).map((c) => c.time);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="font-bold text-xl">روند قیمت و قدرت حرکت</h2>
        <div className="flex gap-2">
          {[30, 90, 180, 365].map((n) => (
            <button
              key={n}
              aria-pressed={days === n}
              onClick={() => change(n)}
              className={
                "rounded-xl px-3 py-2 text-xs " +
                (n === days ? "bg-teal-300 text-slate-950" : "bg-slate-800")
              }
            >
              {n === 365 ? "همه" : fmt(n) + " کندل"}
            </button>
          ))}
        </div>
      </div>
      <div className="grid xl:grid-cols-2 gap-4" key={days}>
        <article className={panel}>
          <h3>قیمت بسته‌شدن و میانگین متحرک</h3>
          <Plot
            labels={labels}
            unit="ریال"
            lines={[
              { label: "قیمت", values: prices.slice(-days) },
              { label: "SMA 20", values: short.slice(-days) },
              { label: "SMA 50", values: long.slice(-days) },
            ]}
          />
        </article>
        <article className={panel}>
          <h3>شاخص قدرت نسبی · سطوح ۳۰ و ۷۰</h3>
          <Plot
            labels={labels}
            unit="۰ تا ۱۰۰"
            rsi
            lines={[{ label: "RSI 14", values: rsi.slice(-days) }]}
          />
        </article>
      </div>
    </>
  );
}
export function Finance({ data: d }: { data: SymbolFundamentalData }) {
  const statement = useTableSort(d.incomeStatementRows, [
    { label: 'شرح', value: row => row.label },
    ...d.periods.map((label, i) => ({ label, value: (row: SymbolFundamentalData['incomeStatementRows'][number]) => row.values[i] })),
  ]);
  const q = d.chartSeries,
    labels = q.map((v) => v.period);
  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold">
        عملکرد مالی شرکت{" "}
        <span className="text-sm text-teal-300">
          　کدال · {d.lastReportLabel}
        </span>
      </h2>
      <div className="grid xl:grid-cols-2 gap-4">
        <article className={panel}>
          <h3>روند سود و زیان فصلی</h3>
          <Plot
            labels={labels}
            unit="میلیون ریال"
            lines={[
              { label: "خالص", values: q.map((v) => v.netProfit) },
              { label: "عملیاتی", values: q.map((v) => v.operatingProfit) },
              { label: "ناخالص", values: q.map((v) => v.grossProfit) },
            ]}
          />
        </article>
        <article className={panel}>
          <h3>تغییرات حاشیه سود</h3>
          <Plot
            labels={d.periods.slice().reverse()}
            unit="درصد"
            lines={d.incomeStatementRows
              .filter((row) => row.isMargin)
              .slice(0, 3)
              .map((row) => ({
                label: row.label.replace("حاشیه سود ", ""),
                values: row.values.slice().reverse(),
              }))}
          />
        </article>
      </div>
      <article id="statement" className={panel}>
        <h3>صورت سود و زیان و اقلام ترازنامه</h3>
        <p className="text-xs text-slate-400 my-3">
          مبالغ به میلیون ریال · سود هر سهم به ریال · حاشیه‌ها به درصد
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm whitespace-nowrap">
            <thead>
              <tr className="text-teal-300">
                {statement.headers.map((header, i) => <SortableTableHeader key={i} {...header} className="p-3" />)}
              </tr>
            </thead>
            <tbody>
              {statement.rows.map((row) => (
                <tr
                  key={row.label}
                  className={
                    "border-t border-slate-800 hover:bg-slate-800 " +
                    (row.isHighlight
                      ? "bg-teal-400/5 font-bold"
                      : "text-slate-300")
                  }
                >
                  <th scope="row" className="p-3">{row.label}</th>
                  {row.values.map((v, j) => (
                    <td
                      key={j}
                      className={
                        "p-3 " + (v != null && v < 0 ? "text-rose-400" : "")
                      }
                    >
                      <bdi>
                        {fmt(v)}
                        {row.isMargin && v != null ? "٪" : ""}
                      </bdi>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </div>
  );
}
