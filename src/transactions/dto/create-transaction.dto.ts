import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { TransactionType } from '../../generated/prisma/enums';
import { LocationDto } from './location.dto';

export class CreateTransactionDto {
  @ApiProperty({ example: 'Kopi Kenangan', maxLength: 150 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @ApiProperty({ enum: TransactionType, example: TransactionType.expense })
  @IsEnum(TransactionType)
  type: TransactionType;

  @ApiPropertyOptional({
    example: 'makan_minum',
    nullable: true,
    maxLength: 50,
    description:
      'Wajib diisi untuk type=expense, opsional/null untuk type=income. ID kategori resmi: makan_minum, tempat_tinggal, transportasi, tagihan, kesehatan, pendidikan, kebersihan, hiburan, donasi, tabungan, lainnya',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  category_id?: string | null;

  @ApiProperty({
    example: 28000,
    description: 'Nominal positif (> 0, maksimal 2 angka desimal)',
  })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount: number;

  @ApiProperty({
    example: '2026-10-30T08:30:00.000Z',
    description: 'Tanggal transaksi (ISO 8601)',
  })
  @IsISO8601()
  transaction_date: string;

  @ApiPropertyOptional({
    example: 'Kopi susu gula aren',
    nullable: true,
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional({
    example: 'user-uuid/2026/10/struk-a1b2c3d4.jpg',
    nullable: true,
    maxLength: 255,
    description: 'Path file struk hasil POST /storage/receipts/upload-url',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  receipt_image_url?: string | null;

  @ApiPropertyOptional({ type: LocationDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => LocationDto)
  location?: LocationDto | null;
}
