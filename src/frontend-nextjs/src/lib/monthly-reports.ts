import 'server-only';

export interface MonthlyReport {
  tracingNo: string;
  isin: string;
  ticker: string;
  companyName: string;
  title: string;
  periodEnd: string;
  publishedAt: string | null;
  isCorrection: boolean;
  extractionStatus: 'tables' | 'source_only';
}

interface ReportCell { text: string; colSpan: number; rowSpan: number; header: boolean }
interface ReportTable { title: string; rows: ReportCell[][] }

export interface MonthlyReportDetail extends MonthlyReport {
  reportUrl: string | null;
  excelUrl: string | null;
  pdfUrl: string | null;
  unitNote: string | null;
  tables: ReportTable[];
}

export interface MonthlyReportPage {
  items: MonthlyReport[];
  page: number;
  hasMore: boolean;
}

export const monthlyPath = '/fundamental/monthly-reports';

export async function fetchMonthly<T>(suffix = ''): Promise<T | null> {
  const base = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  const response = await fetch(`${base.replace(/\/$/, '')}/api${monthlyPath}${suffix}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Monthly reports API: ${response.status}`);
  return response.json() as Promise<T>;
}

export async function fetchLatestMonthly(isins: string[], signal?: AbortSignal): Promise<MonthlyReport[]> {
  if (!isins.length) return [];
  const base = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';
  const timeout = AbortSignal.timeout(3500);
  const response = await fetch(`${base.replace(/\/$/, '')}/api${monthlyPath}/latest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(isins),
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new Error(`Latest monthly reports API: ${response.status}`);
  const reports: unknown = await response.json();
  if (!Array.isArray(reports)) throw new Error('Invalid monthly reports response');
  return reports as MonthlyReport[];
}

const digits = '۰۱۲۳۴۵۶۷۸۹';
export const faDigits = (str: string) => str.replace(/[0-9]/g, d => digits[Number(d)]);
export const asciiDigits = (str: string) => str.replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) & 15));

const persianDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC',
});
export function publishedLabel(value: string | null) {
  if (!value) return '—';
  const day = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(day.valueOf()) ? '—' : persianDate.format(day);
}

export function safeCodalUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
        (url.hostname === 'codal.ir' || url.hostname.endsWith('.codal.ir'))) return url.href;
  } catch { /* invalid source URL */ }
  return null;
}
