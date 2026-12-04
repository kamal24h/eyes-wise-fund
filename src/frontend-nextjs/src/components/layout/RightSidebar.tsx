'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  CandlestickChart,
  ChevronDown,
  FileSpreadsheet,
  LayoutDashboard,
  PieChart,
  Settings,
  UserCircle,
  X,
} from 'lucide-react';

interface SubMenuItem {
  title: string;
  href: string;
  icon: React.ReactNode;
}

interface MenuItem {
  title: string;
  href?: string;
  icon: React.ReactNode;
  children?: SubMenuItem[];
}

const MENU_ITEMS: MenuItem[] = [
  {
    title: 'اطلاعات بازار',
    href: '/market',
    icon: <BarChart3 className="h-5 w-5" />,
  },
  {
    title: 'تحلیل تکنیکال',
    href: '/symbols/IRO1FOLD0001', // لینک پیش‌فرض به صفحه نمودار زنده
    icon: <CandlestickChart className="h-5 w-5" />,
  },
  {
    title: 'تحلیل بنیادی',
    icon: <PieChart className="h-5 w-5" />,
    children: [
      {
        title: 'گزارشات مالی',
        href: '/fundamental/financial-reports',
        icon: <FileSpreadsheet className="h-4 w-4" />,
      },
    ],
  },
  {
    title: 'پنل کاربر',
    href: '/user-panel',
    icon: <UserCircle className="h-5 w-5" />,
  },
  {
    title: 'تنظیمات',
    href: '/settings',
    icon: <Settings className="h-5 w-5" />,
  },
];

interface RightSidebarProps {
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

export function RightSidebar({ isMobileOpen, onCloseMobile }: RightSidebarProps) {
  const pathname = usePathname();

  // باز نگه داشتن منوی تحلیل بنیادی به صورت پیش‌فرض برای دسترسی سریع به زیرمنو
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({
    'تحلیل بنیادی': true,
  });

  const toggleSubMenu = (title: string) => {
    setOpenMenus((prev) => ({
      ...prev,
      [title]: !prev[title],
    }));
  };

  const isLinkActive = (href?: string) => {
    if (!href) return false;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <>
      {/* پس‌زمینه تیره در حالت موبایل هنگام باز بودن منو */}
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-slate-950/80 backdrop-blur-sm lg:hidden"
        />
      )}

      <aside
        className={`fixed bottom-0 right-0 top-14 z-50 flex w-64 flex-col border-l border-slate-800 bg-slate-900 transition-transform duration-300 ease-in-out lg:static lg:translate-x-0 ${
          isMobileOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* هدر اختصاصی در موبایل */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 lg:hidden">
          <span className="text-sm font-bold text-slate-200">منوی دسترسی</span>
          <button
            onClick={onCloseMobile}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* لیست آیتم‌های اصلی منو */}
        <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
          {MENU_ITEMS.map((item) => {
            const hasChildren = Boolean(item.children?.length);
            const isOpen = openMenus[item.title];
            const active =
              isLinkActive(item.href) ||
              item.children?.some((sub) => isLinkActive(sub.href));

            if (hasChildren) {
              return (
                <div key={item.title} className="space-y-1">
                  <button
                    onClick={() => toggleSubMenu(item.title)}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-slate-800/80 text-emerald-400'
                        : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className={active ? 'text-emerald-400' : 'text-slate-400'}>
                        {item.icon}
                      </span>
                      <span>{item.title}</span>
                    </div>
                    <ChevronDown
                      className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-emerald-400' : ''
                      }`}
                    />
                  </button>

                  {/* رندر زیرمنوها (گزارشات مالی) */}
                  {isOpen && (
                    <div className="mr-4 space-y-1 border-r border-slate-800 pr-3 pt-1">
                      {item.children!.map((sub) => {
                        const subActive = isLinkActive(sub.href);
                        return (
                          <Link
                            key={sub.href}
                            href={sub.href}
                            onClick={onCloseMobile}
                            className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                              subActive
                                ? 'bg-emerald-500/10 text-emerald-400 font-bold'
                                : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-200'
                            }`}
                          >
                            {sub.icon}
                            <span>{sub.title}</span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <Link
                key={item.title}
                href={item.href!}
                onClick={onCloseMobile}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-emerald-500/10 text-emerald-400 font-bold shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
                }`}
              >
                <span className={active ? 'text-emerald-400' : 'text-slate-400'}>
                  {item.icon}
                </span>
                <span>{item.title}</span>
              </Link>
            );
          })}
        </nav>

        {/* فوتر وضعیت سیستم در پایین سایدبار */}
        <div className="border-t border-slate-800 p-4">
          <div className="flex items-center justify-between rounded-lg bg-slate-950/70 px-3 py-2 text-xs">
            <span className="text-slate-400">وضعیت هسته معاملات</span>
            <span className="flex items-center gap-1.5 font-medium text-emerald-400">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              فعال
            </span>
          </div>
        </div>
      </aside>
    </>
  );
}