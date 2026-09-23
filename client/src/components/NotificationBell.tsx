import { Bell } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useNotifications } from '../context/NotificationsContext';
import styles from './NotificationBell.module.css';

export function NotificationBell({ mobile = false }: { mobile?: boolean }) {
  const { unreadCount, countUnavailable } = useNotifications();
  const label = countUnavailable
    ? 'Notifications (unread count unavailable)'
    : unreadCount === null
      ? 'Notifications'
      : `Notifications (${unreadCount} unread)`;

  return (
    <NavLink
      to="/notifications"
      className={({ isActive }) =>
        `${styles.bell} ${mobile ? styles.mobileBell : styles.desktopBell}${isActive ? ` ${styles.active}` : ''}`
      }
      aria-label={label}
      title={countUnavailable ? 'Open notifications to retry loading your alerts' : label}
    >
      <Bell size={21} aria-hidden="true" />
      {unreadCount !== null && unreadCount > 0 && (
        <span className={styles.badge} aria-hidden="true">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </NavLink>
  );
}
