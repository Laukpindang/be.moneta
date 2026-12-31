import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsNumber, IsString, MaxLength, Min } from 'class-validator';

export class AllocationItemDto {
  @ApiProperty({
    example: 'makan_minum',
    description:
      'ID kategori alokasi (contoh: makan_minum, tempat_tinggal, transportasi, tagihan, kesehatan, pendidikan, kebersihan, hiburan, donasi, tabungan, lainnya)',
    maxLength: 50,
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  category_id: string;

  @ApiProperty({
    example: 1500000,
    minimum: 0,
    description: 'Nominal dasar alokasi (maksimal 2 angka desimal)',
  })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  base_amount: number;
}
