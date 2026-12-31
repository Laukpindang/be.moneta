import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { AllocationItemDto } from './allocation-item.dto';

export class CreateAllocationDto {
  @ApiProperty({
    example: 'Bulanan Utama',
    maxLength: 100,
    description: 'Nama rencana anggaran (unik per pengguna)',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiProperty({
    type: [AllocationItemDto],
    description:
      'Daftar item alokasi per kategori (boleh kosong untuk membuat rencana tanpa kategori)',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AllocationItemDto)
  allocation_items: AllocationItemDto[];
}
