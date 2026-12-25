import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';
import { AuthService } from '../src/auth/auth.service';
import {
  ADMIN_PASSWORD,
  ADMIN_PHONE,
  authHeader,
  extractRefreshToken,
  resetDatabase,
  setupEnvironment,
  type TestEnvironment,
} from './helpers/helpers';

const OWNER_PHONE = '+998907777777';
const OWNER_PASSWORD = 'secret123';
const REGISTER_BODY = {
  phoneNumber: OWNER_PHONE,
  password: OWNER_PASSWORD,
  fullName: 'Refresh Owner',
  storeName: 'Refresh Store',
};

let env: TestEnvironment;
let app: INestApplication<any>;
let prisma: any;

function getSetCookieHeader(res: request.Response): string {
  const setCookie = res.headers['set-cookie'];
  return Array.isArray(setCookie) ? setCookie.join(';') : typeof setCookie === 'string' ? setCookie : '';
}

async function registerOwner(extraHeaders: Record<string, string> = {}) {
  const req = request(app.getHttpServer()).post('/auth/register').send(REGISTER_BODY);
  for (const [key, value] of Object.entries(extraHeaders)) req.set(key, value);
  const res = await req.expect(201);
  return res;
}

async function loginOwner(extraHeaders: Record<string, string> = {}) {
  const req = request(app.getHttpServer())
    .post('/auth/login')
    .send({ phoneNumber: OWNER_PHONE, password: OWNER_PASSWORD });
  for (const [key, value] of Object.entries(extraHeaders)) req.set(key, value);
  const res = await req.expect(200);
  return res;
}

beforeAll(async () => {
  env = await setupEnvironment();
  app = env.app;
  prisma = env.prisma;
}, 120000);

beforeEach(async () => {
  await resetDatabase(prisma);
});

afterAll(async () => {
  if (app) await app.close();
});

