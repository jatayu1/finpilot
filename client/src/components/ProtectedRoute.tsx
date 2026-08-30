import { Navigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../context/AuthContext';

// Gate for any page that requires a logged-in user.
// While the initial /me check is still running (isLoading), we show a placeholder — we don't
// YET know whether the user is authenticated, so we must not redirect prematurely (that would
// bounce a logged-in user to /login on every refresh). Once resolved: no user → /login.
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="app-main">
        <p className="muted">Loading…</p>
      </div>
    );
  }

  if (!user) {
    // `replace` so the back button doesn't return to the guarded page after being redirected.
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}
