'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { nextSort, type SortState } from '@/lib/table-sort';
import { SortableTableHeader } from '@/components/fundamental/SortableTableHeader';

const columns = [
  ['name', 'نام و نام خانوادگی'], ['email', 'ایمیل'], ['role', 'نقش فعلی'],
  ['role', 'تغییر نقش'], ['active', 'وضعیت حساب'], ['id', 'عملیات'],
] as const;
type UserSort = typeof columns[number][0];

export type UserRole = 'Admin' | 'Analyst' | 'User';

export interface AdminUserItem {
  id: number;
  fullName: string;
  email: string;
  role: UserRole;
  tier: number | string;
  isActive: boolean;
  createdAtUtc: string;
}

interface UsersResponse {
  totalCount: number;
  page: number;
  pageSize: number;
  items: AdminUserItem[];
}

const ROLE_BADGES: Record<UserRole, { label: string; cls: string }> = {
  Admin: {
    label: 'مدیر کل (Admin)',
    cls: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  Analyst: {
    label: 'تحلیلگر (Analyst)',
    cls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  User: {
    label: 'کاربر عادی (User)',
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

function getAuthHeaders(): HeadersInit {
  const token =
    typeof window !== 'undefined'
      ? localStorage.getItem('token') || localStorage.getItem('accessToken')
      : null;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export function AdminUsersManager() {
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('');
  const [sort, setSort] = useState<SortState<UserSort>>(null);
  const requestId = useRef(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // فرم ایجاد کاربر جدید
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('User');
  const [creating, setCreating] = useState(false);

  // مودال بازنشانی رمز عبور
  const [resetTargetUser, setResetTargetUser] = useState<AdminUserItem | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const apiBase = process.env.NEXT_PUBLIC_API_URL || '';

  const closeResetModal = useCallback(() => {
    setResetTargetUser(null);
    setNewPassword('');
    setConfirmPassword('');
    setModalError(null);
    setResetting(false);
  }, []);

  // بستن مودال با کلید Escape
  useEffect(() => {
    if (!resetTargetUser) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeResetModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [resetTargetUser, closeResetModal]);

  const loadUsers = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (roleFilter) params.set('role', roleFilter);
      if (sort) {
        params.set('sort', sort.key);
        params.set('direction', sort.direction);
      }

      const res = await fetch(`${apiBase}/api/admin/users?${params.toString()}`, {
        headers: getAuthHeaders(),
        cache: 'no-store',
      });

      if (id !== requestId.current) return;
      if (res.status === 401 || res.status === 403) {
        setErrorMsg('دسترسی غیرمجاز: لطفاً با حساب کاربری دارای نقش Admin وارد شوید.');
        setUsers([]);
        return;
      }

      if (!res.ok) {
        throw new Error('خطا در دریافت لیست کاربران');
      }

      const data: UsersResponse = await res.json();
      if (id !== requestId.current) return;
      setUsers(data.items || []);
      setTotalCount(data.totalCount || 0);
    } catch (err) {
      if (id === requestId.current) setErrorMsg(err instanceof Error ? err.message : 'خطای ناشناخته رخ داد');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [apiBase, search, roleFilter, sort]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch(`${apiBase}/api/admin/users`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          fullName,
          email,
          password,
          role: newRole,
        }),
      });

      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.message || 'خطا در ایجاد کاربر جدید');
      }

      setSuccessMsg('کاربر جدید با موفقیت ایجاد شد.');
      setFullName('');
      setEmail('');
      setPassword('');
      setNewRole('User');
      setShowCreateForm(false);
      await loadUsers();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در ثبت کاربر');
    } finally {
      setCreating(false);
    }
  };

  const handleRoleChange = async (userId: number, role: UserRole) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`${apiBase}/api/admin/users/${userId}/access`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ role }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.message || 'خطا در بروزرسانی نقش کاربر');
      }
      setSuccessMsg('نقش کاربر بروزرسانی شد.');
      await loadUsers();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در تغییر نقش');
    }
  };

  const handleToggleActive = async (user: AdminUserItem) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`${apiBase}/api/admin/users/${user.id}/access`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ role: user.role, isActive: !user.isActive }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.message || 'خطا در تغییر وضعیت حساب');
      }
      setSuccessMsg(`وضعیت حساب ${user.email} بروزرسانی شد.`);
      await loadUsers();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در تغییر وضعیت');
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTargetUser) return;

    setModalError(null);
    if (newPassword.length < 6) {
      setModalError('رمز عبور جدید باید حداقل ۶ کاراکتر باشد.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setModalError('تکرار رمز عبور با رمز عبور جدید یکسان نیست.');
      return;
    }

    setResetting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch(`${apiBase}/api/admin/users/${resetTargetUser.id}/reset-password`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ newPassword }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.message || 'خطا در بازنشانی رمز عبور');
      }

      const targetEmail = resetTargetUser.email;
      closeResetModal();
      setSuccessMsg(`رمز عبور کاربر ${targetEmail} با موفقیت بازنشانی شد.`);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'خطا در بازنشانی رمز عبور');
    } finally {
      setResetting(false);
    }
  };

  const handleDeleteUser = async (user: AdminUserItem) => {
    if (!window.confirm(`آیا از حذف کاربر «${user.email}» مطمئن هستید؟`)) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`${apiBase}/api/admin/users/${user.id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || 'خطا در حذف کاربر');
      }
      setSuccessMsg('کاربر حذف شد.');
      await loadUsers();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در حذف کاربر');
    }
  };

  return (
    <div
      dir="rtl"
      className="space-y-5 bg-slate-50 p-4 sm:p-6 rounded-2xl border border-slate-200 text-slate-900"
    >
      {/* هدر صفحه */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">مدیریت کاربران و نقش‌ها</h1>
          <p className="text-xs text-slate-500 mt-1">
            تعداد کل کاربران یافت‌شده: {totalCount.toLocaleString('fa-IR')} نفر
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((prev) => !prev)}
          className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition cursor-pointer"
        >
          {showCreateForm ? 'بستن فرم کاربر جدید' : '+ ایجاد کاربر جدید'}
        </button>
      </div>

      {/* پیام‌های وضعیت */}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-medium">
          {successMsg}
        </div>
      )}

      {/* فرم ایجاد کاربر جدید */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateUser}
          className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 space-y-4"
        >
          <h2 className="text-base font-bold text-slate-800">افزودن کاربر جدید توسط ادمین</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                نام و نام خانوادگی
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثال: علی رضایی"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">ایمیل</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="user@example.com"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">رمز عبور</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="حداقل ۶ کاراکتر"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">نقش کاربر</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:border-indigo-500"
              >
                <option value="User">کاربر عادی (User)</option>
                <option value="Analyst">تحلیلگر (Analyst)</option>
                <option value="Admin">مدیر کل (Admin)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              {creating ? 'در حال ذخیره...' : 'ثبت کاربر'}
            </button>
          </div>
        </form>
      )}

      {/* فیلتر جستجو و نقش */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="جستجو بر اساس نام یا ایمیل..."
          className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-indigo-500"
        />

        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:border-indigo-500"
        >
          <option value="">همه نقش‌ها</option>
          <option value="Admin">Admin</option>
          <option value="Analyst">Analyst</option>
          <option value="User">User</option>
        </select>

        <button
          type="button"
          onClick={loadUsers}
          className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-sm font-medium cursor-pointer"
        >
          بروزرسانی لیست
        </button>
      </div>

      {/* جدول کاربران */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-700 text-xs border-b border-slate-200">
                {columns.map(([key, label], i) => <SortableTableHeader key={label} label={label}
                  direction={sort?.key === key ? sort.direction : undefined}
                  sortLabel={i === 3 ? 'تغییر نقش (بر اساس نقش فعلی)' : key === 'id' ? 'عملیات (بر اساس شناسهٔ کاربر)' : undefined}
                  onClick={() => setSort(current => nextSort(current, key))}
                  className={`py-3 px-4 font-bold ${i < 2 ? 'text-right' : 'text-center'}`} />)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    در حال بارگذاری اطلاعات کاربران...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    کاربری با این مشخصات یافت نشد.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const badge = ROLE_BADGES[u.role] || ROLE_BADGES.User;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">{u.fullName}</td>
                      <td className="py-3 px-4 text-slate-600 font-mono text-xs">{u.email}</td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full border text-xs font-bold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:border-indigo-500"
                        >
                          <option value="User">User</option>
                          <option value="Analyst">Analyst</option>
                          <option value="Admin">Admin</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(u)}
                          className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
                            u.isActive
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {u.isActive ? 'فعال' : 'غیرفعال'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="inline-flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setResetTargetUser(u);
                              setNewPassword('');
                              setConfirmPassword('');
                              setModalError(null);
                            }}
                            className="px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold cursor-pointer"
                          >
                            تغییر رمز
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            className="px-2.5 py-1 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer"
                          >
                            حذف
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* مودال بازنشانی رمز عبور */}
      {resetTargetUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-password-modal-title"
          onClick={closeResetModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2
                  id="reset-password-modal-title"
                  className="text-base font-extrabold text-slate-900"
                >
                  بازنشانی رمز عبور کاربر
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {resetTargetUser.fullName} ({resetTargetUser.email})
                </p>
              </div>
              <button
                type="button"
                onClick={closeResetModal}
                aria-label="بستن مودال"
                className="w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 flex items-center justify-center text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {modalError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {modalError}
              </div>
            )}

            <form onSubmit={handleResetPasswordSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  رمز عبور جدید
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoFocus
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="حداقل ۶ کاراکتر"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  تکرار رمز عبور جدید
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="تکرار رمز عبور جدید"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeResetModal}
                  disabled={resetting}
                  className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={resetting}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  {resetting ? 'در حال ثبت...' : 'ذخیره رمز جدید'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
} 