describe('Refresh token sessions (e2e)', () => {
  it('registers/logs in with a hashed DB session and no refresh token in the JSON body', async () => {
    const register = await registerOwner();
    expect(register.body.accessToken).toBeTruthy();
    expect(register.body.refreshToken).toBeUndefined();
    const registerCookie = extractRefreshToken(register);
    expect(registerCookie).toBeTruthy();
    expect(getSetCookieHeader(register)).toMatch(/refreshToken=.*HttpOnly/i);

    const login = await loginOwner();
    expect(login.body.accessToken).toBeTruthy();
    expect(login.body.refreshToken).toBeUndefined();
    expect(login.headers['x-refresh-token']).toBeUndefined();

    const refreshToken = extractRefreshToken(login);
    expect(refreshToken).toBeTruthy();
    expect(getSetCookieHeader(login)).toMatch(/refreshToken=.*HttpOnly/i);

    const user = await prisma.user.findUniqueOrThrow({ where: { phoneNumber: OWNER_PHONE } });
    const sessions = await prisma.refreshToken.findMany({ where: { userId: user.id } });
    expect(sessions).toHaveLength(2);
    for (const session of sessions) {
      expect(session.tokenHash).toMatch(/^[a-f0-9]{64}$/);
      expect(session.revokedAt).toBeNull();
      expect(session.expiresAt.getTime()).toBeGreaterThan(Date.now());
    }
    // The raw token must never be stored in the database.
    expect(sessions.map((s: any) => s.tokenHash)).not.toContain(refreshToken);
    expect(sessions.map((s: any) => s.tokenHash)).not.toContain(registerCookie);
  });

  it('rotates the refresh token on every refresh and rejects the old token', async () => {
    await registerOwner();
    const login = await loginOwner();
    const original = extractRefreshToken(login)!;

    const refreshed = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: original })
      .expect(200);
    expect(refreshed.body.token).toBeTruthy();
    expect(refreshed.body.refreshToken).toBeUndefined();
    const rotated = extractRefreshToken(refreshed);
    expect(rotated).toBeTruthy();
    expect(rotated).not.toBe(original);

    // Reuse of the rotated (old) token is rejected.
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: original })
      .expect(401);

    // The replacement token still works.
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: rotated })
      .expect(200);
  });

  it('supports the Expo mobile flow via the X-Refresh-Token header and body token', async () => {
    const register = await request(app.getHttpServer())
      .post('/auth/register')
      .set('X-Client-Platform', 'mobile')
      .send(REGISTER_BODY)
      .expect(201);
    expect(register.body.refreshToken).toBeUndefined();
    const mobileRefresh = register.headers['x-refresh-token'];
    expect(typeof mobileRefresh).toBe('string');
    expect(mobileRefresh).toBeTruthy();

    const refreshed = await request(app.getHttpServer())
      .post('/auth/refresh')
      .set('X-Client-Platform', 'mobile')
      .send({ refreshToken: mobileRefresh })
      .expect(200);
    expect(refreshed.body.refreshToken).toBeUndefined();
    expect(refreshed.body.accessToken || refreshed.body.token).toBeTruthy();
    const rotatedHeader = refreshed.headers['x-refresh-token'];
    expect(rotatedHeader).toBeTruthy();
    expect(rotatedHeader).not.toBe(mobileRefresh);

    await request(app.getHttpServer())
      .post('/auth/refresh')
      .set('X-Client-Platform', 'mobile')
      .send({ refreshToken: mobileRefresh })
      .expect(401);
  });

  it('revokes the current refresh session on logout (cookie and mobile body)', async () => {
    await registerOwner();
    const webLogin = await loginOwner();
    const webRefresh = extractRefreshToken(webLogin)!;
    const logout = await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Cookie', [`refreshToken=${webRefresh}`])
      .expect(200);
    expect(getSetCookieHeader(logout)).toMatch(/refreshToken=; *Path=\//);
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: webRefresh })
      .expect(401);

    // Mobile has no cookie jar: it sends the refresh token in the body.
    const mobileLogin = await loginOwner({ 'X-Client-Platform': 'mobile' });
    const mobileRefresh = mobileLogin.headers['x-refresh-token'];
    expect(mobileRefresh).toBeTruthy();
    await request(app.getHttpServer())
      .post('/auth/logout')
      .set('X-Client-Platform', 'mobile')
      .send({ refreshToken: mobileRefresh })
      .expect(200);
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .set('X-Client-Platform', 'mobile')
      .send({ refreshToken: mobileRefresh })
      .expect(401);
  });

  it('revokes all refresh sessions when the user changes the password', async () => {
    await registerOwner();
    const sessionA = await loginOwner();
    const sessionB = await loginOwner();
    const refreshA = extractRefreshToken(sessionA)!;
    const refreshB = extractRefreshToken(sessionB)!;

    await request(app.getHttpServer())
      .patch('/auth/profile')
      .set(authHeader(sessionA.body.token))
      .send({ password: 'newsecret123' })
      .expect(200);

    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: refreshA }).expect(401);
    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: refreshB }).expect(401);

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ phoneNumber: OWNER_PHONE, password: OWNER_PASSWORD })
      .expect(401);
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ phoneNumber: OWNER_PHONE, password: 'newsecret123' })
      .expect(200);
  });

  it('revokes all refresh sessions when an admin resets a store password', async () => {
    const register = await registerOwner();
    const userRecord = await prisma.user.findUniqueOrThrow({
      where: { phoneNumber: OWNER_PHONE },
      include: { store: true },
    });
    const ownerSession = await loginOwner();
    const ownerRefresh = extractRefreshToken(ownerSession)!;

    await prisma.user.create({
      data: {
        phoneNumber: ADMIN_PHONE,
        fullName: 'Super Admin',
        passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 4),
        role: 'SUPER_ADMIN',
        store: { create: { name: 'Admin Store' } },
      },
    });
    const adminLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ phoneNumber: ADMIN_PHONE, password: ADMIN_PASSWORD })
      .expect(200);

    expect(register.status).toBe(201);
    await request(app.getHttpServer())
      .post(`/admin/stores/${userRecord.store.id}/reset-password`)
      .set(authHeader(adminLogin.body.token))
      .send({ newPassword: 'adminreset123' })
      .expect((res) => expect([200, 201]).toContain(res.status));

    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: ownerRefresh }).expect(401);
  });

  it('rejects an expired refresh token (DB expiry and JWT expiry)', async () => {
    await registerOwner();
    const login = await loginOwner();
    const refreshToken = extractRefreshToken(login)!;

    const user = await prisma.user.findUniqueOrThrow({ where: { phoneNumber: OWNER_PHONE } });
    await prisma.refreshToken.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken }).expect(401);

    const expiredJwt = jwt.sign(
      { sub: user.id, tokenType: 'refresh', jti: 'expired' },
      process.env['JWT_REFRESH_SECRET']!,
      { expiresIn: '-1s' },
    );
    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: expiredJwt }).expect(401);
  });

  it('allows only one of two parallel refresh requests to rotate the same token', async () => {
    await registerOwner();
    const login = await loginOwner();
    const refreshToken = extractRefreshToken(login)!;

    const responses = await Promise.all([
      request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken }),
      request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken }),
    ]);
    const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
    expect(statuses).toEqual([200, 401]);

    const winner = responses.find((r) => r.status === 200)!;
    const rotated = extractRefreshToken(winner);
    expect(rotated).toBeTruthy();

    // The successful request issued a usable replacement session.
    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: rotated }).expect(200);

    const user = await prisma.user.findUniqueOrThrow({ where: { phoneNumber: OWNER_PHONE } });
    const oldRow = await prisma.refreshToken.findFirst({
      where: { userId: user.id, revokedAt: { not: null } },
    });
    expect(oldRow).toBeTruthy();
  });

  it('accepts a legacy stateless refresh token once and rotates it into a DB session', async () => {
    await registerOwner();
    const user = await prisma.user.findUniqueOrThrow({ where: { phoneNumber: OWNER_PHONE } });

    const nowSeconds = Math.floor(Date.now() / 1000);
    // Old token format: no `sid` claim and no DB row.
    const legacyToken = jwt.sign(
      {
        sub: user.id,
        tokenType: 'refresh',
        jti: 'legacy-session-jti',
        iat: nowSeconds - 60,
        exp: nowSeconds + 60 * 60,
      },
      process.env['JWT_REFRESH_SECRET']!,
    );

    const refreshed = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: legacyToken })
      .expect(200);
    expect(extractRefreshToken(refreshed)).toBeTruthy();

    // The legacy token is now recorded as revoked and cannot be reused.
    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: legacyToken })
      .expect(401);
  });

  it('rejects refresh for a blocked user and keeps the token revoked after unblock', async () => {
    await registerOwner();
    const login = await loginOwner();
    const refreshToken = extractRefreshToken(login)!;

    const user = await prisma.user.findUniqueOrThrow({ where: { phoneNumber: OWNER_PHONE } });
    await prisma.user.update({ where: { id: user.id }, data: { isBlocked: true } });

    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken }).expect(401);
    await prisma.user.update({ where: { id: user.id }, data: { isBlocked: false } });
    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken }).expect(401);

    const revokedRow = await prisma.refreshToken.findFirst({
      where: { userId: user.id, revokedAt: { not: null } },
    });
    expect(revokedRow).toBeTruthy();
  });

  it('allows only one of two parallel legacy refresh requests to succeed', async () => {
    await registerOwner();
    const user = await prisma.user.findUniqueOrThrow({ where: { phoneNumber: OWNER_PHONE } });
    const legacyToken = jwt.sign(
      { sub: user.id, tokenType: 'refresh', jti: 'legacy-parallel' },
      process.env['JWT_REFRESH_SECRET']!,
      { expiresIn: '1h' },
    );

    const responses = await Promise.all([
      request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: legacyToken }),
      request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: legacyToken }),
    ]);
    const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
    expect(statuses).toEqual([200, 401]);

    const winner = responses.find((r) => r.status === 200)!;
    const rotated = extractRefreshToken(winner);
    expect(rotated).toBeTruthy();
    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: rotated }).expect(200);
  });

  it('keeps legacy logout idempotent under parallel requests', async () => {
    await registerOwner();
    const user = await prisma.user.findUniqueOrThrow({ where: { phoneNumber: OWNER_PHONE } });
    const legacyToken = jwt.sign(
      { sub: user.id, tokenType: 'refresh', jti: 'legacy-logout-parallel' },
      process.env['JWT_REFRESH_SECRET']!,
      { expiresIn: '1h' },
    );

    const responses = await Promise.all([
      request(app.getHttpServer()).post('/auth/logout').send({ refreshToken: legacyToken }),
      request(app.getHttpServer()).post('/auth/logout').send({ refreshToken: legacyToken }),
    ]);
    expect(responses.map((r) => r.status)).toEqual([200, 200]);

    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: legacyToken }).expect(401);
  });

  it('rejects legacy refresh tokens without a numeric iat', async () => {
    await registerOwner();
    const user = await prisma.user.findUniqueOrThrow({ where: { phoneNumber: OWNER_PHONE } });

    const missingIat = jwt.sign(
      { sub: user.id, tokenType: 'refresh', jti: 'legacy-no-iat' },
      process.env['JWT_REFRESH_SECRET']!,
      { expiresIn: '1h', noTimestamp: true } as any,
    );
    await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: missingIat }).expect(401);

  });

  it('cleanup removes expired or revoked rows but keeps active sessions', async () => {
    await registerOwner();
    const user = await prisma.user.findUniqueOrThrow({ where: { phoneNumber: OWNER_PHONE } });
    const activeHash = 'a'.repeat(64);
    const expiredHash = 'b'.repeat(64);
    const revokedHash = 'c'.repeat(64);

    await prisma.refreshToken.createMany({
      data: [
        {
          id: randomUUID(),
          tokenHash: activeHash,
          userId: user.id,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
          revokedAt: null,
        },
        {
          id: randomUUID(),
          tokenHash: expiredHash,
          userId: user.id,
          expiresAt: new Date(Date.now() - 60 * 60 * 1000),
          revokedAt: null,
        },
        {
          id: randomUUID(),
          tokenHash: revokedHash,
          userId: user.id,
          expiresAt: new Date(Date.now() - 60 * 60 * 1000),
          revokedAt: new Date(),
        },
      ],
    });

    const authService = app.get(AuthService);
    const deleted = await authService.cleanupExpiredRefreshTokens();
    expect(deleted).toBeGreaterThanOrEqual(2);

    const active = await prisma.refreshToken.findUnique({ where: { tokenHash: activeHash } });
    expect(active).toBeTruthy();
  });

});
