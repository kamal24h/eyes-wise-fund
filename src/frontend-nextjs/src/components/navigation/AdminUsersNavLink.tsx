'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

function extractRoleFromStorage(): string | null {
  if (typeof window === 'undefined') return null;

  // ۱. بررسی آبجکت ذخیره شده کاربر در صورت وجود
  const rawUser = localStorage.getItem('user');
  if (rawUser) {
    try {
      const parsed = JSON.parse(rawUser);
      if (parsed?.role && typeof parsed.role === 'string') {
        return parsed.role;
      }
    } catch {
      // نادیده گرفتن JSON نامعتبر
    }
  }

  // ۲. استخراج claim نقش از توکن JWT
  const token = localStorage.getItem('token') || localStorage.getItem('accessToken');
  if (!token) return null;

  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const jsonStr = decodeURIComponent(
      atob(padded)
        .split('')
        .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
        .join('')
    );
    const payload = JSON.parse(jsonStr) as Record<string, unknown>;

    const roleClaim =
      payload['role'] ||
      payload['Role'] ||
      payload['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'];

    return typeof roleClaim === 'string' ? roleClaim : null;
  } catch {
    return null;
  }
}

export function AdminUsersNavLink() {
  const pathname = usePathname();
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const syncRole = () => {
      const role = extractRoleFromStorage();
      setIsAdmin(typeof role === 'string' && role.toLowerCase() === 'admin');
    };

    syncRole();
    window.addEventListener('storage', syncRole);
    return () => window.removeEventListener('storage', syncRole);
  }, [pathname]);

  if (!isAdmin) return null;

  const isActive = pathname?.startsWith('/admin/users');

  return (
    <Link
      href="/admin/users"
      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
        isActive
          ? 'bg-rose-600 text-white'
          : 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
      }`}
    >
      مدیریت کاربران
    </Link>
  );
}