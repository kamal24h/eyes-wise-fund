'use client';

// import React from 'react';

// export interface QuarterlySeriesPoint {
//   period: string;
//   grossProfit: number;
//   operatingProfit: number;
//   netProfit: number;
//   grossMarginPct: number;
// }

// export interface ProductProfitItem {
//   name: string;
//   recentSharePct: number;
//   avgSharePct: number;
//   deltaPct: number;
//   color: string;
// }

// export interface FinancialStatementRow {
//   label: string;
//   isHighlight?: boolean;
//   isMargin?: boolean;
//   values: (number | null)[];
// }

// export interface SymbolFundamentalData {
//   isin: string;
//   ticker: string;
//   companyName: string;
//   marketName: string;
//   sectorName: string;
//   fiscalYearEndLabel: string;
//   lastReportLabel: string;
//   peTtm: string;
//   marketCapLabel: string;
//   grossMarginRecentPct: number;
//   grossMarginAvgPct: number;
//   profitToMarketPct: string;
//   pePeerLabel: string;
//   profitGrowth12MPct: number;
//   profitGrowthQuarterPct: number;
//   retainedEarningsLabel: string;
//   cashFlowToNetProfitRatio: string;
//   inventoryMonthsLabel: string;
//   rawMaterialMonthsLabel: string;
//   importsWeightPct: string;
//   periods: string[];
//   chartSeries: QuarterlySeriesPoint[];
//   productMix: ProductProfitItem[];
//   incomeStatementRows: FinancialStatementRow[];
// }

// function formatAmount(val: number | null): string {
//   if (val === null || val === undefined || Number.isNaN(val)) return '—';
//   const formatted = Math.abs(val).toLocaleString('fa-IR', {
//     minimumFractionDigits: 0,
//     maximumFractionDigits: 1,
//   });
//   return val < 0 ? `(${formatted})` : formatted;
// }

// function formatGrowthBadge(pct: number): { text: string; cls: string } {
//   const absStr = Math.abs(pct).toLocaleString('fa-IR', { maximumFractionDigits: 0 });
//   if (pct > 0) {
//     return { text: `+${absStr}٪`, cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
//   }
//   if (pct < 0) {
//     return { text: `${absStr}٪-`, cls: 'text-rose-700 bg-rose-50 border-rose-200' };
//   }
//   return { text: '۰٪', cls: 'text-slate-600 bg-slate-100 border-slate-200' };
// }

// export function SymbolFundamentalView({ data }: { data: SymbolFundamentalData }) {
//   const growth12M = formatGrowthBadge(data.profitGrowth12MPct);
//   const growthQ = formatGrowthBadge(data.profitGrowthQuarterPct);

//   const maxAbsProfit = Math.max(
//     1,
//     ...data.chartSeries.flatMap((p) => [
//       Math.abs(p.grossProfit),
//       Math.abs(p.operatingProfit),
//       Math.abs(p.netProfit),
//     ])
//   );

//   return (
//     <div dir="rtl" className="space-y-4 bg-slate-100/80 text-slate-900 p-3 sm:p-5 rounded-2xl border border-slate-200">
//       {/* هدر اصلی نماد و اطلاعات گزارش کدال */}
//       <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
//         <div className="flex flex-wrap items-center gap-2.5">
//           <h1 className="text-2xl font-extrabold text-slate-900">{data.ticker}</h1>
//           <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-100">
//             P/E سهم (TTM): {data.peTtm}
//           </span>
//           <span className="text-xs font-medium px-2.5 py-1 rounded-md bg-slate-100 text-slate-700">
//             {data.marketName}
//           </span>
//           <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-sky-50 text-sky-800 border border-sky-100">
//             آخرین گزارش: {data.lastReportLabel}
//           </span>
//           <span className="text-xs text-slate-600 bg-slate-50 px-2.5 py-1 rounded-md border border-slate-200/70">
//             صنعت: {data.sectorName}
//           </span>
//           <span className="text-xs text-slate-600 bg-slate-50 px-2.5 py-1 rounded-md border border-slate-200/70">
//             سال مالی: {data.fiscalYearEndLabel}
//           </span>
//         </div>

//         <div className="flex items-center gap-2 text-xs">
//           <span className="font-bold text-slate-700 bg-slate-100 px-3 py-1.5 rounded-lg">
//             {data.companyName}
//           </span>
//           <span className="text-slate-500 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg">
//             مبالغ به میلیارد تومان
//           </span>
//         </div>
//       </div>

//       {/* ردیف اول KPIها */}
//       <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
//         <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
//           <span className="text-sm font-medium text-slate-500">ارزش بازار (مارکت کپ)</span>
//           <span className="text-xl font-black text-slate-900">{data.marketCapLabel}</span>
//         </div>

//         <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
//           <div>
//             <div className="text-sm font-medium text-slate-500">حاشیه سود ناخالص فصل</div>
//             <div className="text-xs text-slate-400 mt-1">
//               میانگین ۸ فصل: {data.grossMarginAvgPct.toLocaleString('fa-IR', { maximumFractionDigits: 1 })}٪
//             </div>
//           </div>
//           <span className="text-xl font-black text-amber-600">
//             {data.grossMarginRecentPct.toLocaleString('fa-IR', { maximumFractionDigits: 1 })}٪
//           </span>
//         </div>

