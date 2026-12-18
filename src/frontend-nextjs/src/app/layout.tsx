import type { Metadata } from "next";
import localFont from "next/font/local";
import { AppShell } from '@/components/layout/AppShell';
import "./globals.css";

const vazir = localFont({
  src: [
    {
      path: "./fonts/Vazir-Light.woff",
      weight: "300",
      style: "normal",
    },
    {
      path: "./fonts/Vazir.woff",
      weight: "400",
      style: "normal",
    },
    {
      path: "./fonts/Vazir-Medium.woff",
      weight: "500",
      style: "normal",
    },
    {
      path: "./fonts/Vazir-Bold.woff",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-vazir",
  display: "swap",
  adjustFontFallback: false,
});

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
    <html lang="fa" dir="rtl" className={`dark ${vazir.variable}`}>
      <body className="bg-slate-950 text-slate-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
