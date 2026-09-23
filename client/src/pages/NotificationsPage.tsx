import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Bell,
  Check,
  CheckCheck,
  ClipboardCheck,
  Flag,
  Handshake,
  Mail,
  MessageSquareText,
  PiggyBank,
  RefreshCw,
} from 'lucide-react';
import { AppShell, PageIntro } from '../components/AppShell';
import { AsyncBoundary } from '../components/AsyncBoundary';
import { Pagination } from '../components/Pagination';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { useResource } from '../hooks/useResource';
import { getApiErrorMessage, notificationsApi } from '../services';
import type { AppNotification, NotificationKind } from '../types';
import styles from './NotificationsPage.module.css';

const PAGE_SIZE = 20;

const KIND_DETAILS: Record<NotificationKind, { label: string; icon: typeof Bell }> = {
  RECOMMENDATION: { label: 'Recommendation', icon: MessageSquareText },
  BUDGET: { label: 'Budget', icon: PiggyBank },
  ENGAGEMENT: { label: 'Engagement', icon: Handshake },
  APPLICATION: { label: 'Advisor application', icon: ClipboardCheck },
  REPORT: { label: 'Report', icon: Flag },
};

/** Notification destinations are app routes, never external URLs or executable schemes. */
function internalDestination(link: string | null): string | null {
  if (!link || !link.startsWith('/') || link.startsWith('//') || link.includes('\\')) return null;
  const url = new URL(link, window.location.origin);
  return url.origin === window.location.origin ? `${url.pathname}${url.search}${url.hash}` : null;
}

