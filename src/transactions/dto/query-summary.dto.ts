import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional, IsUUID } from 'class-validator';

export class QuerySummaryDto {
  @ApiPropertyOptional({
    example: '2026-10-01',
    description: 'Tanggal awal periode (ISO 8601 atau YYYY-MM-DD)',
  })
  @IsOptional()
  @IsISO8601()
  start_date?: string;

  @ApiPropertyOptional({
    example: '2026-10-31',
    description:
      'Tanggal akhir periode (ISO 8601 atau YYYY-MM-DD; format tanggal saja otomatis diset ke akhir hari)',
  })
  @IsOptional()
  @IsISO8601()
  end_date?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'ID budget plan untuk perbandingan anggaran (default: budget plan terbaru milik user)',
  })
  @IsOptional()
  @IsUUID()
  budget_plan_id?: string;
}
