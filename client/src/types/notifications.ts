import type { PaginationQuery } from './api';

export type NotificationKind =
  'RECOMMENDATION' | 'BUDGET' | 'ENGAGEMENT' | 'APPLICATION' | 'REPORT';

/** Saved, private in-app alert. This is not a browser push notification. */
export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationQuery extends PaginationQuery {
  isRead?: boolean;
}
