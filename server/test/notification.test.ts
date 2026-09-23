import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { In } from 'typeorm';
import app from '../src/app';
import { AppDataSource } from '../src/config/data-source';
import { Notification, NotificationKind } from '../src/entities/Notification';
import { User, UserRole } from '../src/entities/User';
import { notify } from '../src/services/notification.service';

const marker = randomUUID();
const users: { id: string; token: string }[] = [];
const auth = (index = 0) => `Bearer ${users[index].token}`;
const repository = () => AppDataSource.getRepository(Notification);

beforeAll(async () => {
  await AppDataSource.initialize();
  for (const role of [UserRole.MEMBER, UserRole.ADVISOR, UserRole.ADMIN]) {
    const response = await request(app)
      .post('/api/auth/register')
      .send({
        email: `notification-${role.toLowerCase()}-${marker}@test.local`,
        password: 'Test1234',
        fullName: `Notification ${role}`,
      })
      .expect(201);
    users.push({ id: response.body.data.user.id, token: response.body.data.token });
    await AppDataSource.getRepository(User).update(response.body.data.user.id, { role });
  }
});

beforeEach(async () => {
  await repository().delete({ userId: In(users.map((user) => user.id)) });
});

afterAll(async () => {
  await AppDataSource.getRepository(User).delete({ id: In(users.map((user) => user.id)) });
  await AppDataSource.destroy();
});

async function add(userIndex = 0, title = 'New recommendation') {
  await notify(
    users[userIndex].id,
    NotificationKind.RECOMMENDATION,
    title,
    'Your advisor shared a recommendation.',
    '/engagements',
  );
  return repository().findOneByOrFail({ userId: users[userIndex].id, title });
}

