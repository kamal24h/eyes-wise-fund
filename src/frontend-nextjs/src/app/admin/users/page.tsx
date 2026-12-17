import { AdminUsersManager } from '@/components/admin/AdminUsersManager';

export const dynamic = 'force-dynamic';

export default function AdminUsersPage() {
  return (
    <div className="p-3 sm:p-6 max-w-7xl mx-auto">
      <AdminUsersManager />
    </div>
  );
}