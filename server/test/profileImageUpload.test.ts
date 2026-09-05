import 'reflect-metadata';
import { readdir, writeFile } from 'fs/promises';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import sharp from 'sharp';
import app from '../src/app';
import { AppDataSource } from '../src/config/data-source';
import { env } from '../src/config/env';
import { AdvisorProfile } from '../src/entities/AdvisorProfile';
import { User, UserRole, UserStatus } from '../src/entities/User';
import { localStorageService } from '../src/services/localStorage.service';

const createdUserIds: string[] = [];
let member!: User;
let advisor!: User;
let advisorWithoutProfile!: User;

let pngBytes!: Buffer;
let jpegBytes!: Buffer;
let webpBytes!: Buffer;

function tokenFor(user: User): string {
  return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: '1h' });
}

async function createUser(label: string, role: UserRole): Promise<User> {
  const repository = AppDataSource.getRepository(User);
  const user = repository.create({
    email: `profile-image-${label}-${Date.now()}-${Math.random()}@test.local`,
    passwordHash: 'not-used-by-profile-image-test',
    fullName: `Profile image ${label}`,
    role,
    status: UserStatus.ACTIVE,
    avatarUrl: null,
  });
  await repository.save(user);
  createdUserIds.push(user.id);
  return user;
}

async function namespaceFiles(namespace: string): Promise<string[]> {
  return (await readdir(localStorageService.ensureNamespace(namespace))).sort();
}

beforeAll(async () => {
  pngBytes = await sharp({
    create: { width: 3, height: 2, channels: 4, background: { r: 40, g: 160, b: 120, alpha: 1 } },
  })
    .withMetadata({ orientation: 6 })
    .png()
    .toBuffer();
  jpegBytes = await sharp({
    create: { width: 4, height: 3, channels: 3, background: { r: 40, g: 160, b: 120 } },
  })
    .jpeg()
    .toBuffer();
  webpBytes = await sharp({
    create: { width: 4, height: 3, channels: 3, background: { r: 40, g: 160, b: 120 } },
  })
    .webp()
    .toBuffer();
  await AppDataSource.initialize();
  member = await createUser('member', UserRole.MEMBER);
  advisor = await createUser('advisor', UserRole.ADVISOR);
  advisorWithoutProfile = await createUser('orphan-advisor', UserRole.ADVISOR);
  await AppDataSource.getRepository(AdvisorProfile).save(
    AppDataSource.getRepository(AdvisorProfile).create({
      userId: advisor.id,
      headline: 'Test advisor',
      bio: '',
      coverImageUrl: null,
      expertiseTags: [],
      isOpenForWork: true,
      ratingAvg: '0.00',
      ratingCount: 0,
    }),
  );
});

afterAll(async () => {
  for (const id of createdUserIds) {
    const user = await AppDataSource.getRepository(User).findOneBy({ id });
    if (!user) continue;
    if (user.avatarUrl && localStorageService.isPublicUrlInNamespace(user.avatarUrl, 'avatars')) {
      await localStorageService.removePublicUrl(user.avatarUrl);
    }
  }
  const profile = await AppDataSource.getRepository(AdvisorProfile).findOneBy({
    userId: advisor.id,
  });
  if (
    profile?.coverImageUrl &&
    localStorageService.isPublicUrlInNamespace(profile.coverImageUrl, 'advisor-covers')
  ) {
    await localStorageService.removePublicUrl(profile.coverImageUrl);
  }
  await AppDataSource.getRepository(AdvisorProfile).delete({ userId: advisor.id });
  for (const id of createdUserIds) await AppDataSource.getRepository(User).delete({ id });
  await AppDataSource.destroy();
});

