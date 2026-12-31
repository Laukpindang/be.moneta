import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  Transaction,
  TransactionType,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { LocationDto } from './dto/location.dto';
import { QuerySummaryDto } from './dto/query-summary.dto';
import { QueryTransactionsDto } from './dto/query-transactions.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';
import { assertOwnerPath } from './receipt-path.util';

export interface TransactionResponse {
  id: string;
  user_id: string;
  title: string;
  type: TransactionType;
  category_id: string | null;
  amount: number;
  transaction_date: string;
  description: string | null;
  receipt_image_url: string | null;
  location: Prisma.JsonValue | null;
  created_at: string;
  updated_at: string;
}

export interface TransactionSummaryResponse {
  period: {
    start_date: string | null;
    end_date: string | null;
  };
  total_income: number;
  total_expense: number;
  net_balance: number;
  overall_balance: number;
  expense_by_category: {
    category_id: string | null;
    total_amount: number;
    percentage: number;
  }[];
  budget_comparison: {
    budget_plan_id: string;
    budget_plan_name: string;
    planned_total: number;
    actual_expense: number;
    usage_percentage: number;
  } | null;
}

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

@Injectable()
export class TransactionsService {
  private readonly logger = new Logger(TransactionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
  ) {}

  async findAll(
    userId: string,
    query: QueryTransactionsDto,
  ): Promise<TransactionResponse[]> {
    const { start, end } = this.parseDateRange(
      query.start_date,
      query.end_date,
    );

    const where: Prisma.TransactionWhereInput = { userId };

    if (start || end) {
      where.transactionDate = {
        ...(start ? { gte: start } : {}),
        ...(end ? { lte: end } : {}),
      };
    }

    if (query.type) {
      where.type = query.type;
    }

    if (query.category_id) {
      where.categoryId = query.category_id;
    }

    if (query.search && query.search.trim().length > 0) {
      const keyword = query.search.trim();
      where.OR = [
        { title: { contains: keyword, mode: 'insensitive' } },
        { description: { contains: keyword, mode: 'insensitive' } },
      ];
    }

    const transactions = await this.prisma.transaction.findMany({
      where,
      orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
      take: query.limit ?? 50,
      skip: query.offset ?? 0,
    });

    return transactions.map((tx) => this.serialize(tx));
  }

  async findOne(userId: string, id: string): Promise<TransactionResponse> {
    const transaction = await this.prisma.transaction.findFirst({
      where: { id, userId },
    });

    if (!transaction) {
      throw new NotFoundException('Transaksi tidak ditemukan');
    }

    return this.serialize(transaction);
  }

