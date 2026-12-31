import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AllocationItem,
  BudgetPlan,
  Prisma,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AllocationItemDto } from './dto/allocation-item.dto';
import { CreateAllocationDto } from './dto/create-allocation.dto';
import { UpdateAllocationDto } from './dto/update-allocation.dto';

type BudgetPlanWithItems = BudgetPlan & {
  allocationItems: AllocationItem[];
};

export interface AllocationResponse {
  id: string;
  user_id: string;
  name: string;
  updated_at: string;
  allocation_items: {
    category_id: string;
    base_amount: number;
  }[];
}

@Injectable()
export class AllocationsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(userId: string): Promise<AllocationResponse[]> {
    const plans = await this.prisma.budgetPlan.findMany({
      where: { userId },
      include: { allocationItems: true },
      orderBy: { updatedAt: 'desc' },
    });

    return plans.map((plan) => this.serialize(plan));
  }

  async findOne(userId: string, id: string): Promise<AllocationResponse> {
    const plan = await this.prisma.budgetPlan.findFirst({
      where: { id, userId },
      include: { allocationItems: true },
    });

    if (!plan) {
      throw new NotFoundException('Rencana anggaran tidak ditemukan');
    }

    return this.serialize(plan);
  }

  async create(
    userId: string,
    dto: CreateAllocationDto,
  ): Promise<AllocationResponse> {
    this.assertUniqueCategories(dto.allocation_items);

    try {
      const plan = await this.prisma.budgetPlan.create({
        data: {
          userId,
          name: dto.name,
          allocationItems:
            dto.allocation_items.length > 0
              ? {
                  create: dto.allocation_items.map((item) => ({
                    categoryId: item.category_id,
                    baseAmount: item.base_amount,
                  })),
                }
              : undefined,
        },
        include: { allocationItems: true },
      });

      return this.serialize(plan);
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async replace(
    userId: string,
    id: string,
    dto: CreateAllocationDto,
  ): Promise<AllocationResponse> {
    this.assertUniqueCategories(dto.allocation_items);

    const existing = await this.prisma.budgetPlan.findFirst({
      where: { id, userId },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException('Rencana anggaran tidak ditemukan');
    }

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.allocationItem.deleteMany({
          where: { budgetPlanId: id },
        });

        if (dto.allocation_items.length > 0) {
          await tx.allocationItem.createMany({
            data: dto.allocation_items.map((item) => ({
              budgetPlanId: id,
              categoryId: item.category_id,
              baseAmount: item.base_amount,
            })),
          });
        }

        return tx.budgetPlan.update({
          where: { id },
          data: { name: dto.name },
          include: { allocationItems: true },
        });
      });

      return this.serialize(updated);
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateAllocationDto,
  ): Promise<AllocationResponse> {
    if (dto.allocation_items !== undefined) {
      this.assertUniqueCategories(dto.allocation_items);
    }

    const existing = await this.prisma.budgetPlan.findFirst({
      where: { id, userId },
      include: { allocationItems: true },
    });

    if (!existing) {
      throw new NotFoundException('Rencana anggaran tidak ditemukan');
    }

    if (dto.allocation_items === undefined) {
      if (dto.name === undefined) {
        return this.serialize(existing);
      }

      try {
        const updated = await this.prisma.budgetPlan.update({
          where: { id },
          data: { name: dto.name },
          include: { allocationItems: true },
        });

        return this.serialize(updated);
      } catch (error) {
        this.handlePrismaError(error);
      }
    }

    const items = dto.allocation_items;
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.allocationItem.deleteMany({
          where: { budgetPlanId: id },
        });

        if (items.length > 0) {
          await tx.allocationItem.createMany({
            data: items.map((item) => ({
              budgetPlanId: id,
              categoryId: item.category_id,
              baseAmount: item.base_amount,
            })),
          });
        }

        return tx.budgetPlan.update({
          where: { id },
          data:
            dto.name !== undefined
              ? { name: dto.name }
              : { updatedAt: new Date() },
          include: { allocationItems: true },
        });
      });

      return this.serialize(updated);
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async remove(
    userId: string,
    id: string,
  ): Promise<{ deleted: true; id: string }> {
    const existing = await this.prisma.budgetPlan.findFirst({
      where: { id, userId },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException('Rencana anggaran tidak ditemukan');
    }

    await this.prisma.budgetPlan.delete({
      where: { id },
    });

    return { deleted: true, id };
  }

  private assertUniqueCategories(items: AllocationItemDto[]): void {
    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.category_id)) {
        throw new BadRequestException(
          'Kategori alokasi tidak boleh duplikat dalam satu rencana',
        );
      }
      seen.add(item.category_id);
    }
  }

  private handlePrismaError(error: unknown): never {
    const isKnownP2002 =
      (error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002') ||
      (typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === 'P2002');

    if (isKnownP2002) {
      throw new ConflictException('Nama rencana anggaran sudah digunakan');
    }

    throw error;
  }

  private serialize(plan: BudgetPlanWithItems): AllocationResponse {
    return {
      id: plan.id,
      user_id: plan.userId,
      name: plan.name,
      updated_at: plan.updatedAt.toISOString(),
      allocation_items: plan.allocationItems.map((item) => ({
        category_id: item.categoryId,
        base_amount: Number(item.baseAmount),
      })),
    };
  }
}
