import { compactParams, requestCollection, requestData } from './http';
import type { AppNotification, CollectionResult, NotificationQuery } from '../types';

export function listNotifications(
  query: NotificationQuery = {},
): Promise<CollectionResult<AppNotification>> {
  return requestCollection({
    method: 'GET',
    url: '/notifications',
    params: compactParams(query),
  });
}

export function getUnreadCount(signal?: AbortSignal): Promise<{ unreadCount: number }> {
  return requestData({ method: 'GET', url: '/notifications/unread-count', signal });
}

export function setRead(id: string, isRead: boolean): Promise<AppNotification> {
  return requestData({ method: 'PATCH', url: `/notifications/${id}`, data: { isRead } });
}

export function markAllRead(): Promise<{ updated: number }> {
  return requestData({ method: 'PATCH', url: '/notifications/read-all' });
}
