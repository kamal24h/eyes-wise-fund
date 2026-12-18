function normalizeRole(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (Array.isArray(value)) {
    const first = value.find(
      (v): v is string => typeof v === 'string' && v.trim().length > 0
    );
    return first ? first.trim() : null;
  }
  return null;
}

export function extractRoleFromStorage(): string | null {
  if (typeof window === 'undefined') return null;

  const rawUser = localStorage.getItem('user');
  if (rawUser) {
    try {
      const parsed = JSON.parse(rawUser) as Record<string, unknown>;
      const nestedUser =
        parsed?.user && typeof parsed.user === 'object'
          ? (parsed.user as Record<string, unknown>)
          : null;

      const roleFromUser =
        normalizeRole(parsed?.role) ??
        normalizeRole(parsed?.Role) ??
        normalizeRole(nestedUser?.role) ??
        normalizeRole(nestedUser?.Role);

      if (roleFromUser) return roleFromUser;
    } catch {
      // نادیده گرفتن JSON نامعتبر
    }
  }

  const token =
    localStorage.getItem('token') ||
    localStorage.getItem('accessToken') ||
    localStorage.getItem('authToken') ||
    localStorage.getItem('jwt');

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

    return (
      normalizeRole(payload['role']) ??
      normalizeRole(payload['Role']) ??
      normalizeRole(payload['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'])
    );
  } catch {
    return null;
  }
}

export function isAdminUser(): boolean {
  const role = extractRoleFromStorage();
  return role?.toLowerCase() === 'admin';
}

export function notifyAuthChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('auth-changed'));
  }
}