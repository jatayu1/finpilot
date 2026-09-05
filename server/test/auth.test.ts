import 'reflect-metadata';
import request from 'supertest';
import app from '../src/app';
import { AppDataSource } from '../src/config/data-source';
import { User } from '../src/entities/User';
import { register } from '../src/services/auth.service';

// A unique email per run so re-running the suite never collides with a leftover row.
const email = `test-${Date.now()}@test.local`;
const password = 'Test1234'; // meets §5: >=8 chars, upper + lower + digit
let token = '';

beforeAll(async () => {
  await AppDataSource.initialize();
});

afterAll(async () => {
  // Remove the user this suite created, then close the DB connection.
  await AppDataSource.getRepository(User).delete({ email });
  await AppDataSource.destroy();
});

describe('Auth API', () => {
  it('register succeeds and returns { user, token }', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email, password, fullName: 'Test User' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(email);
    expect(res.body.data.user.role).toBe('MEMBER');
    expect(res.body.data.user).not.toHaveProperty('passwordHash'); // never leaked
    expect(typeof res.body.data.token).toBe('string');

    token = res.body.data.token;
  });

  it('login with the correct password returns a token', async () => {
    const res = await request(app).post('/api/auth/login').send({ email, password });

    expect(res.status).toBe(200);
    expect(typeof res.body.data.token).toBe('string');
  });

  it('/me with a valid token returns the user', async () => {
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(email);
  });

  it('/me with a missing token is rejected (401)', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('/me with a bad token is rejected (401)', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not-a-real-token');
    expect(res.status).toBe(401);
  });

  it('duplicate-email register returns 409', async () => {
    // Same email as the first test → the account already exists.
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email, password, fullName: 'Dupe' });
    expect(res.status).toBe(409);
  });

  it('maps a database unique-email race to a 409 conflict', async () => {
    const repository = AppDataSource.getRepository(User);
    const findOne = jest.spyOn(repository, 'findOne').mockResolvedValueOnce(null);
    const save = jest.spyOn(repository, 'save').mockRejectedValueOnce({
      driverError: { code: '23505' },
    } as never);

    try {
      await expect(
        register({
          email: `race-${Date.now()}@test.local`,
          password,
          fullName: 'Race Test',
        }),
      ).rejects.toMatchObject({
        statusCode: 409,
        code: 'CONFLICT',
        message: 'An account with this email already exists.',
      });
    } finally {
      findOne.mockRestore();
      save.mockRestore();
    }
  });

  it('weak-password register returns 400', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: `weak-${Date.now()}@test.local`, password: 'abc', fullName: 'Weak' });
    expect(res.status).toBe(400);
  });
});
