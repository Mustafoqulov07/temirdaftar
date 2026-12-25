import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({
        user: {
          count: jest.fn().mockResolvedValue(0),
          findMany: jest.fn().mockResolvedValue([]),
        },
        store: { count: jest.fn().mockResolvedValue(0) },
        customer: { count: jest.fn().mockResolvedValue(0) },
        debt: { count: jest.fn().mockResolvedValue(0) },
        payment: {
          count: jest.fn().mockResolvedValue(0),
          aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
        },
        debtItem: { findMany: jest.fn().mockResolvedValue([]) },
        $connect: jest.fn(),
        $disconnect: jest.fn(),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api', { exclude: ['/'] });
    await app.init();
  });

  it('/ (GET) returns the API status payload', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect((res) => {
        expect(res.body.status).toBe('ok');
        expect(res.body.name).toBe('Temirdaftar API');
      });
  });

  it('/api/stats (GET) is removed (404)', async () => {
    const res = await request(app.getHttpServer()).get('/api/stats').expect(404);
    expect(res.body).not.toHaveProperty('recentUsers');
    expect(res.body).not.toHaveProperty('summary');
  });

  afterAll(async () => {
    await app.close();
  });
});