describe('profile image upload security and lifecycle', () => {
  it('requires authentication and rejects forged image contents without leaving a file', async () => {
    const unauthenticated = await request(app)
      .post('/api/users/me/avatar')
      .attach('avatar', pngBytes, { filename: 'avatar.png', contentType: 'image/png' });
    expect(unauthenticated.status).toBe(401);

    const before = await namespaceFiles('avatars');
    const forged = await request(app)
      .post('/api/users/me/avatar')
      .set('Authorization', `Bearer ${tokenFor(member)}`)
      .attach('avatar', Buffer.from('not really a png'), {
        filename: 'forged.png',
        contentType: 'image/png',
      });
    expect(forged.status).toBe(400);
    expect(forged.body.error.code).toBe('VALIDATION_ERROR');

    // It has a correct PNG header but not a complete PNG. Header-only validation would accept it.
    const truncated = await request(app)
      .post('/api/users/me/avatar')
      .set('Authorization', `Bearer ${tokenFor(member)}`)
      .attach('avatar', pngBytes.subarray(0, 32), {
        filename: 'truncated.png',
        contentType: 'image/png',
      });
    expect(truncated.status).toBe(400);
    expect(truncated.body.error.code).toBe('VALIDATION_ERROR');

    const oversized = await request(app)
      .post('/api/users/me/avatar')
      .set('Authorization', `Bearer ${tokenFor(member)}`)
      .attach('avatar', Buffer.alloc(env.avatarMaxBytes + 1, 0), {
        filename: 'oversized.png',
        contentType: 'image/png',
      });
    expect(oversized.status).toBe(400);
    expect(oversized.body.error.code).toBe('VALIDATION_ERROR');

    const extraField = await request(app)
      .post('/api/users/me/avatar')
      .set('Authorization', `Bearer ${tokenFor(member)}`)
      .field('caption', 'unused text is not accepted')
      .attach('avatar', pngBytes, { filename: 'avatar.png', contentType: 'image/png' });
    expect(extraField.status).toBe(400);
    expect(await namespaceFiles('avatars')).toEqual(before);

    const refreshed = await AppDataSource.getRepository(User).findOneByOrFail({ id: member.id });
    expect(refreshed.avatarUrl).toBeNull();
  });

  it('uploads, publicly serves, replaces, and removes an owner avatar', async () => {
    const token = tokenFor(member);
    const firstUpload = await request(app)
      .post('/api/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('avatar', pngBytes, { filename: '../../unsafe name.png', contentType: 'image/png' });
    expect(firstUpload.status).toBe(200);
    const firstUrl = firstUpload.body.data.avatarUrl as string;
    expect(firstUrl).toMatch(
      /^\/uploads\/avatars\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.png$/,
    );
    const firstPath = await localStorageService.existingFilePath(firstUrl);
    expect(firstPath).not.toBeNull();

    // EXIF orientation was applied (3x2 becomes 2x3), then all source metadata was stripped.
    const normalizedMetadata = await sharp(firstPath!).metadata();
    expect(normalizedMetadata.width).toBe(2);
    expect(normalizedMetadata.height).toBe(3);
    expect(normalizedMetadata.orientation).toBeUndefined();
    expect(normalizedMetadata.exif).toBeUndefined();

    const publicRead = await request(app).get(firstUrl);
    expect(publicRead.status).toBe(200);
    expect(publicRead.headers['content-type']).toMatch(/^image\/png/);
    expect(publicRead.headers['cache-control']).toMatch(/immutable/);
    expect(publicRead.headers['x-content-type-options']).toBe('nosniff');

    const secondUpload = await request(app)
      .post('/api/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('avatar', jpegBytes, { filename: 'second.jpg', contentType: 'image/jpeg' });
    expect(secondUpload.status).toBe(200);
    const secondUrl = secondUpload.body.data.avatarUrl as string;
    expect(secondUrl).toMatch(/^\/uploads\/avatars\/.+\.jpg$/);
    expect(await localStorageService.existingFilePath(firstUrl)).toBeNull();
    expect(await localStorageService.existingFilePath(secondUrl)).not.toBeNull();

    const removed = await request(app)
      .delete('/api/users/me/avatar')
      .set('Authorization', `Bearer ${token}`);
    expect(removed.status).toBe(200);
    expect(removed.body.data.avatarUrl).toBeNull();
    expect(await localStorageService.existingFilePath(secondUrl)).toBeNull();
    expect((await request(app).get(secondUrl)).status).toBe(404);
  });

  it('shrinks a safe large avatar to its output bounds', async () => {
    const largePhoto = await sharp({
      create: {
        width: 4000,
        height: 3000,
        channels: 3,
        background: { r: 20, g: 80, b: 60 },
      },
    })
      .png()
      .toBuffer();
    const response = await request(app)
      .post('/api/users/me/avatar')
      .set('Authorization', `Bearer ${tokenFor(member)}`)
      .attach('avatar', largePhoto, { filename: 'large.png', contentType: 'image/png' });
    expect(response.status).toBe(200);
    const avatarUrl = response.body.data.avatarUrl as string;
    const avatarPath = await localStorageService.existingFilePath(avatarUrl);
    const metadata = await sharp(avatarPath!).metadata();
    expect(metadata.width).toBe(2048);
    expect(metadata.height).toBe(1536);

    await request(app)
      .delete('/api/users/me/avatar')
      .set('Authorization', `Bearer ${tokenFor(member)}`)
      .expect(200);
  });

  it('rejects an image above the safe decoded-pixel limit', async () => {
    const tooManyPixels = await sharp({
      create: {
        width: 5000,
        height: 5000,
        channels: 3,
        background: { r: 20, g: 80, b: 60 },
      },
    })
      .png()
      .toBuffer();
    const before = await namespaceFiles('avatars');

    const response = await request(app)
      .post('/api/users/me/avatar')
      .set('Authorization', `Bearer ${tokenFor(member)}`)
      .attach('avatar', tooManyPixels, {
        filename: 'too-many-pixels.png',
        contentType: 'image/png',
      });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(await namespaceFiles('avatars')).toEqual(before);
  });

  it('makes PATCH profile avatar changes fail explicitly while preserving other profile edits', async () => {
    const token = tokenFor(member);
    const uploaded = await request(app)
      .post('/api/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('avatar', pngBytes, { filename: 'owned.png', contentType: 'image/png' });
    expect(uploaded.status).toBe(200);
    const ownedAvatarUrl = uploaded.body.data.avatarUrl as string;

    const external = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ avatarUrl: 'https://images.example.test/avatar.webp' });
    expect(external.status).toBe(400);
    expect(external.body.error.message).toContain('POST /api/users/me/avatar');

    const localClaim = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ avatarUrl: '/uploads/avatars/not-owned.png' });
    expect(localClaim.status).toBe(400);

    const nullClaim = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ avatarUrl: null });
    expect(nullClaim.status).toBe(400);
    expect(nullClaim.body.error.message).toContain('DELETE /api/users/me/avatar');

    const ordinaryEdit = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ fullName: 'Updated member name', baseCurrency: 'usd' });
    expect(ordinaryEdit.status).toBe(200);
    expect(ordinaryEdit.body.data.fullName).toBe('Updated member name');
    expect(ordinaryEdit.body.data.baseCurrency).toBe('USD');
    expect(ordinaryEdit.body.data.avatarUrl).toBe(ownedAvatarUrl);

    await request(app)
      .delete('/api/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });

  it('never deletes a private receipt referenced by a legacy avatar value', async () => {
    const filename = localStorageService.createFilename('image/png');
    const filePath = `${localStorageService.ensureNamespace('receipts')}/${filename}`;
    const receiptUrl = localStorageService.publicUrl('receipts', filename);
    await writeFile(filePath, pngBytes);
    await AppDataSource.getRepository(User).update({ id: member.id }, { avatarUrl: receiptUrl });

    const removed = await request(app)
      .delete('/api/users/me/avatar')
      .set('Authorization', `Bearer ${tokenFor(member)}`);
    expect(removed.status).toBe(200);
    expect(await localStorageService.existingFilePath(receiptUrl)).not.toBeNull();
    expect((await request(app).get(receiptUrl)).status).toBe(404);

    await localStorageService.removePublicUrl(receiptUrl);
  });

  it('lets only an advisor with a profile upload, replace, and remove their cover', async () => {
    const memberDenied = await request(app)
      .post('/api/advisor/profile/cover')
      .set('Authorization', `Bearer ${tokenFor(member)}`)
      .attach('cover', pngBytes, { filename: 'cover.png', contentType: 'image/png' });
    expect(memberDenied.status).toBe(403);

    const beforeRejected = await namespaceFiles('advisor-covers');
    const missingProfile = await request(app)
      .post('/api/advisor/profile/cover')
      .set('Authorization', `Bearer ${tokenFor(advisorWithoutProfile)}`)
      .attach('cover', pngBytes, { filename: 'cover.png', contentType: 'image/png' });
    expect(missingProfile.status).toBe(404);
    expect(await namespaceFiles('advisor-covers')).toEqual(beforeRejected);

    const token = tokenFor(advisor);
    const firstUpload = await request(app)
      .post('/api/advisor/profile/cover')
      .set('Authorization', `Bearer ${token}`)
      .attach('cover', webpBytes, { filename: 'cover.webp', contentType: 'image/webp' });
    expect(firstUpload.status).toBe(200);
    const firstUrl = firstUpload.body.data.coverImageUrl as string;
    expect(firstUrl).toMatch(/^\/uploads\/advisor-covers\/.+\.webp$/);
    expect((await request(app).get(firstUrl)).status).toBe(200);

    const publicProfile = await request(app)
      .get(`/api/advisors/${advisor.id}`)
      .set('Authorization', `Bearer ${tokenFor(member)}`);
    expect(publicProfile.status).toBe(200);
    expect(publicProfile.body.data.coverImageUrl).toBe(firstUrl);

    const secondUpload = await request(app)
      .post('/api/advisor/profile/cover')
      .set('Authorization', `Bearer ${token}`)
      .attach('cover', pngBytes, { filename: 'next.png', contentType: 'image/png' });
    expect(secondUpload.status).toBe(200);
    const secondUrl = secondUpload.body.data.coverImageUrl as string;
    expect(await localStorageService.existingFilePath(firstUrl)).toBeNull();
    expect(await localStorageService.existingFilePath(secondUrl)).not.toBeNull();

    const removed = await request(app)
      .delete('/api/advisor/profile/cover')
      .set('Authorization', `Bearer ${token}`);
    expect(removed.status).toBe(200);
    expect(removed.body.data.coverImageUrl).toBeNull();
    expect(await localStorageService.existingFilePath(secondUrl)).toBeNull();
  });

  it('allows an advisor to upload their user avatar too', async () => {
    const token = tokenFor(advisor);
    const uploaded = await request(app)
      .post('/api/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('avatar', pngBytes, { filename: 'advisor.png', contentType: 'image/png' });
    expect(uploaded.status).toBe(200);
    const avatarUrl = uploaded.body.data.avatarUrl as string;
    expect(avatarUrl).toMatch(/^\/uploads\/avatars\/.+\.png$/);

    await request(app)
      .delete('/api/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(await localStorageService.existingFilePath(avatarUrl)).toBeNull();
  });
});
