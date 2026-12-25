import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return API status object', () => {
      const res = appController.getHello();
      expect(res.status).toBe('ok');
      expect(res.name).toBe('Temirdaftar API');
      expect(res.endpoints).not.toHaveProperty('stats');
    });
  });
});
