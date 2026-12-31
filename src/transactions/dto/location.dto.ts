import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNumber,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export class LocationDto {
  @ApiPropertyOptional({ example: 'Kopi Kenangan Setiabudi', maxLength: 150 })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({
    example: 'Jl. Dr. Setiabudi No. 45, Bandung',
    maxLength: 255,
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(255)
  address?: string;

  @ApiPropertyOptional({ example: -6.8722, minimum: -90, maximum: 90 })
  @ValidateIf((_, value) => value !== undefined)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;

  @ApiPropertyOptional({ example: 107.5943, minimum: -180, maximum: 180 })
  @ValidateIf((_, value) => value !== undefined)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;
}
