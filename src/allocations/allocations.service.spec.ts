jest.mock('../generated/prisma/client', () => ({
  PrismaClient: class PrismaClient {},
  Prisma: {
    PrismaClientKnownRequestError: class PrismaClientKnownRequestError extends Error {
      code: string;
      constructor(message: string, opts: { code: string }) {
        super(message);
        this.code = opts.code;
      }
    },
  },
}));

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { AllocationsService } from './allocations.service';

describe('AllocationsService', () => {
  let service: AllocationsService;
  let prisma: {
    budgetPlan: {
      findMany: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    allocationItem: {
      deleteMany: jest.Mock;
      createMany: jest.Mock;
    };
    $transaction: jest.Mock;
  };

  const userId = '11111111-1111-4111-8111-111111111111';
  const planId = '22222222-2222-4222-8222-222222222222';
  const now = new Date('2026-12-31T08:00:00.000Z');

  beforeEach(async () => {
    prisma = {
      budgetPlan: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      allocationItem: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      $transaction: jest.fn(async (cb: (tx: typeof prisma) => unknown) =>
        cb(prisma),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AllocationsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<AllocationsService>(AllocationsService);
  });

  it('findAll serializes Decimal baseAmount to number in snake_case', async () => {
    prisma.budgetPlan.findMany.mockResolvedValue([
      {
        id: planId,
        userId,
        name: 'Bulanan Utama',
        updatedAt: now,
        allocationItems: [
          {
            budgetPlanId: planId,
            categoryId: 'makan_minum',
            baseAmount: { toString: () => '1500000.50' },
          },
        ],
      },
    ]);

    const result = await service.findAll(userId);

    expect(result).toEqual([
      {
        id: planId,
        user_id: userId,
        name: 'Bulanan Utama',
        updated_at: now.toISOString(),
        allocation_items: [
          { category_id: 'makan_minum', base_amount: 1500000.5 },
        ],
      },
    ]);
  });

  it('create rejects duplicate category_id with 400 BadRequestException', async () => {
    await expect(
      service.create(userId, {
        name: 'Bulanan Utama',
        allocation_items: [
          { category_id: 'makan_minum', base_amount: 500000 },
          { category_id: 'makan_minum', base_amount: 300000 },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.budgetPlan.create).not.toHaveBeenCalled();
  });

  it('create allows empty allocation_items array', async () => {
    prisma.budgetPlan.create.mockResolvedValue({
      id: planId,
      userId,
      name: 'Plan Kosong',
      updatedAt: now,
      allocationItems: [],
    });

    const result = await service.create(userId, {
      name: 'Plan Kosong',
      allocation_items: [],
    });

    expect(result.allocation_items).toEqual([]);
    expect(prisma.budgetPlan.create).toHaveBeenCalledWith({
      data: {
        userId,
        name: 'Plan Kosong',
        allocationItems: undefined,
      },
      include: { allocationItems: true },
    });
  });

  it('create maps Prisma P2002 unique constraint error to 409 ConflictException', async () => {
    prisma.budgetPlan.create.mockRejectedValue({ code: 'P2002' });

    await expect(
      service.create(userId, {
        name: 'Bulanan Utama',
        allocation_items: [],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('findOne throws 404 NotFoundException when plan belongs to another user or missing', async () => {
    prisma.budgetPlan.findFirst.mockResolvedValue(null);

    await expect(service.findOne(userId, planId)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('replace runs atomic $transaction and skips createMany when allocation_items is empty', async () => {
    prisma.budgetPlan.findFirst.mockResolvedValue({ id: planId });
    prisma.budgetPlan.update.mockResolvedValue({
      id: planId,
      userId,
      name: 'Plan Baru',
      updatedAt: now,
      allocationItems: [],
    });

    const result = await service.replace(userId, planId, {
      name: 'Plan Baru',
      allocation_items: [],
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.allocationItem.deleteMany).toHaveBeenCalledWith({
      where: { budgetPlanId: planId },
    });
    expect(prisma.allocationItem.createMany).not.toHaveBeenCalled();
    expect(result.name).toBe('Plan Baru');
  });

  it('replace rejects duplicate category_id (400) and maps P2002 to 409 ConflictException', async () => {
    await expect(
      service.replace(userId, planId, {
        name: 'Plan Baru',
        allocation_items: [
          { category_id: 'tabungan', base_amount: 100000 },
          { category_id: 'tabungan', base_amount: 200000 },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.budgetPlan.findFirst).not.toHaveBeenCalled();

    prisma.budgetPlan.findFirst.mockResolvedValue({ id: planId });
    prisma.budgetPlan.update.mockRejectedValue({ code: 'P2002' });

    await expect(
      service.replace(userId, planId, {
        name: 'Nama Sudah Ada',
        allocation_items: [],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('update (PATCH) leaves existing allocation_items untouched when allocation_items is undefined', async () => {
    prisma.budgetPlan.findFirst.mockResolvedValue({
      id: planId,
      userId,
      name: 'Lama',
      updatedAt: now,
      allocationItems: [
        { budgetPlanId: planId, categoryId: 'tabungan', baseAmount: 1000000 },
      ],
    });
    prisma.budgetPlan.update.mockResolvedValue({
      id: planId,
      userId,
      name: 'Rename Saja',
      updatedAt: now,
      allocationItems: [
        { budgetPlanId: planId, categoryId: 'tabungan', baseAmount: 1000000 },
      ],
    });

    const result = await service.update(userId, planId, {
      name: 'Rename Saja',
    });

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.allocationItem.deleteMany).not.toHaveBeenCalled();
    expect(result.name).toBe('Rename Saja');
    expect(result.allocation_items).toEqual([
      { category_id: 'tabungan', base_amount: 1000000 },
    ]);
  });

  it('update (PATCH) rejects duplicate category_id (400) and maps P2002 to 409 on rename or transactional update', async () => {
    await expect(
      service.update(userId, planId, {
        allocation_items: [
          { category_id: 'makan_minum', base_amount: 500000 },
          { category_id: 'makan_minum', base_amount: 250000 },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.budgetPlan.findFirst).not.toHaveBeenCalled();

    prisma.budgetPlan.findFirst.mockResolvedValue({
      id: planId,
      userId,
      name: 'Lama',
      updatedAt: now,
      allocationItems: [],
    });
    prisma.budgetPlan.update.mockRejectedValue({ code: 'P2002' });

    await expect(
      service.update(userId, planId, { name: 'Duplikat Nama' }),
    ).rejects.toThrow(ConflictException);

    await expect(
      service.update(userId, planId, {
        name: 'Duplikat Nama',
        allocation_items: [{ category_id: 'tabungan', base_amount: 500000 }],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('remove deletes plan scoped to userId', async () => {
    prisma.budgetPlan.findFirst.mockResolvedValue({ id: planId });
    prisma.budgetPlan.delete.mockResolvedValue({ id: planId });

    const result = await service.remove(userId, planId);

    expect(result).toEqual({ deleted: true, id: planId });
    expect(prisma.budgetPlan.delete).toHaveBeenCalledWith({
      where: { id: planId },
    });
  });
});