//         <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
//           <div>
//             <div className="text-sm font-medium text-slate-500">سود فصلی به مارکت</div>
//             <div className="text-xs text-slate-400 mt-1">P/E متناظر: {data.pePeerLabel}</div>
//           </div>
//           <span className="text-xl font-black text-slate-900">{data.profitToMarketPct}</span>
//         </div>
//       </div>

//       {/* ردیف دوم KPIها (رشد سود، سود انباشته، موجودی کالا) */}
//       <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
//         <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
//           <span className="text-sm font-medium text-slate-500">رشد سود دوره و فصل</span>
//           <div className="text-left space-y-1 text-xs font-bold">
//             <div className="flex items-center justify-end gap-2">
//               <span className="text-slate-500">دوره (۱۲ ماهه):</span>
//               <span className={`px-2 py-0.5 rounded border ${growth12M.cls}`}>{growth12M.text}</span>
//             </div>
//             <div className="flex items-center justify-end gap-2">
//               <span className="text-slate-500">فصل اخیر:</span>
//               <span className={`px-2 py-0.5 rounded border ${growthQ.cls}`}>{growthQ.text}</span>
//             </div>
//           </div>
//         </div>

//         <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
//           <span className="text-sm font-medium text-slate-500">سود انباشته (ترازنامه)</span>
//           <span className="text-lg font-extrabold text-sky-700">{data.retainedEarningsLabel}</span>
//         </div>

//         <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
//           <span className="text-sm font-medium text-slate-500">موجودی کالا / مواد اولیه</span>
//           <div className="text-left text-xs space-y-1">
//             <div>
//               <span className="text-slate-500">کالا: </span>
//               <span className="font-bold text-slate-800">{data.inventoryMonthsLabel}</span>
//             </div>
//             <div>
//               <span className="text-slate-500">مواد اولیه: </span>
//               <span className="font-bold text-slate-800">{data.rawMaterialMonthsLabel}</span>
//             </div>
//           </div>
//         </div>
//       </div>

//       {/* نمودار روند مقایسه‌ای سودهای فصلی و حاشیه سود ناخالص */}
//       <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
//         <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
//           <h2 className="text-base font-bold text-slate-800">
//             روند مقایسه‌ای سود ناخالص، سود عملیاتی و سود خالص فصلی (میلیارد تومان)
//           </h2>
//           <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
//             <span className="flex items-center gap-1.5 text-sky-700">
//               <span className="w-2.5 h-2.5 rounded-full bg-sky-500" /> سود ناخالص
//             </span>
//             <span className="flex items-center gap-1.5 text-indigo-700">
//               <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> سود عملیاتی
//             </span>
//             <span className="flex items-center gap-1.5 text-emerald-700">
//               <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> سود خالص
//             </span>
//             <span className="flex items-center gap-1.5 text-amber-700">
//               <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> حاشیه سود ناخالص
//             </span>
//           </div>
//         </div>

//         <div className="overflow-x-auto">
//           <div className="min-w-[640px] grid grid-cols-8 gap-2 items-end pt-6 pb-2 border-b border-slate-200">
//             {data.chartSeries.slice(-8).map((pt) => {
//               const hGross = Math.max(4, Math.round((Math.abs(pt.grossProfit) / maxAbsProfit) * 120));
//               const hOp = Math.max(4, Math.round((Math.abs(pt.operatingProfit) / maxAbsProfit) * 120));
//               const hNet = Math.max(4, Math.round((Math.abs(pt.netProfit) / maxAbsProfit) * 120));

//               return (
//                 <div key={pt.period} className="flex flex-col items-center gap-2">
//                   <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200/70">
//                     {pt.grossMarginPct.toLocaleString('fa-IR', { maximumFractionDigits: 1 })}٪
//                   </span>
//                   <div className="flex items-end justify-center gap-1 h-[126px]">
//                     <div
//                       title={`ناخالص: ${formatAmount(pt.grossProfit)}`}
//                       style={{ height: `${hGross}px` }}
//                       className={`w-3 rounded-t ${pt.grossProfit >= 0 ? 'bg-sky-500' : 'bg-rose-400'}`}
//                     />
//                     <div
//                       title={`عملیاتی: ${formatAmount(pt.operatingProfit)}`}
//                       style={{ height: `${hOp}px` }}
//                       className={`w-3 rounded-t ${pt.operatingProfit >= 0 ? 'bg-indigo-500' : 'bg-rose-500'}`}
//                     />
//                     <div
//                       title={`خالص: ${formatAmount(pt.netProfit)}`}
//                       style={{ height: `${hNet}px` }}
//                       className={`w-3 rounded-t ${pt.netProfit >= 0 ? 'bg-emerald-500' : 'bg-rose-600'}`}
//                     />
//                   </div>
//                   <span className="text-xs font-semibold text-slate-600">{pt.period}</span>
//                 </div>
//               );
//             })}
//           </div>
//         </div>
//       </div>

