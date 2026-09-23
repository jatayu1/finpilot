import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import api, { TOKEN_KEY } from '../services/api';
import type { NumberGrouping, ThemePreference } from '../types';

export type Role = 'MEMBER' | 'ADVISOR' | 'ADMIN';
export type Status = 'ACTIVE' | 'SUSPENDED';

// The user shape the frontend holds (mirrors what /me and login return).
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  status: Status;
  baseCurrency: string;
  themePreference: ThemePreference;
  numberGrouping: NumberGrouping;
  avatarUrl: string | null;
  hasAdvisorProfile?: boolean; // present from /me; absent right after login (hence optional)
}

interface AuthContextValue {
  user: AuthUser | null;
  role: Role | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, fullName: string) => Promise<void>;
  logout: () => void;
  refreshMe: () => Promise<void>;
  updateCurrentUser: (updates: Partial<AuthUser>) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(() => Boolean(localStorage.getItem(TOKEN_KEY)));

  // Fetch the current user from the API (on load, and reusable after profile changes).
  async function refreshMe() {
    const token = localStorage.getItem(TOKEN_KEY);
    const res = await api.get('/auth/me');
    // A role refresh from a notification must not restore an account after logout/switching users.
    if (token && localStorage.getItem(TOKEN_KEY) === token) setUser(res.data.data);
  }

  async function login(email: string, password: string) {
    const res = await api.post('/auth/login', { email, password });
    localStorage.setItem(TOKEN_KEY, res.data.data.token); // the api interceptor reads this
    setUser(res.data.data.user);
  }

  async function register(email: string, password: string, fullName: string) {
    const res = await api.post('/auth/register', { email, password, fullName });
    localStorage.setItem(TOKEN_KEY, res.data.data.token);
    setUser(res.data.data.user);
  }

  function logout() {
    // Stateless JWT: nothing to invalidate server-side, so just discard the token client-side.
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
  }

  function updateCurrentUser(updates: Partial<AuthUser>) {
    setUser((current) => (current ? { ...current, ...updates } : current));
  }

  // On app load: if a token exists, hydrate the user from /me. Either way, stop loading so the
  // app can render (ProtectedRoute waits on isLoading to avoid flashing /login on a refresh).
  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return;
    const timer = window.setTimeout(() => {
      refreshMe()
        .catch(() => {
          // Token invalid/expired → clear it (the response interceptor also handles a 401).
          localStorage.removeItem(TOKEN_KEY);
          setUser(null);
        })
        .finally(() => setIsLoading(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const role = user?.role ?? null;

  return (
    <AuthContext.Provider
      value={{ user, role, isLoading, login, register, logout, refreshMe, updateCurrentUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// Consume the context. Throws a clear error if used outside <AuthProvider>.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an <AuthProvider>');
  }
  return ctx;
}
