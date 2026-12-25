import request from 'supertest';
import cookieParser from 'cookie-parser';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '@prisma/client';
import { ensureTestDatabase, truncateDatabase, testDatabaseUrl } from './test-db';

// Small Prisma client bound directly to the disposable test database. The app
// under test gets its own client from PrismaService using the same DATABASE_URL.
export class TestPrisma extends PrismaClient {
  constructor() {
    super({ adapter: new PrismaPg(new Pool({ connectionString: testDatabaseUrl })) });
  }
}

export const ADMIN_PHONE = '+998900000000';
export const ADMIN_PASSWORD = 'admin123';
export const USER_PHONE = '+998901111111';
export const USER_PASSWORD = 'user12345';
export const OTHER_USER_PHONE = '+998901999999';
export const OTHER_USER_PASSWORD = 'other12345';

// Base64 (UTF-8) secret for the "test" environment.
const TEST_JWT_SECRET = Buffer.from('temirdaftar-test-secret').toString('base64');

export interface AuthSession {
  token: string;
  refreshToken: string;
  user: any;
  store: any;
}

export interface FixtureResult {
  admin: AuthSession;
  user: AuthSession;
  storeId: string;
  customerId: string;
}

export const credentials = {
  admin: { phoneNumber: ADMIN_PHONE, password: ADMIN_PASSWORD },
  user: { phoneNumber: USER_PHONE, password: USER_PASSWORD },
};

let app: INestApplication<any> | null = null;
const testPrisma = new TestPrisma();

// Boots the real Nest application against the disposable test database.
// Tests set NODE_ENV=test so the global throttler uses a generous limit; the
// production guards stay untouched and are not disabled in any other environment.
export async function getTestApp() {
  if (!app) {
    // Tests must never touch production: the app, its Prisma client and the
    // global limiter are all pointed at the disposable test database and disabled.
    process.env.NODE_ENV = 'test';
    process.env.DISABLE_RATE_LIMIT = 'true';
    ensureTestDatabase();
    process.env.DATABASE_URL = testDatabaseUrl;
    process.env.JWT_SECRET = process.env.JWT_SECRET || TEST_JWT_SECRET;
    process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || TEST_JWT_SECRET;
    process.env.SUPER_ADMIN_PHONE = process.env.SUPER_ADMIN_PHONE || ADMIN_PHONE;
    process.env.SUPER_ADMIN_PASSWORD = process.env.SUPER_ADMIN_PASSWORD || ADMIN_PASSWORD;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new (require('@nestjs/common').ValidationPipe)({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  }
  return app;
}

export async function getPrisma(app?: INestApplication): Promise<any> {
  const resolved = app || ((await getTestApp()) as any);
  return resolved.get('PrismaService');
}

export async function resetDatabase(prisma: any) {
  await truncateDatabase(prisma);
}

export function extractRefreshToken(res: request.Response): string | null {
  const setCookie = res.headers['set-cookie'];
  const cookies = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  for (const cookie of cookies) {
    if (cookie.startsWith('refreshToken=')) {
      return decodeURIComponent(cookie.slice('refreshToken='.length).split(';')[0]);
    }
  }
  return null;
}

export async function loginAs(phoneNumber: string, password: string): Promise<AuthSession> {
  const app = await getTestApp();
  const res = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ phoneNumber, password });
  if (res.status !== 200) {
    throw new Error(`Login failed for ${phoneNumber}: ${res.status} ${JSON.stringify(res.body)}`);
  }
  const refreshToken = extractRefreshToken(res);
  if (!refreshToken) {
    throw new Error(`Login did not set the refresh cookie for ${phoneNumber}`);
  }
  return { ...res.body, refreshToken };
}

// Creates a store owner with a store through the real register endpoint.
export async function registerUser(
  phoneNumber: string,
  password: string,
  fullName: string,
  storeName: string,
): Promise<AuthSession> {
  const app = await getTestApp();
  const res = await request(app.getHttpServer())
    .post('/auth/register')
    .send({ phoneNumber, password, fullName, storeName });
  if (res.status !== 201) {
    throw new Error(`Register failed for ${phoneNumber}: ${res.status} ${JSON.stringify(res.body)}`);
  }
  const refreshToken = extractRefreshToken(res);
  if (!refreshToken) {
    throw new Error(`Register did not set the refresh cookie for ${phoneNumber}`);
  }
  return { ...res.body, refreshToken };
}

export function authHeader(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// Creates a customer owned by the given user's store.
export async function createCustomer(app: INestApplication, token: string, fullName: string, phoneNumber: string) {
  const res = await request(app.getHttpServer())
    .post('/customers')
    .set(authHeader(token))
    .send({ fullName, phoneNumber });
  if (res.status !== 201) {
    throw new Error(`Create customer failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

// Creates a debt with one line item.
export async function createDebt(
  app: INestApplication,
  token: string,
  customerId: string,
  quantity: number,
  pricePerUnit: number,
  comment?: string,
) {
  const res = await request(app.getHttpServer())
    .post('/debts')
    .set(authHeader(token))
    .send({
      customerId,
      items: [{ productName: 'Davlat yoqilgʻi', quantity, pricePerUnit }],
      dueDate: new Date(Date.now() + 7 * 86400000).toISOString(),
      comment,
    });
  if (res.status !== 201) {
    throw new Error(`Create debt failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

export async function recordPayment(app: INestApplication, token: string, customerId: string, amount: number) {
  const res = await request(app.getHttpServer())
    .post('/payments')
    .set(authHeader(token))
    .send({ customerId, amount });
  if (res.status !== 201) {
    throw new Error(`Record payment failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

export function numeric(dto: { quantity: number; pricePerUnit: number }) {
  return Number(dto.quantity) * Number(dto.pricePerUnit);
}

export interface TestEnvironment {
  app: INestApplication<any>;
  prisma: TestPrisma;
}

export async function setupEnvironment(): Promise<TestEnvironment> {
  const app = await getTestApp();
  const prisma = testPrisma;
  await prisma.$connect();
  await resetDatabase(prisma);
  return { app, prisma };
}