//       {/* ترکیب و سهم سود ناخالص محصولات (گزارش تفسیری کدال) */}
//       <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5">
//         <div className="flex items-center justify-between mb-3">
//           <h2 className="text-base font-bold text-slate-800">
//             ترکیب و سهم سود ناخالص محصولات (گزارش تفسیری کدال)
//           </h2>
//           <span className="text-xs text-slate-400">مقایسه سهم سود فصل اخیر با میانگین</span>
//         </div>

//         <div className="overflow-x-auto">
//           <table className="w-full text-sm border-collapse">
//             <thead>
//               <tr className="border-b border-slate-200 text-slate-500 text-xs">
//                 <th className="py-2.5 px-3 text-right font-semibold">شرح محصول</th>
//                 <th className="py-2.5 px-3 text-center font-semibold">فصل اخیر</th>
//                 <th className="py-2.5 px-3 text-center font-semibold">میانگین</th>
//                 <th className="py-2.5 px-3 text-center font-semibold">تغییر (Δ)</th>
//               </tr>
//             </thead>
//             <tbody className="divide-y divide-slate-100">
//               {data.productMix.map((prod) => {
//                 const badge = formatGrowthBadge(prod.deltaPct);
//                 return (
//                   <tr key={prod.name} className="hover:bg-slate-50">
//                     <td className="py-2.5 px-3 font-medium text-slate-800 flex items-center gap-2">
//                       <span
//                         className="w-2.5 h-2.5 rounded-full shrink-0"
//                         style={{ backgroundColor: prod.color }}
//                       />
//                       {prod.name}
//                     </td>
//                     <td className="py-2.5 px-3 text-center font-bold text-slate-900">
//                       {prod.recentSharePct.toLocaleString('fa-IR', { maximumFractionDigits: 1 })}٪
//                     </td>
//                     <td className="py-2.5 px-3 text-center text-slate-600">
//                       {prod.avgSharePct.toLocaleString('fa-IR', { maximumFractionDigits: 1 })}٪
//                     </td>
//                     <td className="py-2.5 px-3 text-center">
//                       <span className={`inline-block px-2 py-0.5 rounded border text-xs font-bold ${badge.cls}`}>
//                         {badge.text}
//                       </span>
//                     </td>
//                   </tr>
//                 );
//               })}
//             </tbody>
//           </table>
//         </div>
//       </div>

//       {/* جدول اقلام صورت سود و زیان فصلی */}
//       <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
//         <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
//           <h2 className="text-base font-bold text-slate-800">اقلام صورت سود و زیان فصلی (میلیارد تومان)</h2>
//           <span className="text-xs text-slate-400">مقادیر منفی داخل پرانتز نمایش داده می‌شوند</span>
//         </div>

//         <div className="overflow-x-auto">
//           <table className="w-full text-sm border-collapse">
//             <thead>
//               <tr className="bg-slate-100 text-slate-700 text-xs border-b border-slate-200">
//                 <th className="py-3 px-4 text-right font-bold sticky right-0 bg-slate-100 z-10 min-w-[220px]">
//                   شرح اقلام صورت سود و زیان
//                 </th>
//                 {data.periods.map((period, idx) => (
//                   <th
//                     key={period}
//                     className={`py-3 px-4 text-center font-bold min-w-[110px] ${
//                       idx === 0 ? 'bg-sky-100/70 text-sky-950' : ''
//                     }`}
//                   >
//                     {period}
//                   </th>
//                 ))}
//               </tr>
//             </thead>
//             <tbody className="divide-y divide-slate-100">
//               {data.incomeStatementRows.map((row) => (
//                 <tr
//                   key={row.label}
//                   className={
//                     row.isHighlight
//                       ? 'bg-slate-50 font-bold text-slate-900'
//                       : row.isMargin
//                       ? 'bg-amber-50/40 font-semibold text-amber-800'
//                       : 'hover:bg-slate-50/70 text-slate-700'
//                   }
//                 >
//                   <td
//                     className={`py-2.5 px-4 text-right sticky right-0 z-10 ${
//                       row.isHighlight ? 'bg-slate-50' : row.isMargin ? 'bg-amber-50/60' : 'bg-white'
//                     }`}
//                   >
//                     {row.label}
//                   </td>
//                   {row.values.map((val, colIdx) => {
//                     const isNeg = typeof val === 'number' && val < 0;
//                     return (
//                       <td
//                         key={`${row.label}-${colIdx}`}
//                         className={`py-2.5 px-4 text-center tabular-nums ${
//                           isNeg ? 'text-rose-600 font-semibold' : ''
//                         } ${colIdx === 0 ? 'bg-sky-50/50 font-semibold' : ''}`}
//                       >
//                         {formatAmount(val)}
//                       </td>
//                     );
//                   })}
//                 </tr>
//               ))}
//             </tbody>
//           </table>
//         </div>
//       </div>
//     </div>
//   );
// }

export { SymbolFundamentalView } from '@/app/fundamental/[isin]/report-view';
export type * from '@/app/fundamental/[isin]/report-view';
