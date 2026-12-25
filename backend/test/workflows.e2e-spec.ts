import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';
import { createHmac } from 'crypto';
import { OTHER_USER_PASSWORD, OTHER_USER_PHONE } from './helpers/helpers';
import {
  ADMIN_PHONE,
  ADMIN_PASSWORD,
  USER_PHONE,
  USER_PASSWORD,
  authHeader,
  credentials,
  extractRefreshToken,
  getPrisma,
  getTestApp,
  loginAs,
  recordPayment,
  setupEnvironment,
  type TestEnvironment,
} from './helpers/helpers';

let env: TestEnvironment;
let app: INestApplication<any>;
let prisma: any;
let adminToken: string;
let userToken: string;
let userStoreId: string;
let otherStoreId: string;

const FUTURE = new Date(Date.now() + 7 * 86400000).toISOString();

async function applySuperAdmin() {
  // Kept for compatibility: the Super Admin is created explicitly in beforeEach.
  const existing = await prisma.user.findUnique({ where: { phoneNumber: ADMIN_PHONE } });
  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: {
        role: 'SUPER_ADMIN',
        isBlocked: false,
        passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 4),
      },
    });
  } else {
    await prisma.user.create({
      data: {
        phoneNumber: ADMIN_PHONE,
        fullName: 'Super Admin',
        passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 4),
        role: 'SUPER_ADMIN',
        store: { create: { name: 'Super Admin Store' } },
      },
    });
  }
  // Ensure every other user is a regular user (single Super Admin invariant).
  await prisma.user.updateMany({ where: { role: 'SUPER_ADMIN', phoneNumber: { not: ADMIN_PHONE } }, data: { role: 'USER' } });
}

async function loginAsFresh(phoneNumber: string, password: string) {
  const res = await request(app.getHttpServer()).post('/auth/login').send({ phoneNumber, password });

  if (res.status !== 200) throw new Error(`Login failed: ${res.status}`);
  return { ...res.body, refreshToken: extractRefreshToken(res) };
}

beforeAll(async () => {
  env = await setupEnvironment();
  app = env.app;
  prisma = env.prisma;
  // Disable throttling in the test application only: the production guards stay
  // unchanged. Kept here so tests are not flaky under rapid requests.

}, 120000);

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE payments, debt_items, debts, customers, products, stores, users RESTART IDENTITY CASCADE',
  );

  // Each test creates a fresh Super Admin (the app keeps exactly one) and a
  // regular tenant user with a store. Credentials come from helpers constants.
  await prisma.user.create({
    data: {
      phoneNumber: ADMIN_PHONE,
      fullName: 'Super Admin',
      passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 4),
      role: 'SUPER_ADMIN',
      store: { create: { name: 'Super Admin Store' } },
    },
  });
  await prisma.user.create({
    data: {
      phoneNumber: USER_PHONE,
      fullName: 'Test User',
      passwordHash: await bcrypt.hash(USER_PASSWORD, 4),
      store: { create: { name: 'Test Store' } },
    },
  });
  await prisma.user.create({
    data: {
      phoneNumber: OTHER_USER_PHONE,
      fullName: 'Other User',
      passwordHash: await bcrypt.hash(OTHER_USER_PASSWORD, 4),
      store: { create: { name: 'Other Store' } },
    },
  });

  adminToken = (await loginAsFresh(ADMIN_PHONE, ADMIN_PASSWORD)).token;
  userToken = (await loginAsFresh(USER_PHONE, USER_PASSWORD)).token;
  const userRecord = await prisma.user.findUniqueOrThrow({
    where: { phoneNumber: USER_PHONE },
    include: { store: true },
  });
  const otherRecord = await prisma.user.findUniqueOrThrow({
    where: { phoneNumber: OTHER_USER_PHONE },
    include: { store: true },
  });
  userStoreId = userRecord.store?.id;
  otherStoreId = otherRecord.store?.id;
  if (!userStoreId || !otherStoreId) {
    throw new Error('Test setup: test users must have a store');
  }
}, 60000);

afterAll(async () => {
  if (app) await app.close();
});

