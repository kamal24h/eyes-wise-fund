'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { isAdminUser } from '@/lib/auth-role';

export function AdminUsersNavLink() {
  const pathname = usePathname();
  const [isAdmin, setIsAdmin] = useState(false);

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

  if (!isAdmin) return null;

  const isActive = pathname?.startsWith('/admin/users');

  return (
    <Link
      href="/admin/users"
      className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
        isActive
          ? 'bg-rose-600 text-white'
          : 'border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
      }`}
    >
      مدیریت کاربران
    </Link>
  );
}