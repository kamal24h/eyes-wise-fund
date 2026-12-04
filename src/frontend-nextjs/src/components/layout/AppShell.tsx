'use client';

import { useState } from 'react';
import { TopNavbar } from './TopNavbar';
import { RightSidebar } from './RightSidebar';

export function AppShell({ children }: { children: React.ReactNode }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100" dir="rtl">
      {/* نوار باریک و چسبنده بالا */}
      <TopNavbar onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)} />

      {/* بدنه اصلی شامل سایدبار راست و محتوای صفحات */}
      <div className="flex flex-1">
        <RightSidebar
          isMobileOpen={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
        />

        <main className="flex-1 overflow-x-hidden">
          {children}
        </main>
      </div>
    </div>
  );
}