describe('Authentication: registration, login, refresh, logout', () => {
  it('registers a user with a store and sets the refresh cookie without exposing it in JSON', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ phoneNumber: '+998908888888', password: 'secret123', fullName: 'New Owner', storeName: 'Yangi Doʻkon' });

    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeUndefined();
    expect(extractRefreshToken(res)).toBeTruthy();
    expect(res.body.user.phoneNumber).toBe('+998908888888');
    expect(res.body.user.role).toBe('USER');
    expect(res.body.store.name).toBe('Yangi Doʻkon');
    expect(res.body.store.id).toBeTruthy();
  });

  it('rejects registration with a duplicate phone', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ phoneNumber: USER_PHONE, password: 'whatever1', fullName: 'Dup', storeName: 'Dup Store' });
    expect(res.status).toBe(409);
  });

  it('logs in and returns tokens for the admin and a regular user', async () => {
    for (const { phoneNumber, password } of [credentials.admin, credentials.user]) {
      const res = await request(app.getHttpServer()).post('/auth/login').send({ phoneNumber, password });
      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeTruthy();
      expect(res.body.refreshToken).toBeUndefined();
      expect(extractRefreshToken(res)).toBeTruthy();
    }
  });

  it('rejects a wrong password', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ phoneNumber: USER_PHONE, password: 'wrong-password' });
    expect(res.status).toBe(401);
  });

  it('refreshes tokens and issues a new refresh token', async () => {
    const admin = await loginAsFresh(ADMIN_PHONE, ADMIN_PASSWORD);
    const res = await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: admin.refreshToken });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.refreshToken).toBeUndefined();
    const rotated = extractRefreshToken(res);
    expect(rotated).toBeTruthy();
    expect(rotated).not.toBe(admin.refreshToken);
  });

  it('rejects an access token used as a refresh token', async () => {
    const res = await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: userToken });
    expect(res.status).toBe(401);
  });

  it('rejects an expired access token', async () => {
    const expired = jwt.sign(
      { sub: '00000000-0000-0000-0000-000000000000', storeId: 'x', role: 'USER', tokenType: 'access' },
      process.env['JWT_SECRET'] || 'qarzdor-secret-key-123',
      { expiresIn: '-1s' },
    );
    const res = await request(app.getHttpServer()).get('/customers').set(authHeader(expired));
    expect(res.status).toBe(401);
  });

  it('rejects the internal OTP marker on the public reset-password endpoint', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/reset-password')
      .send({ phoneNumber: USER_PHONE, code: '__OTP_VERIFIED__', newPassword: 'hacked123' });
    expect(res.status).toBe(409);
    // Old password still works, so the bypass did not change the account.
    expect(
      (await request(app.getHttpServer()).post('/auth/login').send({ phoneNumber: USER_PHONE, password: USER_PASSWORD })).status,
    ).toBe(200);
  });

  it('validates Telegram initData HMAC and rejects tampered or expired data', async () => {
    const previousToken = process.env.TELEGRAM_BOT_TOKEN;
    process.env.TELEGRAM_BOT_TOKEN = 'test-bot-token';
    try {
      const sign = (params: Record<string, string>) => {
        const dataCheckString = Object.keys(params)
          .sort()
          .map((key) => `${key}=${params[key]}`)
          .join('\n');
        const secret = createHmac('sha256', 'WebAppData').update('test-bot-token').digest();
        return createHmac('sha256', secret).update(dataCheckString).digest('hex');
      };
      const user = JSON.stringify({ id: 123456789, first_name: 'Telegram', last_name: 'QA' });
      const params = { auth_date: String(Math.floor(Date.now() / 1000)), user };

      const valid = new URLSearchParams({ ...params, hash: sign(params) }).toString();
      const ok = await request(app.getHttpServer()).post('/auth/telegram').send({ initData: valid });
      expect(ok.status).toBe(200);
      expect(ok.body.isNew).toBe(true);
      expect(ok.body.telegramId).toBe('123456789');

      const tampered = new URLSearchParams({ ...params, hash: '0'.repeat(64) }).toString();
      const bad = await request(app.getHttpServer()).post('/auth/telegram').send({ initData: tampered });
      expect(bad.status).toBe(401);

      const oldParams = { auth_date: String(Math.floor(Date.now() / 1000) - 90000), user };
      const expired = new URLSearchParams({ ...oldParams, hash: sign(oldParams) }).toString();
      const old = await request(app.getHttpServer()).post('/auth/telegram').send({ initData: expired });
      expect(old.status).toBe(401);
    } finally {
      if (previousToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
      else process.env.TELEGRAM_BOT_TOKEN = previousToken;
    }
  });

  it('logs out and clears cookies', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Cookie', [`accessToken=${userToken}`, 'refreshToken=abc']);
    expect(res.status).toBe(200);
    const setCookie = res.headers['set-cookie'];
    const cookies = Array.isArray(setCookie) ? setCookie.join(';') : typeof setCookie === 'string' ? setCookie : '';
    expect(cookies).toMatch(/accessToken=; *Path=\//);
  });
});

