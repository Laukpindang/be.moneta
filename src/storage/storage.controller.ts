import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateReceiptUploadDto } from './dto/create-receipt-upload.dto';
import { StorageService } from './storage.service';

@ApiBearerAuth()
@Controller('storage/receipts')
@UseGuards(JwtAuthGuard)
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  @Post('upload-url')
  createUploadUrl(
    @Req() req: { user: { id: string } },
    @Body() dto: CreateReceiptUploadDto,
  ) {
    const refDate = dto.transactionDate
      ? new Date(dto.transactionDate)
      : undefined;
    return this.storageService.createSignedReceiptUpload(
      req.user.id,
      dto.mimeType,
      dto.fileName,
      refDate,
    );
  }

  @Get('read-url')
  createReadUrl(
    @Req() req: { user: { id: string } },
    @Query('path') path: string,
  ) {
    this.assertOwnerPath(req.user.id, path);
    return this.storageService.createSignedReceiptReadUrl(path, 120);
  }

  @Delete()
  remove(@Req() req: { user: { id: string } }, @Query('path') path: string) {
    this.assertOwnerPath(req.user.id, path);
    return this.storageService.removeReceipt(path);
  }

  private assertOwnerPath(userId: string, path: string) {
    const pattern = new RegExp(
      `^${userId}/\\d{4}/(0[1-9]|1[0-2])/[^/]+\\.(jpg|png|webp)$`,
    );
    if (!path || !pattern.test(path)) {
      throw new ForbiddenException(
        'Path file tidak valid atau bukan milik pengguna',
      );
    }
  }
}
