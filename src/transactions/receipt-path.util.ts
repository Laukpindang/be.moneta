import { ForbiddenException } from '@nestjs/common';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function assertOwnerPath(userId: string, path: string): void {
  const pattern = new RegExp(
    `^${escapeRegex(userId)}/\\d{4}/(0[1-9]|1[0-2])/[^/]+\\.(jpg|png|webp)$`,
  );
  if (!path || !pattern.test(path)) {
    throw new ForbiddenException(
      'Path file tidak valid atau bukan milik pengguna',
    );
  }
}