describe('Authorization: role and store isolation', () => {
  it('a regular user cannot call admin endpoints (403)', async () => {
    expect((await request(app.getHttpServer()).get('/admin/stats').set(authHeader(userToken))).status).toBe(403);
    expect((await request(app.getHttpServer()).get('/admin/stores').set(authHeader(userToken))).status).toBe(403);
    expect(
      (await request(app.getHttpServer()).post('/admin/broadcast').set(authHeader(userToken)).send({ message: 'hi' })).status,
    ).toBe(403);
  });

  it('an unauthenticated request is rejected (401)', async () => {
    expect((await request(app.getHttpServer()).get('/customers')).status).toBe(401);
    expect((await request(app.getHttpServer()).get('/stores/dashboard')).status).toBe(401);
  });

  it('a user cannot read another store’s customer (404)', async () => {
    const otherCustomer = await prisma.customer.create({
      data: { storeId: otherStoreId, fullName: 'Boshqa Doʻkon Mijozi', phoneNumber: '+998903333333', serialId: 1 },
    });

    expect((await request(app.getHttpServer()).get(`/customers/${otherCustomer.id}`).set(authHeader(userToken))).status).toBe(404);

    const list = await request(app.getHttpServer()).get('/customers').set(authHeader(userToken));
    expect(list.status).toBe(200);
    expect(list.body.some((c: any) => c.id === otherCustomer.id)).toBe(false);
  });

  it('a user cannot update or delete another store’s customer (404)', async () => {
    const otherCustomer = await prisma.customer.create({
      data: { storeId: otherStoreId, fullName: 'Boshqa Mijoz', phoneNumber: '+998904444444', serialId: 2 },
    });

    const update = await request(app.getHttpServer())
      .put(`/customers/${otherCustomer.id}`)
      .set(authHeader(userToken))
      .send({ fullName: 'Hijacked' });
    expect(update.status).toBe(404);
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: otherCustomer.id } })).fullName).toBe('Boshqa Mijoz');

    expect((await request(app.getHttpServer()).delete(`/customers/${otherCustomer.id}`).set(authHeader(userToken))).status).toBe(404);
  });

  it('a user cannot create a debt or payment for another store’s customer (404)', async () => {
    const otherCustomer = await prisma.customer.create({
      data: { storeId: otherStoreId, fullName: 'Maqbul Mijoz', phoneNumber: '+998905555555', serialId: 3 },
    });

    const debt = await request(app.getHttpServer())
      .post('/debts')
      .set(authHeader(userToken))
      .send({ customerId: otherCustomer.id, items: [{ productName: 'Suv', quantity: 2, pricePerUnit: 1000 }], dueDate: FUTURE });
    expect(debt.status).toBe(404);
    expect(await prisma.debt.count({ where: { customerId: otherCustomer.id } })).toBe(0);

    const payment = await request(app.getHttpServer())
      .post('/payments')
      .set(authHeader(userToken))
      .send({ customerId: otherCustomer.id, amount: 1000 });
    expect(payment.status).toBe(404);
    expect(await prisma.payment.count({ where: { customerId: otherCustomer.id } })).toBe(0);
  });

  it('the dashboard never leaks another store’s data', async () => {
    await prisma.customer.create({
      data: { storeId: otherStoreId, fullName: 'Boshqa Mijoz', phoneNumber: '+998903333334', serialId: 1 },
    });
    const res = await request(app.getHttpServer()).get('/stores/dashboard').set(authHeader(userToken));
    expect(res.status).toBe(200);
    expect(res.body.metrics.totalCustomers).toBe(0);
  });
});

