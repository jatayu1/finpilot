import 'reflect-metadata';
import request from 'supertest';
import app from '../src/app';
import { AppDataSource } from '../src/config/data-source';
import { NumberGrouping, ThemePreference, User } from '../src/entities/User';

const marker = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const email = `user-preferences-${marker}@test.local`;
const password = 'Test1234';
let token = '';

const authUserKeys = [
  'avatarUrl',
  'baseCurrency',
  'email',
  'fullName',
  'id',
  'numberGrouping',
  'role',
  'status',
  'themePreference',
];

const profileKeys = [...authUserKeys, 'createdAt', 'updatedAt'];

beforeAll(async () => {
  await AppDataSource.initialize();
});

afterAll(async () => {
  await AppDataSource.getRepository(User).delete({ email });
  await AppDataSource.destroy();
});

describe('User preferences API', () => {
  it('registers users with Indian grouping and the system theme by default', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ email, password, fullName: 'Preference Test User' });

    expect(response.status).toBe(201);
    expect(response.body.data.user).toMatchObject({
      email,
      numberGrouping: NumberGrouping.INDIAN,
      themePreference: ThemePreference.SYSTEM,
    });
    expect(Object.keys(response.body.data.user).sort()).toEqual([...authUserKeys].sort());
    expect(response.body.data.user).not.toHaveProperty('passwordHash');
    token = response.body.data.token;

    const persisted = await AppDataSource.getRepository(User).findOneByOrFail({ email });
    expect(persisted.numberGrouping).toBe(NumberGrouping.INDIAN);
    expect(persisted.themePreference).toBe(ThemePreference.SYSTEM);
  });

  it('persists valid preferences and returns a safe public profile', async () => {
    const response = await request(app)
      .patch('/api/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({
        numberGrouping: NumberGrouping.INTERNATIONAL,
        themePreference: ThemePreference.DARK,
      });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      email,
      numberGrouping: NumberGrouping.INTERNATIONAL,
      themePreference: ThemePreference.DARK,
    });
    expect(Object.keys(response.body.data).sort()).toEqual([...profileKeys].sort());
    expect(response.body.data).not.toHaveProperty('passwordHash');

    const persisted = await AppDataSource.getRepository(User).findOneByOrFail({ email });
    expect(persisted.numberGrouping).toBe(NumberGrouping.INTERNATIONAL);
    expect(persisted.themePreference).toBe(ThemePreference.DARK);
  });

  it('returns persisted preferences from auth/me and a fresh login', async () => {
    const meResponse = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(meResponse.status).toBe(200);
    expect(meResponse.body.data).toMatchObject({
      email,
      numberGrouping: NumberGrouping.INTERNATIONAL,
      themePreference: ThemePreference.DARK,
      hasAdvisorProfile: false,
    });
    expect(Object.keys(meResponse.body.data).sort()).toEqual(
      [...authUserKeys, 'hasAdvisorProfile'].sort(),
    );
    expect(meResponse.body.data).not.toHaveProperty('passwordHash');

    const loginResponse = await request(app).post('/api/auth/login').send({ email, password });

    expect(loginResponse.status).toBe(200);
    expect(loginResponse.body.data.user).toMatchObject({
      email,
      numberGrouping: NumberGrouping.INTERNATIONAL,
      themePreference: ThemePreference.DARK,
    });
    expect(Object.keys(loginResponse.body.data.user).sort()).toEqual([...authUserKeys].sort());
    expect(loginResponse.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('supports a partial preference update without resetting the other choice', async () => {
    const response = await request(app)
      .patch('/api/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ numberGrouping: NumberGrouping.INDIAN });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      numberGrouping: NumberGrouping.INDIAN,
      themePreference: ThemePreference.DARK,
    });

    await request(app)
      .patch('/api/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ numberGrouping: NumberGrouping.INTERNATIONAL })
      .expect(200);
  });

  it('rejects invalid enum values without changing either preference', async () => {
    const invalidGrouping = await request(app)
      .patch('/api/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ numberGrouping: 'WESTERN', themePreference: ThemePreference.LIGHT });

    expect(invalidGrouping.status).toBe(400);

    const invalidTheme = await request(app)
      .patch('/api/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ numberGrouping: NumberGrouping.INDIAN, themePreference: 'MIDNIGHT' });

    expect(invalidTheme.status).toBe(400);

    await request(app)
      .patch('/api/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ numberGrouping: null })
      .expect(400);

    await request(app)
      .patch('/api/users/me/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ numberGroupng: NumberGrouping.INDIAN })
      .expect(400);

    const persisted = await AppDataSource.getRepository(User).findOneByOrFail({ email });
    expect(persisted.numberGrouping).toBe(NumberGrouping.INTERNATIONAL);
    expect(persisted.themePreference).toBe(ThemePreference.DARK);
  });
});
