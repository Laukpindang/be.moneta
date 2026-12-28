import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';
import { SUPABASE_ADMIN } from '../supabase/supabase.module';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

@Injectable()
export class StorageService {
  private readonly bucket: string;

  constructor(
    @Inject(SUPABASE_ADMIN) private readonly supabase: SupabaseClient,
    config: ConfigService,
  ) {
    this.bucket =
      config.get<string>('SUPABASE_RECEIPTS_BUCKET') ?? 'storage-moneta';
  }

  private sanitizeBaseName(fileName: string): string {
    const withoutPath = fileName.split(/[/\\]/).pop() ?? 'receipt';
    const base = withoutPath.replace(/\.[^/.]+$/, '');
    const cleaned = base
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);

    return cleaned || 'receipt';
  }

  buildReceiptPath(
    userId: string,
    mimeType: string,
    fileName: string,
    referenceDate: Date = new Date(),
  ): string {
    const ext = MIME_TO_EXT[mimeType];
    if (!ext) {
      throw new BadRequestException('Tipe gambar tidak didukung');
    }

    const year = referenceDate.getUTCFullYear().toString();
    const month = String(referenceDate.getUTCMonth() + 1).padStart(2, '0');
    const safeName = this.sanitizeBaseName(fileName);
    const uniqueSuffix = randomUUID().slice(0, 8);

    return `${userId}/${year}/${month}/${safeName}-${uniqueSuffix}.${ext}`;
  }

  async createSignedReceiptUpload(
    userId: string,
    mimeType: string,
    fileName: string,
    referenceDate?: Date,
  ) {
    const path = this.buildReceiptPath(
      userId,
      mimeType,
      fileName,
      referenceDate,
    );

    const { data, error } = await this.supabase.storage
      .from(this.bucket)
      .createSignedUploadUrl(path);

    if (error) {
      throw new InternalServerErrorException(
        `Gagal membuat signed upload URL: ${error.message}`,
      );
    }

    return {
      bucket: this.bucket,
      path,
      signedUrl: data.signedUrl,
      token: data.token,
    };
  }

  async createSignedReceiptReadUrl(path: string, expiresIn = 120) {
    const { data, error } = await this.supabase.storage
      .from(this.bucket)
      .createSignedUrl(path, expiresIn);

    if (error) {
      throw new InternalServerErrorException(
        `Gagal membuat signed read URL: ${error.message}`,
      );
    }

    return {
      url: data.signedUrl,
      expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    };
  }

  async removeReceipt(path: string) {
    const { error } = await this.supabase.storage
      .from(this.bucket)
      .remove([path]);

    if (error) {
      throw new InternalServerErrorException(
        `Gagal menghapus file struk: ${error.message}`,
      );
    }
  }
}
