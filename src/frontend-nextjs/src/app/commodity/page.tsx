import Link from 'next/link';
import { connection } from 'next/server';
import { SortableTableHeader } from '@/components/fundamental/SortableTableHeader';
import { nextSort, type SortState } from '@/lib/table-sort';

export const metadata = { title: 'کامودیتی | بورس کالای ایران' };
const tabs = { physical:'بازار فیزیکی', contracts:'نمادهای گواهی سپرده', cdc:'تاریخچه گواهی', quotes:'مظنه‌های مالی' };
type Feed = keyof typeof tabs;
type Row = { symbol:string; product:string|null; producer:string|null; tradeDay:string|null; scopeKey:string; updatedUtc:string; details:Record<string,string|number|null> };
type Result = { total:number; size:number; items:Row[] };
const columns: Record<Feed,string[][]> = {
  physical:[['price','میانگین موزون'],['base','پایه'],['premium','رقابت ٪'],['low','کمترین'],['high','بیشترین'],['currency','ارز'],['supply','عرضه'],['demand','تقاضا'],['volume','حجم قرارداد'],['unit','واحد'],['value','ارزش (هزار ریال)'],['contract','قرارداد'],['seller','عرضه‌کننده'],['hall','تالار'],['delivery','تحویل']],
  contracts:[['contractId','شناسه'],['online','وضعیت']],
  cdc:[['price','قیمت گزارش‌شده'],['volume','حجم روزانه'],['low','کمترین'],['high','بیشترین']],
  quotes:[['bid','بهترین خرید'],['bidVolume','حجم خرید'],['ask','بهترین فروش'],['askVolume','حجم فروش'],['last','آخرین قیمت']],
};
const number = new Intl.NumberFormat('fa-IR',{maximumFractionDigits:6});
function cell(r:Row, key:string) {
  const d = r.details;
  if (key === 'premium') return Number(d.base)>0 && Number(d.volume)>0 && d.price != null
    ? number.format(100*(Number(d.price)/Number(d.base)-1)) : '—';
  const value = d[key];
  if (value == null || value === '') return '—';
  if (key === 'online') return Number(value) ? 'فعال' : 'غیرفعال';
  return Number.isFinite(Number(value)) ? number.format(Number(value)) : String(value);
}
async function load(feed:Feed, params:URLSearchParams):Promise<Result|null> {
  const base = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  try {
    const res = await fetch(`${base}/api/commodity/${feed}?${params}`,{cache:'no-store'});
    if(res.ok) return await res.json();
  } catch { /* Show a distinct unavailable state. */ }
  return null;
}
export default async function Commodity({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  await connection();
  const p = await searchParams;
  const get = (k:string) => typeof p[k] === 'string' ? p[k] : '';
  const feed = (Object.keys(tabs).find(k=>k===get('feed')) || 'physical') as Feed;
  const dated = feed==='physical' || feed==='cdc';
  const page = Math.max(1,Math.min(1000000,parseInt(get('page'),10)||1));
  const params = new URLSearchParams({page:String(page)});
  for(const k of ['q','symbol',...(dated?['from','to']:[])]) if(get(k)) params.set(k,get(k));
  const tableColumns = [
    ['date', dated?'تاریخ معامله':'زمان ثبت (تهران)'], ['symbol','نماد'], ['product','کالا'],
    ...(feed==='physical' ? [['producer','تولیدکننده']] : []),
    ...(feed==='quotes' ? [['scope','تابلو']] : []), ...columns[feed],
  ];
  const key = get('sort');
  const direction = get('direction');
  const sort: SortState<string> = tableColumns.some(([k]) => k === key) && (direction === 'asc' || direction === 'desc') ? { key, direction } : null;
  if (sort) { params.set('sort', sort.key); params.set('direction', sort.direction); }
  const data = await load(feed,params);
  const href = (n:number, order = sort) => {
    const query = new URLSearchParams(params);
    query.set('feed', feed);
    if (n === 1) query.delete('page'); else query.set('page', String(n));
    query.delete('sort'); query.delete('direction');
    if (order) { query.set('sort', order.key); query.set('direction', order.direction); }
    return `/commodity?${query}`;
  };
  const input = 'rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm';
  return <section dir="rtl" className="space-y-5 p-4 text-slate-200 md:p-6">
    <h1 className="text-xl font-bold">کامودیتی · بورس کالای ایران</h1>
    <nav className="flex flex-wrap gap-2">{Object.entries(tabs).map(([key,label])=><Link key={key} href={`/commodity?feed=${key}`} className={`rounded-xl px-4 py-2 text-sm ${feed===key?'bg-emerald-400 text-slate-950':'bg-slate-800 hover:bg-slate-700'}`}>{label}</Link>)}</nav>
    <form key={params.toString()+feed} action="/commodity" className="flex flex-wrap items-center gap-3 text-sm">
      <input type="hidden" name="feed" value={feed}/>
      {sort && <><input type="hidden" name="sort" value={sort.key}/><input type="hidden" name="direction" value={sort.direction}/></>}
      <input className={input} name="q" aria-label="جستجو" placeholder="کالا، تولیدکننده یا نماد" defaultValue={get('q')} maxLength={150}/>
      {get('symbol') && <input name="symbol" aria-label="نماد دقیق" className={input} defaultValue={get('symbol')}/>}
      {dated && <><label>از <input name="from" className={input} type="date" defaultValue={get('from')}/></label><label>تا <input name="to" className={input} type="date" defaultValue={get('to')}/></label></>}
      <button className="rounded-lg bg-emerald-600 px-5 py-2 text-white">جستجو</button><Link href={`/commodity?feed=${feed}`}>حذف فیلترها</Link>
    </form>
    <p className="text-xs text-slate-400">{dated?'ورودی تاریخ میلادی است؛ تاریخ‌های جدول شمسی‌اند.':'زمان ثبت، زمان دریافت اطلاعات از بورس کالا است و نه زمان انجام معامله.'}</p>
    {!data ? <p role="alert">دریافت اطلاعات ناموفق بود. بازهٔ تاریخ و اتصال سرویس را بررسی کنید.</p> : !data.items.length ? <p role="status">رکوردی پیدا نشد. فیلترها و وضعیت همگام‌سازی این بخش را بررسی کنید.</p> : <>
      <div className="flex gap-5 text-sm"><span>{number.format(data.total)} ردیف</span>{page>1 && <Link href={href(page-1)}>قبلی</Link>}<span>صفحه {number.format(page)}</span>{page*data.size<data.total && <Link href={href(page+1)}>بعدی</Link>}</div>
      <div className="overflow-x-auto rounded-xl border border-slate-800"><table className="w-full whitespace-nowrap text-right text-xs [&_td]:p-3 [&_th]:p-3">
        <thead className="bg-slate-800"><tr>{tableColumns.map(([k,label]) => <SortableTableHeader key={k} label={label}
          direction={sort?.key === k ? sort.direction : undefined} href={href(1, nextSort(sort, k))} />)}</tr></thead>
        <tbody>{data.items.map((r,i)=><tr key={i} className="border-t border-slate-800 hover:bg-slate-800/60">
          <td>{r.tradeDay ? new Date(r.tradeDay).toLocaleDateString('fa-IR',{timeZone:'Asia/Tehran'}) : new Date(r.updatedUtc).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'})}</td>
          <td dir="ltr">{feed==='quotes'?r.symbol:<Link className="text-emerald-400" href={`/commodity?feed=${feed==='contracts'?'cdc':feed}&symbol=${encodeURIComponent(r.symbol)}`}>{r.symbol}</Link>}</td><td>{r.product || '—'}</td>
          {feed==='physical' && <td>{r.producer || '—'}</td>}{feed==='quotes' && <td>{r.scopeKey}</td>}
          {columns[feed].map(([k])=><td key={k}>{cell(r,k)}</td>)}
        </tr>)}</tbody>
      </table></div>
    </>}
  </section>;
}
