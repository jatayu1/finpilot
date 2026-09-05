import 'reflect-metadata';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { AppDataSource } from '../src/config/data-source';
import { User, UserRole, UserStatus } from '../src/entities/User';
import { env } from '../src/config/env';
import { authenticate } from '../src/middlewares/auth';
import { roleGuard } from '../src/middlewares/roleGuard';
import { errorHandler } from '../src/middlewares/errorHandler';
import { ok } from '../src/common/response';

// A tiny app that mounts the REAL authenticate + roleGuard on throwaway routes — so we can
// prove the RBAC rules now, without waiting for the M5/M9 feature routes that will use them.
const testApp = express();
testApp.use(express.json());
testApp.get('/admin-only', authenticate, roleGuard(UserRole.ADMIN), (_req, res) =>
  ok(res, { ok: true }),
);
testApp.get('/advisor-only', authenticate, roleGuard(UserRole.ADVISOR), (_req, res) =>
  ok(res, { ok: true }),
);
testApp.get('/member-area', authenticate, roleGuard(UserRole.MEMBER), (_req, res) =>
  ok(res, { ok: true }),
);
testApp.use(errorHandler);

const emails: string[] = [];
let memberToken = '';
let advisorToken = '';
let adminToken = '';
let memberId = '';

// Create a user with a given role directly in the DB.
async function makeUser(role: UserRole, passwordHash: string): Promise<User> {
  const repo = AppDataSource.getRepository(User);
  const email = `rg-${role.toLowerCase()}-${Date.now()}@test.local`;
  const user = repo.create({
    email,
    passwordHash,
    fullName: `RoleGuard ${role}`,
    role,
    status: UserStatus.ACTIVE,
  });
  await repo.save(user);
  emails.push(email);
  return user;
}

beforeAll(async () => {
  await AppDataSource.initialize();
  const passwordHash = await bcrypt.hash('Test1234', env.bcryptRounds);

  const member = await makeUser(UserRole.MEMBER, passwordHash);
  const advisor = await makeUser(UserRole.ADVISOR, passwordHash);
  const admin = await makeUser(UserRole.ADMIN, passwordHash);

  memberId = member.id;
  // authenticate only reads `sub` from the token, then reloads the fresh user from the DB.
  memberToken = jwt.sign({ sub: member.id }, env.jwtSecret);
  advisorToken = jwt.sign({ sub: advisor.id }, env.jwtSecret);
  adminToken = jwt.sign({ sub: admin.id }, env.jwtSecret);
});

afterAll(async () => {
  const repo = AppDataSource.getRepository(User);
  for (const email of emails) {
    await repo.delete({ email });
  }
  await AppDataSource.destroy();
});

describe('RBAC — authenticate (Layer 1) + roleGuard (Layer 2)', () => {
  it('a MEMBER hitting an ADMIN-only route → 403', async () => {
    const res = await request(testApp)
      .get('/admin-only')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(res.status).toBe(403);
  });

  it('an ADMIN hitting an ADVISOR-only route → 403 (allow-set, NOT a rank)', async () => {
    const res = await request(testApp)
      .get('/advisor-only')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(403);
  });

  it('a matching role is allowed: ADMIN → admin route → 200', async () => {
    const res = await request(testApp)
      .get('/admin-only')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
  });

  it('a matching role is allowed: ADVISOR → advisor route → 200', async () => {
    const res = await request(testApp)
      .get('/advisor-only')
      .set('Authorization', `Bearer ${advisorToken}`);
    expect(res.status).toBe(200);
  });

  it('a member-level route allows everyone: MEMBER → 200', async () => {
    const res = await request(testApp)
      .get('/member-area')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(res.status).toBe(200);
  });

  it('a member-level route allows everyone: ADMIN → 200 (admin is a member too)', async () => {
    const res = await request(testApp)
      .get('/member-area')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
  });

  it('rule #6: a suspended user is rejected on the next request (401)', async () => {
    const repo = AppDataSource.getRepository(User);
    await repo.update({ id: memberId }, { status: UserStatus.SUSPENDED });
    const res = await request(testApp)
      .get('/member-area')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(res.status).toBe(401);
    await repo.update({ id: memberId }, { status: UserStatus.ACTIVE }); // restore for a clean re-run
  });
});