  async getSummary(
    userId: string,
    query: QuerySummaryDto,
  ): Promise<TransactionSummaryResponse> {
    const { start, end } = this.parseDateRange(
      query.start_date,
      query.end_date,
    );

    const periodWhere: Prisma.TransactionWhereInput = {
      userId,
      ...(start || end
        ? {
            transactionDate: {
              ...(start ? { gte: start } : {}),
              ...(end ? { lte: end } : {}),
            },
          }
        : {}),
    };

    const [overallGroups, periodGroups, categoryGroups, budgetPlan] =
      await Promise.all([
        this.prisma.transaction.groupBy({
          by: ['type'],
          where: { userId },
          _sum: { amount: true },
        }),
        this.prisma.transaction.groupBy({
          by: ['type'],
          where: periodWhere,
          _sum: { amount: true },
        }),
        this.prisma.transaction.groupBy({
          by: ['categoryId'],
          where: {
            ...periodWhere,
            type: TransactionType.expense,
          },
          _sum: { amount: true },
          orderBy: {
            _sum: {
              amount: 'desc',
            },
          },
        }),
        query.budget_plan_id
          ? this.prisma.budgetPlan.findFirst({
              where: { id: query.budget_plan_id, userId },
              include: { allocationItems: true },
            })
          : this.prisma.budgetPlan.findFirst({
              where: { userId },
              orderBy: { updatedAt: 'desc' },
              include: { allocationItems: true },
            }),
      ]);

    if (query.budget_plan_id && !budgetPlan) {
      throw new NotFoundException('Rencana anggaran tidak ditemukan');
    }

    const overallIncome = this.extractGroupSum(
      overallGroups,
      TransactionType.income,
    );
    const overallExpense = this.extractGroupSum(
      overallGroups,
      TransactionType.expense,
    );
    const overallBalance = this.round2(overallIncome - overallExpense);

    const totalIncome = this.extractGroupSum(
      periodGroups,
      TransactionType.income,
    );
    const totalExpense = this.extractGroupSum(
      periodGroups,
      TransactionType.expense,
    );
    const netBalance = this.round2(totalIncome - totalExpense);

    const expenseByCategory =
      totalExpense === 0
        ? []
        : categoryGroups.map((group) => {
            const totalAmount = Number(group._sum.amount ?? 0);
            const percentage = this.round2((totalAmount / totalExpense) * 100);
            return {
              category_id: group.categoryId,
              total_amount: totalAmount,
              percentage,
            };
          });

    let budgetComparison: TransactionSummaryResponse['budget_comparison'] =
      null;
    if (budgetPlan) {
      const plannedTotal = this.round2(
        budgetPlan.allocationItems.reduce(
          (sum, item) => sum + Number(item.baseAmount),
          0,
        ),
      );
      const usagePercentage =
        plannedTotal === 0
          ? 0
          : this.round2((totalExpense / plannedTotal) * 100);

      budgetComparison = {
        budget_plan_id: budgetPlan.id,
        budget_plan_name: budgetPlan.name,
        planned_total: plannedTotal,
        actual_expense: totalExpense,
        usage_percentage: usagePercentage,
      };
    }

    return {
      period: {
        start_date: start ? start.toISOString() : null,
        end_date: end ? end.toISOString() : null,
      },
      total_income: totalIncome,
      total_expense: totalExpense,
      net_balance: netBalance,
      overall_balance: overallBalance,
      expense_by_category: expenseByCategory,
      budget_comparison: budgetComparison,
    };
  }

  async create(
    userId: string,
    dto: CreateTransactionDto,
  ): Promise<TransactionResponse> {
    this.assertCategoryForType(dto.type, dto.category_id);

    if (dto.receipt_image_url) {
      assertOwnerPath(userId, dto.receipt_image_url);
    }

    const created = await this.prisma.transaction.create({
      data: {
        userId,
        title: dto.title,
        type: dto.type,
        categoryId: dto.category_id ?? null,
        amount: dto.amount,
        transactionDate: new Date(dto.transaction_date),
        description: dto.description ?? null,
        receiptImageUrl: dto.receipt_image_url ?? null,
        location: this.toPrismaLocation(dto.location),
      },
    });

    return this.serialize(created);
  }

  async replace(
    userId: string,
    id: string,
    dto: CreateTransactionDto,
  ): Promise<TransactionResponse> {
    this.assertCategoryForType(dto.type, dto.category_id);

    if (dto.receipt_image_url) {
      assertOwnerPath(userId, dto.receipt_image_url);
    }

    const existing = await this.prisma.transaction.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      throw new NotFoundException('Transaksi tidak ditemukan');
    }

    const newReceiptPath = dto.receipt_image_url ?? null;

    const updated = await this.prisma.transaction.update({
      where: { id },
      data: {
        title: dto.title,
        type: dto.type,
        categoryId: dto.category_id ?? null,
        amount: dto.amount,
        transactionDate: new Date(dto.transaction_date),
        description: dto.description ?? null,
        receiptImageUrl: newReceiptPath,
        location: this.toPrismaLocation(dto.location),
      },
    });

    if (
      existing.receiptImageUrl &&
      existing.receiptImageUrl !== newReceiptPath
    ) {
      await this.cleanupReceiptSafely(existing.receiptImageUrl);
    }

