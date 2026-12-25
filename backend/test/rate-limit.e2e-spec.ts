import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { configureApp, TRUST_PROXY_HOPS } from '../src/app.setup';
import { GLOBAL_RATE_LIMIT, RATE_LIMIT_TTL_MS, REFRESH_RATE_LIMIT } from '../src/common/rate-limit.config';
import { AppController } from '../src/app.controller';
import { AppService } from '../src/app.service';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import { OtpController } from '../src/otp/otp.controller';
import { OtpService } from '../src/otp/otp.service';

const LOGIN_BODY = { phoneNumber: '+998901111111', password: 'password123' };
const REGISTER_BODY = {
  phoneNumber: '+998901234567',
  password: 'password123',
  fullName: 'Test User',
  storeName: 'Test Store',
};

function tokenResponse() {
  return {
    accessToken: 'access-token',
    refreshToken: 'refresh-token',
    user: {
      id: 'user-1',
      phoneNumber: '+998901111111',
      fullName: 'Test User',
      role: 'USER',
    },
    store: { id: 'store-1', name: 'Test Store' },
  };
}

const authServiceMock = {
  register: jest.fn(async () => tokenResponse()),
  login: jest.fn(async () => tokenResponse()),
  refreshTokens: jest.fn(async () => tokenResponse()),
  loginByOtp: jest.fn(async () => tokenResponse()),
  setPasswordAfterOtp: jest.fn(async () => ({ message: 'ok' })),
  forgotPassword: jest.fn(async () => ({ message: 'ok' })),
  resetPassword: jest.fn(async () => ({ message: 'ok' })),
  loginTelegram: jest.fn(),
  getProfile: jest.fn(),
  updateProfile: jest.fn(),
};

const otpServiceMock = {
  requestOtp: jest.fn(async () => ({
    otpId: 'otp-1',
    phone: '+998901111111',
    purpose: 'LOGIN',
    expiresAt: new Date(Date.now() + 120000).toISOString(),
    status: 'OTP_SENT',
  })),
  verifyOtp: jest.fn(() => ({
    valid: false,
    code: 'INVALID_OTP',
    message: 'Kod notoʻgʻri.',
  })),
};

describe('Render proxy trust and rate limiting (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    // Same production throttler configuration as AppModule, but without a
    // database: controllers are backed by mocked services.
    const moduleRef = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot([
          {
            ttl: RATE_LIMIT_TTL_MS,
            limit: GLOBAL_RATE_LIMIT,
          },
        ]),
      ],
      controllers: [AppController, AuthController, OtpController],
      providers: [
        AppService,
        { provide: AuthService, useValue: authServiceMock },
        { provide: OtpService, useValue: otpServiceMock },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  function post(path: string, body: object, forwardedFor?: string) {
    const req = request(app.getHttpServer()).post(path).send(body);
    if (forwardedFor !== undefined) {
      req.set('X-Forwarded-For', forwardedFor);
    }
    return req;
  }

  it('uses the Express adapter and trusts exactly one proxy hop', () => {
    expect(app.getHttpAdapter().getType()).toBe('express');
    expect(TRUST_PROXY_HOPS).toBe(1);
    expect(app.getHttpAdapter().getInstance().get('trust proxy')).toBe(TRUST_PROXY_HOPS);
  });

  it('does not share a login limit between different client IPs', async () => {
    for (let i = 0; i < 5; i++) {
      await post('/api/auth/login', LOGIN_BODY, '203.0.113.1').expect(200);
    }

    const otherClient = await post('/api/auth/login', LOGIN_BODY, '203.0.113.2').expect(200);
    expect(otherClient.headers['x-ratelimit-limit']).toBe('5');
  });

  it('returns 429 for the same client IP after the login limit', async () => {
    for (let i = 0; i < 5; i++) {
      await post('/api/auth/login', LOGIN_BODY, '203.0.113.3').expect(200);
    }

    const blocked = await post('/api/auth/login', LOGIN_BODY, '203.0.113.3').expect(429);
    expect(blocked.body.statusCode).toBe(429);
  });

  it('ignores client-supplied left X-Forwarded-For values and keys on the proxy-added IP', async () => {
    // Render appends the real client IP on the right. A malicious client can
    // prepend its own value on the left, but trust proxy = 1 ignores it.
    const realIp = '203.0.113.10';
    for (let i = 1; i <= 5; i++) {
      await post('/api/auth/login', LOGIN_BODY, `${i}.${i}.${i}.${i}, ${realIp}`).expect(200);
    }

    await post('/api/auth/login', LOGIN_BODY, `9.9.9.9, ${realIp}`).expect(429);

    // The same spoofed left value with another proxy-added client IP is a
    // different client and must not inherit the blocked limit.
    await post('/api/auth/login', LOGIN_BODY, '1.1.1.1, 203.0.113.11').expect(200);
  });

  it('keys requests without a forwarded header on the socket IP', async () => {
    for (let i = 0; i < 5; i++) {
      await post('/api/auth/login', LOGIN_BODY).expect(200);
    }
    await post('/api/auth/login', LOGIN_BODY).expect(429);
  });

  it('keeps the register limit at 5 per minute per IP', async () => {
    for (let i = 0; i < 5; i++) {
      await post('/api/auth/register', REGISTER_BODY, '203.0.113.20').expect(201);
    }
    await post('/api/auth/register', REGISTER_BODY, '203.0.113.20').expect(429);
  });

  it('keeps the OTP request limit at 5 per minute per IP', async () => {
    const body = { phoneNumber: '+998901111111', purpose: 'LOGIN' };
    for (let i = 0; i < 5; i++) {
      await post('/api/otp/request', body, '203.0.113.30').expect(200);
    }
    await post('/api/otp/request', body, '203.0.113.30').expect(429);
  });

  it('keeps the OTP verify limit at 10 per minute per IP', async () => {
    const body = { otpId: 'otp-1', code: '123456' };
    for (let i = 0; i < 10; i++) {
      await post('/api/otp/verify', body, '203.0.113.40').expect(400);
    }
    await post('/api/otp/verify', body, '203.0.113.40').expect(429);
  });

  it('adds a dedicated refresh limit of 10 per minute per IP', async () => {
    for (let i = 0; i < REFRESH_RATE_LIMIT; i++) {
      await post('/api/auth/refresh', { refreshToken: 'refresh-token' }, '203.0.113.50').expect(200);
    }
    await post('/api/auth/refresh', { refreshToken: 'refresh-token' }, '203.0.113.50').expect(429);
  });

  it('keeps the global 100 per minute limit on unthrottled routes', async () => {
    for (let i = 0; i < GLOBAL_RATE_LIMIT; i++) {
      await request(app.getHttpServer()).get('/').set('X-Forwarded-For', '203.0.113.60').expect(200);
    }
    await request(app.getHttpServer()).get('/').set('X-Forwarded-For', '203.0.113.60').expect(429);
  }, 30000);

  it('exposes X-Refresh-Token through CORS for browser clients', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .set('X-Forwarded-For', '203.0.113.99')
      .send(LOGIN_BODY)
      .expect(200);

    expect(res.headers['access-control-expose-headers']).toMatch(/X-Refresh-Token/i);
  });

});