describe('Customers', () => {
  it('creates, reads, updates and soft-deletes a customer', async () => {
    const created = await request(app.getHttpServer())
      .post('/customers')
      .set(authHeader(userToken))
      .send({ fullName: 'Karim Olimov', phoneNumber: '+998907777777' });
    expect(created.status).toBe(201);
    expect(created.body.fullName).toBe('Karim Olimov');
    expect(created.body.phoneNumber).toBe('+998907777777');

    const updated = await request(app.getHttpServer())
      .put(`/customers/${created.body.id}`)
      .set(authHeader(userToken))
      .send({ fullName: 'Karim Olimov Yangi', phoneNumber: '+998907777778' });
    expect(updated.status).toBe(200);
    expect(updated.body.fullName).toBe('Karim Olimov Yangi');

    const detail = await request(app.getHttpServer())
      .get(`/customers/${created.body.id}`)
      .set(authHeader(userToken));
    expect(detail.status).toBe(200);
    expect(detail.body.customer.fullName).toBe('Karim Olimov Yangi');
    expect(detail.body.history).toEqual([]);

    expect((await request(app.getHttpServer()).delete(`/customers/${created.body.id}`).set(authHeader(userToken))).status).toBe(200);
    expect((await request(app.getHttpServer()).get(`/customers/${created.body.id}`).set(authHeader(userToken))).status).toBe(404);

    const still = await prisma.customer.findUnique({ where: { id: created.body.id } });
    expect(still?.deletedAt).not.toBeNull();
  });

  it('rejects duplicate phone numbers within a store with 409', async () => {
    await prisma.customer.create({
      data: { storeId: userStoreId, fullName: 'Duplicate', phoneNumber: '+998902222222', serialId: 5 },
    });
    const res = await request(app.getHttpServer())
      .post('/customers')
      .set(authHeader(userToken))
      .send({ fullName: 'Duplicate Two', phoneNumber: '+998902222222' });
    expect(res.status).toBe(409);
  });

  it('rejects invalid input with 400 (validation + whitelist)', async () => {
    expect(
      (
        await request(app.getHttpServer())
          .post('/customers')
          .set(authHeader(userToken))
          .send({ fullName: 'Valid Name', phoneNumber: '998902222222' })
      ).status,
    ).toBe(400);

    expect((await request(app.getHttpServer()).post('/customers').set(authHeader(userToken)).send({ fullName: '' })).status).toBe(400);

    expect(
      (
        await request(app.getHttpServer())
          .post('/customers')
          .set(authHeader(userToken))
          .send({ fullName: 'Fine', storeId: 'someone-else' })
      ).status,
    ).toBe(400);
  });
});

