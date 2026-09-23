import { EntityManager, FindOptionsWhere } from 'typeorm';
import { NotFoundError, ValidationError } from '../common/AppError';
import { AppDataSource } from '../config/data-source';
import { NotificationQueryDto } from '../dto/notification.dto';
import { Notification, NotificationKind } from '../entities/Notification';

export type PublicNotification = Pick<
  Notification,
  'id' | 'kind' | 'title' | 'body' | 'link' | 'isRead' | 'createdAt'
>;

function toPublic(notification: Notification): PublicNotification {
  return {
    id: notification.id,
    kind: notification.kind,
    title: notification.title,
    body: notification.body,
    link: notification.link,
    isRead: notification.isRead,
    createdAt: notification.createdAt,
  };
}

/** Use the business action's manager so its alert commits or rolls back with it. */
export async function notify(
  userId: string,
  kind: NotificationKind,
  title: string,
  body: string,
  link: string | null,
  options: { manager?: EntityManager; dedupKey?: string } = {},
): Promise<void> {
  if (link !== null && (!/^\/(?!\/)/.test(link) || /[\\\r\n]/.test(link))) {
    throw new ValidationError('Notification links must be internal app paths.');
  }

  const manager = options.manager ?? AppDataSource.manager;
  const insertion = manager
    .createQueryBuilder()
    .insert()
    .into(Notification)
    .values({ userId, kind, title, body, link, dedupKey: options.dedupKey ?? null });

  // PostgreSQL ON CONFLICT DO NOTHING keeps a duplicate from aborting the surrounding
  // transaction. Other failures (e.g. foreign keys) still propagate and roll it back.
  if (options.dedupKey !== undefined) insertion.orIgnore();
  await insertion.execute();
}

export async function listForOwner(userId: string, query: NotificationQueryDto) {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;
  const where: FindOptionsWhere<Notification> = { userId };
  if (query.isRead !== undefined) where.isRead = query.isRead;
  const [rows, total] = await AppDataSource.getRepository(Notification).findAndCount({
    where,
    order: { createdAt: 'DESC', id: 'DESC' },
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  return { rows: rows.map(toPublic), total, page, pageSize };
}

export async function unreadCount(userId: string) {
  return {
    unreadCount: await AppDataSource.getRepository(Notification).countBy({
      userId,
      isRead: false,
    }),
  };
}

export async function markAllRead(userId: string) {
  const result = await AppDataSource.getRepository(Notification).update(
    { userId, isRead: false },
    { isRead: true },
  );
  return { updated: result.affected ?? 0 };
}

export async function setRead(userId: string, id: string, isRead: boolean) {
  const result = await AppDataSource.getRepository(Notification)
    .createQueryBuilder()
    .update(Notification)
    .set({ isRead })
    .where('id = :id AND "userId" = :userId', { id, userId })
    .returning('*')
    .execute();

  const notification = (result.raw as Notification[])[0];
  if (!notification) throw new NotFoundError('Notification not found.');
  return toPublic(notification);
}
