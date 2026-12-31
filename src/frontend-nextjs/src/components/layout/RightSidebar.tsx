'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  Boxes,
  CalendarDays,
  CandlestickChart,
  ChevronDown,
  FileSpreadsheet,
  Menu,
  PieChart,
  Search,
  Settings,
  ShieldCheck,
  UserCircle,
  X,
} from 'lucide-react';
import { isAdminUser } from '@/lib/auth-role';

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
  adminOnly?: boolean;
}

const MENU_ITEMS: MenuItem[] = [
  {
    title: 'اطلاعات بازار',
    icon: <BarChart3 className="h-5 w-5" />,
    children: [
      { title: 'نمای بازار', href: '/market', icon: <BarChart3 className="h-4 w-4" /> },
      { title: 'جستجوی سهام', href: '/search', icon: <Search className="h-4 w-4" /> },
    ],
  },
  {
    title: 'تحلیل تکنیکال',
    href: '/technical',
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
      {
        title: 'گزارش‌های فعالیت ماهانه',
        href: '/fundamental/monthly-reports',
        icon: <CalendarDays className="h-4 w-4" />,
      },
    ],
  },
  {
    title: 'کامودیتی',
    href: '/commodity',
    icon: <Boxes className="h-5 w-5" />,
  },
  {
    title: 'پنل کاربر',
    href: '/user-panel',
    icon: <UserCircle className="h-5 w-5" />,
  },
  {
    title: 'مدیریت کاربران',
    href: '/admin/users',
    icon: <ShieldCheck className="h-5 w-5" />,
    adminOnly: true,
  },
  {
    title: 'تنظیمات',
    href: '/settings',
    adminOnly: true,
    icon: <Settings className="h-5 w-5" />,
  },
];

interface RightSidebarProps {
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

export function RightSidebar({ isMobileOpen, onCloseMobile }: RightSidebarProps) {
  const pathname = usePathname();
  const [compact, setCompact] = useState(false);
  const toggleLabel = compact ? 'باز کردن منو' : 'باریک کردن منو';
  useEffect(() => {
    try { setCompact(localStorage.getItem('ew_sidebar_compact') === '1'); }
    catch { /* Browser storage is optional. */ }
  }, []);

  function toggleWidth() {
    setCompact(!compact);
    try { localStorage.setItem('ew_sidebar_compact', compact ? '0' : '1'); }
    catch { /* Keep the in-memory preference. */ }
  }

  const [isAdmin, setIsAdmin] = useState(false);

  // باز نگه داشتن منوی تحلیل بنیادی به صورت پیش‌فرض برای دسترسی سریع به زیرمنو
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({
    'اطلاعات بازار': true,
    'تحلیل بنیادی': true,
  });

  useEffect(() => {
    const syncRole = () => {
      setIsAdmin(isAdminUser());
    };

    syncRole();
    window.addEventListener('storage', syncRole);
    window.addEventListener('auth-changed', syncRole);
    return () => {
      window.removeEventListener('storage', syncRole);
      window.removeEventListener('auth-changed', syncRole);
    };
  }, [pathname]);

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

  const visibleItems = MENU_ITEMS.filter((item) => !item.adminOnly || isAdmin);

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
        className={`fixed bottom-0 right-0 top-14 z-50 flex w-64 shrink-0 flex-col overflow-hidden whitespace-nowrap border-l border-slate-800 bg-slate-900 transition-[width,transform,translate] duration-200 motion-reduce:transition-none lg:static lg:visible lg:translate-x-0 ${compact ? 'lg:w-[72px]' : ''} ${
          isMobileOpen ? 'translate-x-0' : 'invisible translate-x-full'
        }`}
      >
        <div className="hidden items-center gap-3 border-b border-slate-800 px-3 py-2 lg:flex">
          <button type="button" onClick={toggleWidth} title={toggleLabel} aria-label={toggleLabel}
            aria-expanded={!compact} aria-controls="sidebar-full"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-300 hover:bg-slate-800 hover:text-emerald-400 focus-visible:ring-2 focus-visible:ring-emerald-400">
            <Menu className="h-5 w-5" />
          </button>
          {!compact && <span className="text-sm font-bold text-slate-200">منوی دسترسی</span>}
        </div>
        {compact && (
          <nav aria-label="دسترسی سریع" className="hidden flex-1 flex-col items-center gap-2 overflow-y-auto py-4 lg:flex">
            {visibleItems.map(item => (
              <div key={item.title} className="space-y-2">
                {(item.children ?? [item]).map(link => {
                  const active = isLinkActive(link.href);
                  return <Link key={link.href} href={link.href!} title={link.title} aria-label={link.title}
                    aria-current={active ? 'page' : undefined}
                    className={`grid h-11 w-11 place-items-center rounded-xl transition-colors hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-emerald-400 [&_svg]:size-5 ${
                      active ? 'bg-emerald-500/10 text-emerald-400' : item.adminOnly ? 'text-rose-300' : 'text-slate-300 hover:text-white'
                    }`}>
                    {link.icon}
                  </Link>;
                })}
              </div>
            ))}
          </nav>
        )}
        {/* هدر اختصاصی در موبایل */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 lg:hidden">
          <span className="text-sm font-bold text-slate-200">منوی دسترسی</span>
          <button
            onClick={onCloseMobile}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="بستن منو"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* لیست آیتم‌های اصلی منو */}
        <nav id="sidebar-full" className={`flex-1 space-y-1.5 overflow-y-auto overflow-x-hidden px-3 py-4 ${compact ? 'lg:hidden' : ''}`}>
          {visibleItems.map((item) => {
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
                    ? item.adminOnly
                      ? 'bg-rose-500/10 text-rose-400 font-bold shadow-sm'
                      : 'bg-emerald-500/10 text-emerald-400 font-bold shadow-sm'
                    : item.adminOnly
                    ? 'text-rose-300/90 hover:bg-rose-500/10 hover:text-rose-300'
                    : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
                }`}
              >
                <span
                  className={
                    active
                      ? item.adminOnly
                        ? 'text-rose-400'
                        : 'text-emerald-400'
                      : item.adminOnly
                      ? 'text-rose-400/80'
                      : 'text-slate-400'
                  }
                >
                  {item.icon}
                </span>
                <span>{item.title}</span>
              </Link>
            );
          })}
        </nav>

        {/* فوتر وضعیت سیستم در پایین سایدبار */}
        <div className={`border-t border-slate-800 p-4 ${compact ? 'lg:hidden' : ''}`}>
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