describe('Notifications: private persisted inbox', () => {
  it('requires authentication and makes the same inbox API available to every role', async () => {
    await request(app).get('/api/notifications').expect(401);
    await request(app).get('/api/notifications/unread-count').expect(401);
    await request(app).patch('/api/notifications/read-all').expect(401);
    await request(app)
      .patch(`/api/notifications/${randomUUID()}`)
      .send({ isRead: true })
      .expect(401);

    for (let index = 0; index < users.length; index += 1) {
      await add(index);
      const response = await request(app)
        .get('/api/notifications')
        .set('Authorization', auth(index))
        .expect(200);
      expect(response.body.total).toBe(1);
      expect(response.body.data).toHaveLength(1);
      expect(response.body.data[0]).not.toHaveProperty('userId');
      expect(response.body.data[0]).not.toHaveProperty('dedupKey');
      expect(Object.keys(response.body.data[0]).sort()).toEqual(
        ['id', 'kind', 'title', 'body', 'link', 'isRead', 'createdAt'].sort(),
      );
      expect(response.body.data[0].isRead).toBe(false);
    }
  });

  it('paginates newest first without disclosing another recipient and filters read state', async () => {
    for (let index = 0; index < 4; index += 1) await add(0, `Notification ${index}`);
    await add(1, 'Private advisor notification');
    const expected = await repository().find({
      where: { userId: users[0].id },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    const firstPage = await request(app)
      .get('/api/notifications?page=1&pageSize=2')
      .set('Authorization', auth())
      .expect(200);
    expect(firstPage.body).toMatchObject({ total: 4, page: 1, pageSize: 2 });
    expect(firstPage.body.data.map((row: Notification) => row.id)).toEqual(
      expected.slice(0, 2).map((row) => row.id),
    );
    const secondPage = await request(app)
      .get('/api/notifications?page=2&pageSize=2')
      .set('Authorization', auth())
      .expect(200);
    expect(secondPage.body.data.map((row: Notification) => row.id)).toEqual(
      expected.slice(2).map((row) => row.id),
    );

    await repository().update(expected[0].id, { isRead: true });
    const unread = await request(app)
      .get('/api/notifications?isRead=false')
      .set('Authorization', auth())
      .expect(200);
    expect(unread.body.total).toBe(3);
    const read = await request(app)
      .get('/api/notifications?isRead=true')
      .set('Authorization', auth())
      .expect(200);
    expect(read.body.total).toBe(1);
    expect(read.body.data[0].id).toBe(expected[0].id);
    const count = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', auth())
      .expect(200);
    expect(count.body.data).toEqual({ unreadCount: 3 });
  });

  it('marks only owned notifications read/unread and strips attempted content/owner changes', async () => {
    const own = await add();
    const foreign = await add(1);
    const read = await request(app)
      .patch(`/api/notifications/${own.id}`)
      .set('Authorization', auth())
      .send({ isRead: true, title: 'Changed title', userId: users[1].id })
      .expect(200);
    expect(read.body.data).toMatchObject({ id: own.id, title: own.title, isRead: true });
    expect(read.body.data).not.toHaveProperty('dedupKey');
    expect(read.body.data).not.toHaveProperty('userId');
    const unread = await request(app)
      .patch(`/api/notifications/${own.id}`)
      .set('Authorization', auth())
      .send({ isRead: false })
      .expect(200);
    expect(unread.body.data.isRead).toBe(false);
    const forbidden = await request(app)
      .patch(`/api/notifications/${foreign.id}`)
      .set('Authorization', auth())
      .send({ isRead: true })
      .expect(404);
    const missing = await request(app)
      .patch(`/api/notifications/${randomUUID()}`)
      .set('Authorization', auth())
      .send({ isRead: true })
      .expect(404);
    expect(forbidden.body).toEqual(missing.body);
    expect((await repository().findOneByOrFail({ id: foreign.id })).isRead).toBe(false);
    expect((await repository().findOneByOrFail({ id: own.id })).userId).toBe(users[0].id);
  });

  it('marks all read idempotently without marking anyone else’s notifications', async () => {
    await add(0, 'First');
    await add(0, 'Second');
    const foreign = await add(1);
    const first = await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', auth())
      .send({ userId: users[1].id })
      .expect(200);
    expect(first.body.data).toEqual({ updated: 2 });
    const repeat = await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', auth())
      .expect(200);
    expect(repeat.body.data).toEqual({ updated: 0 });
    expect((await repository().findOneByOrFail({ id: foreign.id })).isRead).toBe(false);
    const count = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', auth())
      .expect(200);
    expect(count.body.data.unreadCount).toBe(0);
  });

  it('validates pagination, filters, identifiers and booleans, with no public create endpoint', async () => {
    for (const query of [
      'page=0',
      'page=1.5',
      'page=invalid',
      'page=1000001',
      'pageSize=0',
      'pageSize=101',
      'pageSize=NaN',
      'isRead=yes',
      'isRead=0',
      'isRead=false&isRead=true',
    ]) {
      await request(app)
        .get(`/api/notifications?${query}`)
        .set('Authorization', auth())
        .expect(400);
    }
    const own = await add();
    for (const body of [{}, { isRead: 'false' }, { isRead: 0 }, { isRead: null }]) {
      await request(app)
        .patch(`/api/notifications/${own.id}`)
        .set('Authorization', auth())
        .send(body)
        .expect(400);
    }
    await request(app)
      .patch('/api/notifications/not-an-id')
      .set('Authorization', auth())
      .send({ isRead: true })
      .expect(400);
    await request(app)
      .post('/api/notifications')
      .set('Authorization', auth())
      .send({ userId: users[1].id, title: 'Forged notification' })
      .expect(404);
    expect(await repository().countBy({ userId: users[1].id })).toBe(0);
  });
});

describe('Internal notify helper', () => {
  it('deduplicates concurrent event retries per recipient without resetting read state', async () => {
    const event = (userIndex = 0) =>
      notify(
        users[userIndex].id,
        NotificationKind.BUDGET,
        'Budget exceeded',
        'Review it.',
        '/budgets',
        {
          dedupKey: 'budget:example:2026-09',
        },
      );
    await Promise.all([event(), event(), event()]);
    expect(await repository().countBy({ userId: users[0].id })).toBe(1);
    await repository().update({ userId: users[0].id }, { isRead: true });
    await event();
    await event(1);
    expect(await repository().countBy({ userId: users[0].id, isRead: false })).toBe(0);
    expect(await repository().countBy({ userId: users[1].id })).toBe(1);
  });

  it('rolls back alerts with their business transaction and permits later retry', async () => {
    await expect(
      AppDataSource.transaction(async (manager) => {
        await notify(users[0].id, NotificationKind.ENGAGEMENT, 'Request accepted', 'Ready.', null, {
          manager,
          dedupKey: 'rollback-test',
        });
        throw new Error('Simulated business failure');
      }),
    ).rejects.toThrow('Simulated business failure');
    expect(await repository().countBy({ userId: users[0].id })).toBe(0);

    await AppDataSource.transaction(async (manager) => {
      for (let index = 0; index < 2; index += 1) {
        await notify(users[0].id, NotificationKind.ENGAGEMENT, 'Request accepted', 'Ready.', null, {
          manager,
          dedupKey: 'rollback-test',
        });
      }
      // A duplicate must not poison the transaction or prevent later successful writes.
      await notify(users[0].id, NotificationKind.APPLICATION, 'Approved', 'Welcome.', '/advisor', {
        manager,
      });
    });
    expect(await repository().countBy({ userId: users[0].id })).toBe(2);
  });

  it('rejects external links and propagates foreign-key failures instead of swallowing them', async () => {
    for (const link of [
      'https://example.com',
      '//example.com',
      '/\\example.com',
      '/\nexample.com',
    ]) {
      await expect(
        notify(users[0].id, NotificationKind.REPORT, 'Reviewed', 'Update.', link),
      ).rejects.toThrow('Notification links must be internal app paths.');
    }
    await expect(
      notify(randomUUID(), NotificationKind.REPORT, 'Reviewed', 'Update.', null, {
        dedupKey: 'foreign-key-check',
      }),
    ).rejects.toThrow();
    expect(await repository().countBy({ userId: users[0].id })).toBe(0);
  });
});
