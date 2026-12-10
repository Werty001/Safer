import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller';
import { DbService } from './db.service';

describe('AppController', () => {
  let appController: AppController;
  let db: { query: jest.Mock };

  beforeEach(async () => {
    db = { query: jest.fn().mockResolvedValue({ rows: [] }) };

    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [{ provide: DbService, useValue: db }],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('health', () => {
    it('returns ok when the database answers', async () => {
      await expect(appController.health()).resolves.toEqual({ status: 'ok' });
      expect(db.query).toHaveBeenCalledWith('SELECT 1');
    });

    it('fails when the database is down', async () => {
      db.query.mockRejectedValueOnce(new Error('connection refused'));
      await expect(appController.health()).rejects.toThrow('connection refused');
    });
  });
});
