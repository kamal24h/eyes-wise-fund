import { Metadata } from 'next';
import { FinancialReportsClient } from '@/components/fundamental/FinancialReportsClient';
import { FinancialReportItem } from '@/types/fundamental';

export const metadata: Metadata = {
  title: 'گزارشات مالی و صورت‌های سود و زیان شرکت‌ها | آیزوایزفاند',
  description: 'بررسی و مقایسه صورت‌های مالی دوره‌ای، ترازنامه، EPS و نسبت‌های بنیادی شرکت‌های بورسی',
};

async function fetchInitialReports(): Promise<FinancialReportItem[]> {
  const baseUrl =
    process.env.INTERNAL_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    'http://localhost:5000';

  try {
    const res = await fetch(`${baseUrl}/api/fundamental/reports`, {
      next: { revalidate: 120 },
    });

    if (!res.ok) return [];
    return await res.json();
  } catch {
    return [];
  }
}

export default async function FinancialReportsPage() {
  const reports = await fetchInitialReports();

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-xl font-extrabold text-white md:text-2xl">
          گزارشات مالی و صورت‌های بنیادی
        </h1>
        <p className="mt-1 text-xs text-slate-400 md:text-sm">
          تحلیل عملکرد دوره‌ای، حاشیه سود، بازده حقوق مالکانه (ROE) و ترازنامه شرکت‌های پذیرفته‌شده در بورس
        </p>
      </div>

      <FinancialReportsClient initialReports={reports} />
    </div>
  );
}