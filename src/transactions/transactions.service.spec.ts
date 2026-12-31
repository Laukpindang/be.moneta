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

import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, TransactionType } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { LocationDto } from './dto/location.dto';
import { TransactionsService } from './transactions.service';

describe('TransactionsService', () => {
  let service: TransactionsService;
  let prisma: {
    transaction: {
      findMany: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
      groupBy: jest.Mock;
    };
    budgetPlan: {
      findFirst: jest.Mock;
    };
  };
  let storageService: {
    removeReceipt: jest.Mock;
  };

  const userId = '11111111-1111-4111-8111-111111111111';
  const txId = '33333333-3333-4333-8333-333333333333';
  const planId = '22222222-2222-4222-8222-222222222222';
  const validReceiptPath = `${userId}/2026/10/struk-a1b2c3d4.jpg`;
  const otherReceiptPath = `99999999-9999-4999-8999-999999999999/2026/10/struk-a1b2c3d4.jpg`;
  const now = new Date('2026-10-30T08:30:00.000Z');

  beforeEach(async () => {
    prisma = {
      transaction: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        groupBy: jest.fn(),
      },
      budgetPlan: {
        findFirst: jest.fn(),
      },
    };
    storageService = {
      removeReceipt: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionsService,
        { provide: PrismaService, useValue: prisma },
        { provide: StorageService, useValue: storageService },
      ],
    }).compile();

    service = module.get<TransactionsService>(TransactionsService);
  });

  it('findAll sets date-only end_date to end of day and rejects start_date > end_date', async () => {
    prisma.transaction.findMany.mockResolvedValue([]);

    await service.findAll(userId, {
      start_date: '2026-10-01',
      end_date: '2026-10-31',
    });

    expect(prisma.transaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId,
          transactionDate: {
            gte: new Date('2026-10-01T00:00:00.000Z'),
            lte: new Date('2026-10-31T23:59:59.999Z'),
          },
        }),
      }),
    );

    await expect(
      service.findAll(userId, {
        start_date: '2026-11-01',
        end_date: '2026-10-31',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('create rejects expense without category_id and allows income without category_id', async () => {
    await expect(
      service.create(userId, {
        title: 'Kopi',
        type: TransactionType.expense,
        amount: 28000,
        transaction_date: now.toISOString(),
      }),
    ).rejects.toThrow(BadRequestException);

    prisma.transaction.create.mockResolvedValue({
      id: txId,
      userId,
      title: 'Gaji',
      type: TransactionType.income,
      categoryId: null,
      amount: { toString: () => '5000000.00' },
      transactionDate: now,
      description: null,
      receiptImageUrl: null,
      location: null,
      createdAt: now,
      updatedAt: now,
    });

    const created = await service.create(userId, {
      title: 'Gaji',
      type: TransactionType.income,
      amount: 5000000,
      transaction_date: now.toISOString(),
    });

    expect(created.amount).toBe(5000000);
    expect(created.category_id).toBeNull();
    expect(prisma.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        location: Prisma.DbNull,
      }),
    });
  });

  it('create converts LocationDto to plain object without undefined and validates receipt ownership', async () => {
    await expect(
      service.create(userId, {
        title: 'Kopi',
        type: TransactionType.expense,
        category_id: 'makan_minum',
        amount: 28000,
        transaction_date: now.toISOString(),
        receipt_image_url: otherReceiptPath,
      }),
    ).rejects.toThrow(ForbiddenException);

    const loc = new LocationDto();
    loc.name = 'Kopi Kenangan';
    loc.lat = -6.8722;

    prisma.transaction.create.mockResolvedValue({
      id: txId,
      userId,
      title: 'Kopi',
      type: TransactionType.expense,
      categoryId: 'makan_minum',
      amount: 28000,
      transactionDate: now,
      description: null,
      receiptImageUrl: validReceiptPath,
      location: { name: 'Kopi Kenangan', lat: -6.8722 },
      createdAt: now,
      updatedAt: now,
    });

    await service.create(userId, {
      title: 'Kopi',
      type: TransactionType.expense,
      category_id: 'makan_minum',
      amount: 28000,
      transaction_date: now.toISOString(),
      receipt_image_url: validReceiptPath,
      location: loc,
    });

    expect(prisma.transaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        location: { name: 'Kopi Kenangan', lat: -6.8722 },
      }),
    });
  });

  it('update (PATCH) sets Prisma.DbNull for null location and best-effort cleans up replaced receipt', async () => {
    prisma.transaction.findFirst.mockResolvedValue({
      id: txId,
      userId,
      title: 'Kopi',
      type: TransactionType.expense,
      categoryId: 'makan_minum',
      amount: 28000,
      transactionDate: now,
      description: null,
      receiptImageUrl: validReceiptPath,
      location: { name: 'Lama' },
      createdAt: now,
      updatedAt: now,
    });
    prisma.transaction.update.mockResolvedValue({
      id: txId,
      userId,
      title: 'Kopi',
      type: TransactionType.expense,
      categoryId: 'makan_minum',
      amount: 28000,
      transactionDate: now,
      description: null,
      receiptImageUrl: null,
      location: null,
      createdAt: now,
      updatedAt: now,
    });
    storageService.removeReceipt.mockRejectedValue(new Error('Supabase down'));

    const result = await service.update(userId, txId, {
      receipt_image_url: null,
      location: null,
    });

    expect(prisma.transaction.update).toHaveBeenCalledWith({
      where: { id: txId },
      data: {
        receiptImageUrl: null,
        location: Prisma.DbNull,
      },
    });
    expect(storageService.removeReceipt).toHaveBeenCalledWith(validReceiptPath);
    expect(result.receipt_image_url).toBeNull();
  });

  it('does NOT call removeReceipt when receipt_image_url is unchanged or when DB update/delete fails', async () => {
    const existingTx = {
      id: txId,
      userId,
      title: 'Kopi',
      type: TransactionType.expense,
      categoryId: 'makan_minum',
      amount: 28000,
      transactionDate: now,
      description: null,
      receiptImageUrl: validReceiptPath,
      location: null,
      createdAt: now,
      updatedAt: now,
    };

    // 1) PATCH without changing receipt_image_url
    prisma.transaction.findFirst.mockResolvedValue(existingTx);
    prisma.transaction.update.mockResolvedValue({
      ...existingTx,
      title: 'Kopi Gula Aren',
    });

    await service.update(userId, txId, { title: 'Kopi Gula Aren' });
    expect(storageService.removeReceipt).not.toHaveBeenCalled();

    // 2) PUT keeping the same receipt_image_url
    await service.replace(userId, txId, {
      title: 'Kopi Gula Aren',
      type: TransactionType.expense,
      category_id: 'makan_minum',
      amount: 28000,
      transaction_date: now.toISOString(),
      receipt_image_url: validReceiptPath,
    });
    expect(storageService.removeReceipt).not.toHaveBeenCalled();

    // 3) DB update failure -> removeReceipt must NOT be called
    prisma.transaction.update.mockRejectedValueOnce(new Error('DB write fail'));
    await expect(
      service.update(userId, txId, { receipt_image_url: null }),
    ).rejects.toThrow('DB write fail');
    expect(storageService.removeReceipt).not.toHaveBeenCalled();

    // 4) DB delete failure -> removeReceipt must NOT be called
    prisma.transaction.delete.mockRejectedValueOnce(
      new Error('DB delete fail'),
    );
    await expect(service.remove(userId, txId)).rejects.toThrow(
      'DB delete fail',
    );
    expect(storageService.removeReceipt).not.toHaveBeenCalled();
  });

  it('update (PATCH) rejects switching income (null categoryId) to expense without providing category_id', async () => {
    prisma.transaction.findFirst.mockResolvedValue({
      id: txId,
      userId,
      title: 'Bonus',
      type: TransactionType.income,
      categoryId: null,
      amount: 500000,
      transactionDate: now,
      description: null,
      receiptImageUrl: null,
      location: null,
      createdAt: now,
      updatedAt: now,
    });

    await expect(
      service.update(userId, txId, { type: TransactionType.expense }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.transaction.update).not.toHaveBeenCalled();
  });

  it('remove deletes DB row first and cleans up receipt', async () => {
    prisma.transaction.findFirst.mockResolvedValue({
      id: txId,
      receiptImageUrl: validReceiptPath,
    });
    prisma.transaction.delete.mockResolvedValue({ id: txId });
    storageService.removeReceipt.mockResolvedValue(undefined);

    const res = await service.remove(userId, txId);

    expect(res).toEqual({ deleted: true, id: txId });
    expect(prisma.transaction.delete).toHaveBeenCalledWith({
      where: { id: txId },
    });
    expect(storageService.removeReceipt).toHaveBeenCalledWith(validReceiptPath);
  });

  it('getSummary returns budget_comparison=null when user has no BudgetPlan', async () => {
    prisma.transaction.groupBy
      .mockResolvedValueOnce([
        { type: TransactionType.income, _sum: { amount: '4000000.00' } },
        { type: TransactionType.expense, _sum: { amount: '1200000.00' } },
      ])
      .mockResolvedValueOnce([
        { type: TransactionType.income, _sum: { amount: '4000000.00' } },
        { type: TransactionType.expense, _sum: { amount: '1200000.00' } },
      ])
      .mockResolvedValueOnce([
        { categoryId: 'makan_minum', _sum: { amount: '520000.00' } },
        { categoryId: 'transportasi', _sum: { amount: '680000.00' } },
      ]);
    prisma.budgetPlan.findFirst.mockResolvedValue(null);

    const summary = await service.getSummary(userId, {
      start_date: '2026-10-01',
      end_date: '2026-10-31',
    });

    expect(summary).toEqual({
      period: {
        start_date: '2026-10-01T00:00:00.000Z',
        end_date: '2026-10-31T23:59:59.999Z',
      },
      total_income: 4000000,
      total_expense: 1200000,
      net_balance: 2800000,
      overall_balance: 2800000,
      expense_by_category: [
        { category_id: 'makan_minum', total_amount: 520000, percentage: 43.33 },
        {
          category_id: 'transportasi',
          total_amount: 680000,
          percentage: 56.67,
        },
      ],
      budget_comparison: null,
    });
  });

  it('getSummary guards division by zero when total_expense === 0 and planned_total === 0', async () => {
    prisma.transaction.groupBy
      .mockResolvedValueOnce([
        { type: TransactionType.income, _sum: { amount: '10000000.00' } },
        { type: TransactionType.expense, _sum: { amount: '1550000.00' } },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    prisma.budgetPlan.findFirst.mockResolvedValue({
      id: planId,
      name: 'Plan Kosong',
      allocationItems: [],
    });

    const summary = await service.getSummary(userId, {});

    expect(summary).toEqual({
      period: { start_date: null, end_date: null },
      total_income: 0,
      total_expense: 0,
      net_balance: 0,
      overall_balance: 8450000,
      expense_by_category: [],
      budget_comparison: {
        budget_plan_id: planId,
        budget_plan_name: 'Plan Kosong',
        planned_total: 0,
        actual_expense: 0,
        usage_percentage: 0,
      },
    });
  });

  it('getSummary throws 404 when explicit budget_plan_id is not found', async () => {
    prisma.transaction.groupBy.mockResolvedValue([]);
    prisma.budgetPlan.findFirst.mockResolvedValue(null);

    await expect(
      service.getSummary(userId, { budget_plan_id: planId }),
    ).rejects.toThrow(NotFoundException);
  });
});