    return this.serialize(updated);
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateTransactionDto,
  ): Promise<TransactionResponse> {
    const existing = await this.prisma.transaction.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      throw new NotFoundException('Transaksi tidak ditemukan');
    }

    const effectiveType = dto.type ?? existing.type;
    const effectiveCategoryId =
      dto.category_id !== undefined ? dto.category_id : existing.categoryId;
    this.assertCategoryForType(effectiveType, effectiveCategoryId);

    if (typeof dto.receipt_image_url === 'string') {
      assertOwnerPath(userId, dto.receipt_image_url);
    }

    const data: Prisma.TransactionUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.type !== undefined) data.type = dto.type;
    if (dto.category_id !== undefined) data.categoryId = dto.category_id;
    if (dto.amount !== undefined) data.amount = dto.amount;
    if (dto.transaction_date !== undefined) {
      data.transactionDate = new Date(dto.transaction_date);
    }
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.receipt_image_url !== undefined) {
      data.receiptImageUrl = dto.receipt_image_url;
    }
    if (dto.location !== undefined) {
      data.location = this.toPrismaLocation(dto.location);
    }

    const updated = await this.prisma.transaction.update({
      where: { id },
      data,
    });

    if (
      existing.receiptImageUrl &&
      updated.receiptImageUrl !== existing.receiptImageUrl
    ) {
      await this.cleanupReceiptSafely(existing.receiptImageUrl);
    }

    return this.serialize(updated);
  }

  async remove(
    userId: string,
    id: string,
  ): Promise<{ deleted: true; id: string }> {
    const existing = await this.prisma.transaction.findFirst({
      where: { id, userId },
      select: { id: true, receiptImageUrl: true },
    });

    if (!existing) {
      throw new NotFoundException('Transaksi tidak ditemukan');
    }

    await this.prisma.transaction.delete({
      where: { id },
    });

    if (existing.receiptImageUrl) {
      await this.cleanupReceiptSafely(existing.receiptImageUrl);
    }

    return { deleted: true, id };
  }

  private parseDateRange(
    startDate?: string,
    endDate?: string,
  ): { start: Date | null; end: Date | null } {
    const start = startDate ? new Date(startDate) : null;
    const end = endDate
      ? DATE_ONLY_REGEX.test(endDate)
        ? new Date(`${endDate}T23:59:59.999Z`)
        : new Date(endDate)
      : null;

    if (start && end && start > end) {
      throw new BadRequestException(
        'start_date tidak boleh lebih besar dari end_date',
      );
    }

    return { start, end };
  }

  private assertCategoryForType(
    type: TransactionType,
    categoryId: string | null | undefined,
  ): void {
    if (
      type === TransactionType.expense &&
      (!categoryId || categoryId.trim().length === 0)
    ) {
      throw new BadRequestException(
        'category_id wajib diisi untuk transaksi expense',
      );
    }
  }

  private toPrismaLocation(
    location: LocationDto | null | undefined,
  ): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput {
    if (location === null || location === undefined) {
      return Prisma.DbNull;
    }

    const plain: Record<string, Prisma.InputJsonValue> = {};
    if (location.name !== undefined) plain.name = location.name;
    if (location.address !== undefined) plain.address = location.address;
    if (location.lat !== undefined) plain.lat = location.lat;
    if (location.lng !== undefined) plain.lng = location.lng;
    return plain;
  }

  private extractGroupSum(
    groups: { type: TransactionType; _sum: { amount: unknown } }[],
    target: TransactionType,
  ): number {
    const match = groups.find((g) => g.type === target);
    return Number(match?._sum.amount ?? 0);
  }

  private round2(value: number): number {
    return Math.round(value * 100) / 100;
  }

  private async cleanupReceiptSafely(path: string): Promise<void> {
    try {
      await this.storageService.removeReceipt(path);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Gagal membersihkan file struk lama (${path}): ${message}`,
      );
    }
  }

  private serialize(tx: Transaction): TransactionResponse {
    return {
      id: tx.id,
      user_id: tx.userId,
      title: tx.title,
      type: tx.type,
      category_id: tx.categoryId,
      amount: Number(tx.amount),
      transaction_date: tx.transactionDate.toISOString(),
      description: tx.description,
      receipt_image_url: tx.receiptImageUrl,
      location: tx.location,
      created_at: tx.createdAt.toISOString(),
      updated_at: tx.updatedAt.toISOString(),
    };
  }
}
