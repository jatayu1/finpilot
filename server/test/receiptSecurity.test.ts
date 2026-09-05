import 'reflect-metadata';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import sharp from 'sharp';
import app from '../src/app';
import { AppDataSource } from '../src/config/data-source';
import { env } from '../src/config/env';
import { Transaction, TransactionType } from '../src/entities/Transaction';
import { User, UserRole, UserStatus } from '../src/entities/User';
import { Wallet, WalletType } from '../src/entities/Wallet';
import { localStorageService } from '../src/services/localStorage.service';
import * as transactionService from '../src/services/transaction.service';
import * as walletService from '../src/services/wallet.service';

const createdUserIds: string[] = [];
let owner!: User;
let outsider!: User;
let walletId = '';
let transactionId = '';

function tokenFor(user: User): string {
  return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: '1h' });
}

async function createUser(label: string): Promise<User> {
  const repository = AppDataSource.getRepository(User);
  const user = repository.create({
    email: `receipt-${label}-${Date.now()}-${Math.random()}@test.local`,
    passwordHash: 'not-used-by-receipt-test',
    fullName: `Receipt ${label}`,
    role: UserRole.MEMBER,
    status: UserStatus.ACTIVE,
  });
  await repository.save(user);
  createdUserIds.push(user.id);
  return user;
}

beforeAll(async () => {
  await AppDataSource.initialize();
  owner = await createUser('owner');
  outsider = await createUser('outsider');
  const wallet = await walletService.create(owner.id, {
    name: 'Receipt wallet',
    type: WalletType.BANK,
    currency: 'INR',
  });
  walletId = wallet.id;
  const transaction = await transactionService.create(owner.id, {
    type: TransactionType.EXPENSE,
    amount: '10.00',
    title: 'Private receipt',
    walletId,
    occurredAt: new Date().toISOString().slice(0, 10),
  });
  transactionId = transaction.id;
});

afterAll(async () => {
  const transaction = await AppDataSource.getRepository(Transaction).findOneBy({
    id: transactionId,
  });
  if (transaction) await transactionService.remove(owner.id, transactionId);
  await AppDataSource.getRepository(Wallet).delete({ id: walletId });
  for (const id of createdUserIds) await AppDataSource.getRepository(User).delete({ id });
  await AppDataSource.destroy();
});

describe('private receipt delivery and lifecycle', () => {
  it('rejects non-image and oversized uploads without changing the transaction', async () => {
    const ownerToken = tokenFor(owner);

    const nonImage = await request(app)
      .post(`/api/transactions/${transactionId}/receipt`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .attach('receipt', Buffer.from('not an image'), {
        filename: 'receipt.txt',
        contentType: 'text/plain',
      });
    expect(nonImage.status).toBe(400);
    expect(nonImage.body.error.code).toBe('VALIDATION_ERROR');

    const oversized = await request(app)
      .post(`/api/transactions/${transactionId}/receipt`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .attach('receipt', Buffer.alloc(env.receiptMaxBytes + 1, 0), {
        filename: 'oversized.png',
        contentType: 'image/png',
      });
    expect(oversized.status).toBe(400);
    expect(oversized.body.error.code).toBe('VALIDATION_ERROR');

    const transaction = await AppDataSource.getRepository(Transaction).findOneByOrFail({
      id: transactionId,
    });
    expect(transaction.receiptUrl).toBeNull();
  });

  it('requires ownership and removes replaced/deleted files', async () => {
    const ownerToken = tokenFor(owner);
    const outsiderToken = tokenFor(outsider);
    const firstBytes = await sharp({
      create: { width: 4, height: 3, channels: 3, background: { r: 180, g: 220, b: 200 } },
    })
      .png()
      .toBuffer();

    const firstUpload = await request(app)
      .post(`/api/transactions/${transactionId}/receipt`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .attach('receipt', firstBytes, { filename: 'first.png', contentType: 'image/png' });
    expect(firstUpload.status).toBe(200);
    expect(firstUpload.body.data.receiptUrl).toBe(`/api/transactions/${transactionId}/receipt`);

    const firstRow = await AppDataSource.getRepository(Transaction).findOneByOrFail({
      id: transactionId,
    });
    const firstStorageUrl = firstRow.receiptUrl!;
    expect(await localStorageService.existingFilePath(firstStorageUrl)).not.toBeNull();

    // The storage URL itself is no longer mounted by Express.
    expect((await request(app).get(firstStorageUrl)).status).toBe(404);
    expect((await request(app).get(firstUpload.body.data.receiptUrl)).status).toBe(401);
    expect(
      (
        await request(app)
          .get(firstUpload.body.data.receiptUrl)
          .set('Authorization', `Bearer ${outsiderToken}`)
      ).status,
    ).toBe(404);

    const ownerRead = await request(app)
      .get(firstUpload.body.data.receiptUrl)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerRead.status).toBe(200);
    expect(ownerRead.headers['content-type']).toMatch(/^image\/png/);
    expect(ownerRead.headers['cache-control']).toBe('private, no-store');

    const secondUpload = await request(app)
      .post(`/api/transactions/${transactionId}/receipt`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .attach('receipt', Buffer.concat([firstBytes, Buffer.from([0x02])]), {
        filename: 'second.png',
        contentType: 'image/png',
      });
    expect(secondUpload.status).toBe(200);

    const secondRow = await AppDataSource.getRepository(Transaction).findOneByOrFail({
      id: transactionId,
    });
    expect(secondRow.receiptUrl).not.toBe(firstStorageUrl);
    expect(await localStorageService.existingFilePath(firstStorageUrl)).toBeNull();
    expect(await localStorageService.existingFilePath(secondRow.receiptUrl!)).not.toBeNull();

    const deleted = await request(app)
      .delete(`/api/transactions/${transactionId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(deleted.status).toBe(200);
    expect(await localStorageService.existingFilePath(secondRow.receiptUrl!)).toBeNull();
    expect(
      (
        await request(app)
          .get(`/api/transactions/${transactionId}/receipt`)
          .set('Authorization', `Bearer ${ownerToken}`)
      ).status,
    ).toBe(404);
  });
});
