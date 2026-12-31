jest.mock('../generated/prisma/client', () => ({
  PrismaClient: class {},
  TransactionType: {
    income: 'income',
    expense: 'expense',
  },
  Prisma: {
    DbNull: Symbol('DbNull'),
  },
}));

jest.mock('../generated/prisma/client', () => ({
  PrismaClient: class PrismaClient {},
  TransactionType: {
    income: 'income',
    expense: 'expense',
  },
  Prisma: {
    DbNull: Symbol('DbNull'),
  },
}));

import { Test, TestingModule } from '@nestjs/testing';
import { TransactionType } from '../generated/prisma/client';
import { TransactionsController } from './transactions.controller';
import { TransactionsService } from './transactions.service';

describe('TransactionsController', () => {
  let controller: TransactionsController;
  let service: {
    findAll: jest.Mock;
    getSummary: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    replace: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
  };

  const req = {
    user: {
      id: '11111111-1111-4111-8111-111111111111',
      username: 'sutarman',
      email: 'sutarman@moneta.id',
    },
  };
  const txId = '33333333-3333-4333-8333-333333333333';

  beforeEach(async () => {
    service = {
      findAll: jest.fn(),
      getSummary: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      replace: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [TransactionsController],
      providers: [{ provide: TransactionsService, useValue: service }],
    }).compile();

    controller = module.get<TransactionsController>(TransactionsController);
  });

  it('delegates all endpoints with authenticated req.user.id', async () => {
    service.findAll.mockResolvedValue([]);
    await controller.findAll(req, { limit: 10 });
    expect(service.findAll).toHaveBeenCalledWith(req.user.id, { limit: 10 });

    service.getSummary.mockResolvedValue({});
    await controller.getSummary(req, { start_date: '2026-10-01' });
    expect(service.getSummary).toHaveBeenCalledWith(req.user.id, {
      start_date: '2026-10-01',
    });

    service.findOne.mockResolvedValue({ id: txId });
    await controller.findOne(req, txId);
    expect(service.findOne).toHaveBeenCalledWith(req.user.id, txId);

    const dto = {
      title: 'Kopi',
      type: TransactionType.expense,
      category_id: 'makan_minum',
      amount: 28000,
      transaction_date: '2026-10-30T08:30:00.000Z',
    };
    service.create.mockResolvedValue({ id: txId });
    await controller.create(req, dto);
    expect(service.create).toHaveBeenCalledWith(req.user.id, dto);

    service.replace.mockResolvedValue({ id: txId });
    await controller.replace(req, txId, dto);
    expect(service.replace).toHaveBeenCalledWith(req.user.id, txId, dto);

    service.update.mockResolvedValue({ id: txId });
    await controller.update(req, txId, { title: 'Kopi Baru' });
    expect(service.update).toHaveBeenCalledWith(req.user.id, txId, {
      title: 'Kopi Baru',
    });

    service.remove.mockResolvedValue({ deleted: true, id: txId });
    await controller.remove(req, txId);
    expect(service.remove).toHaveBeenCalledWith(req.user.id, txId);
  });
});
