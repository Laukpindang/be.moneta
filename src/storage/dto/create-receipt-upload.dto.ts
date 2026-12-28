import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateReceiptUploadDto {
  @ApiProperty({ enum: ['image/jpeg', 'image/png', 'image/webp'] })
  @IsIn(['image/jpeg', 'image/png', 'image/webp'])
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';

  @ApiProperty()
  @IsString()
  @MaxLength(120)
  fileName: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsISO8601()
  transactionDate?: string;
}
