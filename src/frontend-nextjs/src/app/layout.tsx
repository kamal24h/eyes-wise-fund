import type { Metadata } from "next";
import { AppShell } from '@/components/layout/AppShell';
import "./globals.css";

export const metadata: Metadata = {
  title: 'آیزوایزفاند | مرجع هوشمند اطلاعات و تحلیل بورس',
  description: 'پلتفرم تحلیل تکنیکال، بنیادی و رصد لحظه‌ای معاملات بورس',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fa" dir="rtl" className="dark">
      <body className="bg-slate-950 text-slate-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
