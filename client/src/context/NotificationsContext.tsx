import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { notificationsApi } from '../services';

interface NotificationsContextValue {
  unreadCount: number | null;
  countUnavailable: boolean;
  refreshUnreadCount: () => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextValue | undefined>(undefined);

function NotificationsSession({ children, signedIn }: { children: ReactNode; signedIn: boolean }) {
  const [unreadCount, setUnreadCount] = useState<number | null>(null);
  const [countUnavailable, setCountUnavailable] = useState(false);
  const mounted = useRef(false);
  const requestSequence = useRef(0);
  const requestController = useRef<AbortController | null>(null);
  const { pathname } = useLocation();

  const refreshUnreadCount = useCallback(async () => {
    if (!signedIn || !mounted.current || document.visibilityState === 'hidden') return;
    const sequence = ++requestSequence.current;
    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    try {
      const result = await notificationsApi.getUnreadCount(controller.signal);
      if (mounted.current && sequence === requestSequence.current) {
        setUnreadCount(result.unreadCount);
        setCountUnavailable(false);
      }
    } catch {
      if (mounted.current && sequence === requestSequence.current && !controller.signal.aborted) {
        // A count failure must not prevent using the rest of the app. The inbox offers retry.
        setCountUnavailable(true);
      }
    }
  }, [signedIn]);

  useEffect(() => {
    mounted.current = true;
    if (!signedIn)
      return () => {
        mounted.current = false;
      };

    const initial = window.setTimeout(() => void refreshUnreadCount(), 0);
    const interval = window.setInterval(() => void refreshUnreadCount(), 60_000);
    const refreshWhenVisible = () => void refreshUnreadCount();
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);

    return () => {
      mounted.current = false;
      requestSequence.current += 1;
      requestController.current?.abort();
      window.clearTimeout(initial);
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [signedIn, pathname, refreshUnreadCount]);

  return (
    <NotificationsContext.Provider value={{ unreadCount, countUnavailable, refreshUnreadCount }}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  // A different account (or logout) gets new state and cancels the previous account's requests.
  // Notification contents/counts are never written to localStorage or shared across sessions.
  return (
    <NotificationsSession key={user?.id ?? 'signed-out'} signedIn={Boolean(user)}>
      {children}
    </NotificationsSession>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useNotifications() {
  const value = useContext(NotificationsContext);
  if (!value) throw new Error('useNotifications must be used within NotificationsProvider');
  return value;
}