describe('Debts and payments: financial correctness', () => {
  async function seedCustomerWithDebt(amount: number) {
    const customer = await prisma.customer.create({
      data: {
        storeId: userStoreId,
        fullName: 'Qarzdor Mijoz',
        phoneNumber: `+9989${String(Math.floor(Math.random() * 900000000) + 100000000)}`,
        serialId: 100,
      },
    });
    const created = await request(app.getHttpServer())
      .post('/debts')
      .set(authHeader(userToken))
      .send({
        customerId: customer.id,
        items: [{ productName: 'Davlat yoqilgʻi', quantity: 2, pricePerUnit: amount / 2 }],
        dueDate: FUTURE,
        comment: 'Test qarz',
      });
    expect(created.status).toBe(201);
    expect(Math.round(Number(created.body.total))).toBe(amount);
    return customer;
  }

  it('creates a debt and calculates the remaining balance correctly (20,000 − 5,000 = 15,000)', async () => {
    const customer = await seedCustomerWithDebt(20000);
    const payment = await recordPayment(app, userToken, customer.id, 5000);
    expect(payment.amount).toBe(5000);

    const detail = await request(app.getHttpServer()).get(`/customers/${customer.id}`).set(authHeader(userToken));
    expect(detail.status).toBe(200);
    expect(detail.body.customer.totalDebt).toBe(15000);
    expect(detail.body.history).toHaveLength(2);

    const store = await request(app.getHttpServer()).get('/stores/dashboard').set(authHeader(userToken));
    expect(store.body.metrics.totalDebtSum).toBe(15000);
  });

  it('supports partial payments and shows cumulative balances', async () => {
    const customer = await seedCustomerWithDebt(30000);
    await recordPayment(app, userToken, customer.id, 10000);
    let detail = await request(app.getHttpServer()).get(`/customers/${customer.id}`).set(authHeader(userToken));
    expect(detail.body.customer.totalDebt).toBe(20000);

    await recordPayment(app, userToken, customer.id, 20000);
    detail = await request(app.getHttpServer()).get(`/customers/${customer.id}`).set(authHeader(userToken));
    expect(detail.body.customer.totalDebt).toBe(0);
  });

  it('rejects a payment larger than the outstanding debt with 400', async () => {
    const customer = await seedCustomerWithDebt(10000);
    const res = await request(app.getHttpServer())
      .post('/payments')
      .set(authHeader(userToken))
      .send({ customerId: customer.id, amount: 10000.01 });
    expect(res.status).toBe(400);
  });

  it('marks a debt as paid once fully covered by payments', async () => {
    const customer = await seedCustomerWithDebt(12000);
    await recordPayment(app, userToken, customer.id, 12000);
    const debt = await prisma.debt.findFirst({ where: { customerId: customer.id } });
    expect(debt?.isPaid).toBe(true);
  });

  it('allocates payments FIFO across multiple debts without overpaying one', async () => {
    const customer = await prisma.customer.create({
      data: { storeId: userStoreId, fullName: 'FIFO Mijoz', phoneNumber: '+998909999999', serialId: 101 },
    });
    const first = await request(app.getHttpServer())
      .post('/debts')
      .set(authHeader(userToken))
      .send({ customerId: customer.id, items: [{ productName: 'Suyoq', quantity: 1, pricePerUnit: 5000 }], dueDate: FUTURE });
    const second = await request(app.getHttpServer())
      .post('/debts')
      .set(authHeader(userToken))
      .send({ customerId: customer.id, items: [{ productName: 'Guruch', quantity: 1, pricePerUnit: 5000 }], dueDate: FUTURE });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);

    await recordPayment(app, userToken, customer.id, 7000);

    const debts = await prisma.debt.findMany({ where: { customerId: customer.id }, orderBy: { createdAt: 'asc' } });
    expect(debts[0].isPaid).toBe(true);
    expect(debts[1].isPaid).toBe(false);

    const detail = await request(app.getHttpServer()).get(`/customers/${customer.id}`).set(authHeader(userToken));
    expect(detail.body.customer.totalDebt).toBe(3000);
  });

  it('rejects a negative or zero payment (400)', async () => {
    const customer = await seedCustomerWithDebt(1000);
    for (const amount of [0, -5]) {
      const res = await request(app.getHttpServer())
        .post('/payments')
        .set(authHeader(userToken))
        .send({ customerId: customer.id, amount });
      expect(res.status).toBe(400);
    }
  });

  it('rejects a debt with an empty item list and an invalid date (400)', async () => {
    const customer = await seedCustomerWithDebt(1000);
    expect(
      (
        await request(app.getHttpServer())
          .post('/debts')
          .set(authHeader(userToken))
          .send({ customerId: customer.id, items: [], dueDate: FUTURE })
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app.getHttpServer())
          .post('/debts')
          .set(authHeader(userToken))
          .send({ customerId: customer.id, items: [{ productName: 'X', quantity: 1, pricePerUnit: 100 }], dueDate: 'not-a-date' })
      ).status,
    ).toBe(400);
  });

  it('blocks duplicate concurrent payments that would overpay the debt', async () => {
    const customer = await seedCustomerWithDebt(10000);
    const [a, b] = await Promise.all([
      request(app.getHttpServer()).post('/payments').set(authHeader(userToken)).send({ customerId: customer.id, amount: 7000 }),
      request(app.getHttpServer()).post('/payments').set(authHeader(userToken)).send({ customerId: customer.id, amount: 7000 }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 400]);

    const detail = await request(app.getHttpServer()).get(`/customers/${customer.id}`).set(authHeader(userToken));
    expect(detail.body.customer.totalDebt).toBe(3000);
    expect(detail.body.history.filter((h: any) => h.type === 'PAYMENT')).toHaveLength(1);
  });

  it('returns a transaction history ordered newest first', async () => {
    const customer = await seedCustomerWithDebt(20000);
    await recordPayment(app, userToken, customer.id, 1000);
    const detail = await request(app.getHttpServer()).get(`/customers/${customer.id}`).set(authHeader(userToken));
    expect(detail.body.history.map((h: any) => h.type)).toEqual(['PAYMENT', 'DEBT']);
  });

  it('blocks a payment far above the debt with 400 (never allows a balance below zero)', async () => {
    const customer = await prisma.customer.create({
      data: { storeId: userStoreId, fullName: 'Limit Mijoz', phoneNumber: '+998908888881', serialId: 102 },
    });
    const product = await prisma.product.create({ data: { storeId: userStoreId, name: 'p1', price: 5 } });
    await prisma.debt.create({
      data: {
        customerId: customer.id,
        dueDate: new Date(),
        items: { create: [{ productId: product.id, quantity: 1000, pricePerUnit: 5 }] },
      },
    });

    const res = await request(app.getHttpServer())
      .post('/payments')
      .set(authHeader(userToken))
      .send({ customerId: customer.id, amount: 1000000 });
    expect(res.status).toBe(400);
  });
});

