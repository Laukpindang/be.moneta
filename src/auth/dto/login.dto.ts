import { IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ description: 'Email atau Username' })
  @IsString()
  identifier: string; // Email atau Username

  @ApiProperty()
  @IsString()
  @MinLength(8)
  password: string;
}
