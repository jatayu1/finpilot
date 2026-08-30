import type { ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';
import type { Role } from '../context/AuthContext';

// ⚠️ COSMETIC ONLY (rule #9). This hides/shows UI based on the current role — a UX nicety so
// users don't see controls they can't use. It is NOT security. Every protected action is
// re-checked on the SERVER (authenticate + roleGuard). Never rely on this to protect anything;
// a user can trivially bypass client-side code. The frontend hides; the backend enforces.
export function RoleGuard({
  allow,
  children,
  fallback = null,
}: {
  allow: Role[];
  children: ReactNode;
  fallback?: ReactNode; // what to show when not allowed; default null = render nothing (hidden)
}) {
  const { role } = useAuth();

  if (!role || !allow.includes(role)) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}