describe('Admin', () => {
  it('returns real platform statistics', async () => {
    const customer = await prisma.customer.create({
      data: { storeId: userStoreId, fullName: 'Stat Mijoz', phoneNumber: '+998907111111', serialId: 200 },
    });
    const product = await prisma.product.create({ data: { storeId: userStoreId, name: 'Stat product', price: 100 } });
    await prisma.debt.create({
      data: {
        customerId: customer.id,
        dueDate: new Date(),
        items: { create: [{ productId: product.id, quantity: 3, pricePerUnit: 100 }] },
      },
    });
    await recordPayment(app, userToken, customer.id, 100);

    const res = await request(app.getHttpServer()).get('/admin/stats').set(authHeader(adminToken));
    expect(res.status).toBe(200);
    expect(res.body.totalStores).toBeGreaterThanOrEqual(3);
    expect(res.body.totalCustomers).toBeGreaterThanOrEqual(1);
    expect(res.body.totalDebtsSum).toBeGreaterThanOrEqual(300);
    expect(res.body.totalPaymentsSum).toBeGreaterThanOrEqual(100);
    expect(res.body.recentStores.length).toBeGreaterThan(0);
  });

  it('blocks and unblocks a store owner, and resets their password', async () => {
    const target = await prisma.user.create({
      data: {
        phoneNumber: '+998906666666',
        fullName: 'Bloklanadigan',
        passwordHash: await bcrypt.hash('oldpass1', 4),
        store: { create: { name: 'Target Store' } },
      },
      include: { store: true },
    });

    const block = await request(app.getHttpServer())
      .patch(`/admin/stores/${target.store.id}/toggle-block`)
      .set(authHeader(adminToken));
    expect(block.status).toBe(200);
    expect(block.body.isBlocked).toBe(true);

    expect((await request(app.getHttpServer()).get('/customers').set(authHeader(userToken))).status).toBe(200);
    // The blocked owner cannot log in anymore.
    expect((await request(app.getHttpServer()).post('/auth/login').send({ phoneNumber: '+998906666666', password: 'oldpass1' })).status).toBe(401);

    const unblock = await request(app.getHttpServer())
      .patch(`/admin/stores/${target.store.id}/toggle-block`)
      .set(authHeader(adminToken));
    expect(unblock.body.isBlocked).toBe(false);

    const reset = await request(app.getHttpServer())
      .post(`/admin/stores/${target.store.id}/reset-password`)
      .set(authHeader(adminToken))
      .send({ newPassword: 'brandnewpass' });
    expect([200, 201]).toContain(reset.status);
    expect((await request(app.getHttpServer()).post('/auth/login').send({ phoneNumber: '+998906666666', password: 'brandnewpass' })).status).toBe(200);
  });

  it('does not let an admin reset the Super Admin password', async () => {
    const adminRecord = await prisma.user.findUniqueOrThrow({
      where: { phoneNumber: ADMIN_PHONE },
      include: { store: true },
    });
    const res = await request(app.getHttpServer())
      .post(`/admin/stores/${adminRecord.store!.id}/reset-password`)
      .set(authHeader(adminToken))
      .send({ newPassword: 'nope12345' });
    expect(res.status).toBe(400);
  });

  it('a non-admin user cannot block stores', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/admin/stores/${userStoreId}/toggle-block`)
      .set(authHeader(userToken));
    expect(res.status).toBe(403);
  });
});