function NotificationInbox({
  unreadOnly,
  page,
  changeView,
}: {
  unreadOnly: boolean;
  page: number;
  changeView: (unreadOnly: boolean, page: number) => void;
}) {
  const navigate = useNavigate();
  const { refreshMe } = useAuth();
  const { unreadCount, countUnavailable, refreshUnreadCount } = useNotifications();
  const feed = useResource(() =>
    notificationsApi.listNotifications({
      page,
      pageSize: PAGE_SIZE,
      isRead: unreadOnly ? false : undefined,
    }),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const pending = useRef(false);
  const mounted = useRef(false);
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const rows = feed.data?.data ?? [];
  const total = feed.data?.total ?? 0;
  const disabled = busy !== null || feed.loading;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!feed.data || feed.loading) return;
    const lastPage = Math.max(1, Math.ceil(feed.data.total / PAGE_SIZE));
    // Saved URLs can point past the final page after alerts are read in another tab.
    if (page > lastPage) changeView(unreadOnly, lastPage);
  }, [feed.data, feed.loading, page, unreadOnly, changeView]);

  async function refresh() {
    await Promise.all([feed.reload(), refreshUnreadCount()]);
  }

  async function changeRead(notification: AppNotification) {
    if (pending.current) return;
    pending.current = true;
    setBusy(notification.id);
    setActionError(null);
    try {
      const updated = await notificationsApi.setRead(notification.id, !notification.isRead);
      if (!mounted.current) return;
      feed.setData((current) =>
        current
          ? {
              ...current,
              data: current.data.map((row) => (row.id === updated.id ? updated : row)),
            }
          : current,
      );
      setAnnouncement(
        updated.isRead ? 'Notification marked as read.' : 'Notification marked as unread.',
      );
      void refreshUnreadCount();
      if (unreadOnly) {
        // Reading the last item on a later page must not strand the user on an empty page.
        const lastPage = Math.max(1, Math.ceil(Math.max(0, total - 1) / PAGE_SIZE));
        if (page > lastPage) changeView(true, lastPage);
        else await feed.reload();
        if (mounted.current) summaryRef.current?.focus();
      }
    } catch (error) {
      if (mounted.current)
        setActionError(getApiErrorMessage(error, 'Could not update the notification.'));
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  async function markAllRead() {
    if (pending.current) return;
    pending.current = true;
    setBusy('all');
    setActionError(null);
    try {
      const { updated } = await notificationsApi.markAllRead();
      if (!mounted.current) return;
      setAnnouncement(`${updated} notification${updated === 1 ? '' : 's'} marked as read.`);
      void refreshUnreadCount();
      if (unreadOnly && page > 1) changeView(true, 1);
      else await feed.reload();
      if (mounted.current) summaryRef.current?.focus();
    } catch (error) {
      if (mounted.current)
        setActionError(getApiErrorMessage(error, 'Could not mark all notifications as read.'));
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  async function openNotification(notification: AppNotification, destination: string) {
    if (pending.current) return;
    pending.current = true;
    setBusy(notification.id);
    setActionError(null);
    try {
      if (!notification.isRead) {
        const updated = await notificationsApi.setRead(notification.id, true);
        if (!mounted.current) return;
        feed.setData((current) =>
          current
            ? {
                ...current,
                data: current.data.map((row) => (row.id === updated.id ? updated : row)),
              }
            : current,
        );
        void refreshUnreadCount();
      }
      // An approval can grant a new advisor role while this browser tab is already open.
      if (notification.kind === 'APPLICATION') await refreshMe();
      if (mounted.current) navigate(destination);
    } catch (error) {
      if (mounted.current)
        setActionError(
          getApiErrorMessage(error, 'Could not open this notification. Please try again.'),
        );
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  function handleOpen(
    event: MouseEvent<HTMLAnchorElement>,
    notification: AppNotification,
    destination: string,
  ) {
    // Preserve the standard link behavior for a new tab/window or copied link address.
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    if (!disabled) void openNotification(notification, destination);
  }

  const hasUnread = unreadCount !== 0 || rows.some((row) => !row.isRead);

  return (
    <section className={styles.inbox} aria-label="Saved notifications">
      <div className={styles.toolbar}>
        <div className={styles.filters} role="group" aria-label="Filter notifications">
          <button
            type="button"
            aria-pressed={!unreadOnly}
            onClick={() => changeView(false, 1)}
            disabled={busy !== null}
          >
            All
          </button>
          <button
            type="button"
            aria-pressed={unreadOnly}
            onClick={() => changeView(true, 1)}
            disabled={busy !== null}
          >
            Unread
            {unreadCount !== null && <span className={styles.filterCount}>{unreadCount}</span>}
          </button>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={() => void refresh()}
            disabled={disabled}
          >
            <RefreshCw size={16} aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={() => void markAllRead()}
            disabled={disabled || !hasUnread}
          >
            <CheckCheck size={17} aria-hidden="true" />
            {busy === 'all' ? 'Marking as read…' : 'Mark all as read'}
          </button>
        </div>
      </div>

      <p ref={summaryRef} tabIndex={-1} className={styles.summary}>
        {unreadOnly ? 'Unread notifications' : 'All notifications'} · Newest first
        {feed.loading && feed.data ? ' · Refreshing…' : ''}
      </p>
      {countUnavailable && (
        <p className={styles.warning}>
          The unread count could not refresh. Select Refresh to try again.
        </p>
      )}
      {actionError && (
        <p className={styles.error} role="alert">
          {actionError}
        </p>
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <AsyncBoundary
        loading={feed.loading && !feed.data}
        error={feed.error}
        onRetry={refresh}
        isEmpty={!rows.length}
        emptyMedia={false}
        emptyTitle={unreadOnly ? 'You’re all caught up' : 'No notifications yet'}
        emptyMessage={
          unreadOnly
            ? 'There are no unread notifications in this view.'
            : 'New budget alerts and updates from your advisor activity will appear here.'
        }
        emptyAction={
          unreadOnly ? (
            <button
              type="button"
              className="button button-secondary button-small"
              onClick={() => changeView(false, 1)}
            >
              View all notifications
            </button>
          ) : undefined
        }
      >
        <ol className={styles.list} aria-label="Notifications" aria-busy={feed.loading}>
          {rows.map((notification) => {
            const { label, icon: Icon } = KIND_DETAILS[notification.kind] ?? {
              label: 'Update',
              icon: Bell,
            };
            const destination = internalDestination(notification.link);
            const date = new Date(notification.createdAt);
            return (
              <li key={notification.id}>
                <article
                  className={`${styles.notification}${notification.isRead ? '' : ` ${styles.unread}`}`}
                  aria-labelledby={`notification-${notification.id}`}
                >
                  <span className={styles.icon} aria-hidden="true">
                    <Icon size={20} />
                  </span>
                  <div className={styles.content}>
                    <div className={styles.meta}>
                      <span>{label}</span>
                      <time dateTime={notification.createdAt} title={date.toLocaleString()}>
                        {date.toLocaleString(undefined, {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </time>
                      {!notification.isRead && <span className={styles.unreadLabel}>Unread</span>}
                    </div>
                    <h2 id={`notification-${notification.id}`}>
                      {destination ? (
                        <Link
                          to={destination}
                          onClick={(event) => handleOpen(event, notification, destination)}
                          aria-disabled={disabled}
                        >
                          {notification.title}
                          <ArrowUpRight size={15} aria-hidden="true" />
                        </Link>
                      ) : (
                        notification.title
                      )}
                    </h2>
                    <p className={styles.body}>{notification.body}</p>
                  </div>
                  <button
                    type="button"
                    className={`button button-secondary button-small ${styles.readButton}`}
                    aria-label={`${notification.isRead ? 'Mark as unread' : 'Mark as read'}: ${notification.title}`}
                    onClick={() => void changeRead(notification)}
                    disabled={disabled}
                  >
                    {notification.isRead ? (
                      <Mail size={16} aria-hidden="true" />
                    ) : (
                      <Check size={16} aria-hidden="true" />
                    )}
                    {busy === notification.id
                      ? 'Updating…'
                      : notification.isRead
                        ? 'Mark as unread'
                        : 'Mark as read'}
                  </button>
                </article>
              </li>
            );
          })}
        </ol>
      </AsyncBoundary>
      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={total}
        onPageChange={(next) => changeView(unreadOnly, next)}
        disabled={disabled}
        siblingCount={1}
        className={styles.pagination}
      />
      <p className={styles.note}>
        These are saved in-app updates, not email or push alerts. Opening an update marks it as
        read; it does not change a payment, budget, or engagement.
      </p>
    </section>
  );
}

export default function NotificationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const unreadOnly = searchParams.get('filter') === 'unread';
  const parsedPage = Number(searchParams.get('page') ?? 1);
  const page = Number.isSafeInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const changeView = useCallback(
    (nextUnreadOnly: boolean, nextPage: number) => {
      const params = new URLSearchParams();
      if (nextUnreadOnly) params.set('filter', 'unread');
      if (nextPage > 1) params.set('page', String(nextPage));
      setSearchParams(params);
    },
    [setSearchParams],
  );

  return (
    <AppShell title="Notifications" eyebrow="Account">
      <PageIntro>
        Keep track of budget alerts, advisor recommendations, and important account updates. Only
        notifications addressed to you appear here.
      </PageIntro>
      <NotificationInbox
        key={`${unreadOnly}:${page}`}
        unreadOnly={unreadOnly}
        page={page}
        changeView={changeView}
      />
    </AppShell>
  );
}
