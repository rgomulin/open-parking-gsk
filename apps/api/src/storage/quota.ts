import { BadRequestException } from '@nestjs/common';
import type * as Minio from 'minio';
import { DEMO_MAX_STORAGE_BYTES } from '../common/limits';

/** Суммарный размер всех объектов бакета перед новой загрузкой. */
export async function assertStorageQuota(
  client: Minio.Client,
  bucket: string,
  incomingBytes: number,
): Promise<void> {
  let used = 0;
  for await (const object of client.listObjectsV2(bucket, '', true)) {
    used += object.size ?? 0;
  }

  if (used + incomingBytes > DEMO_MAX_STORAGE_BYTES) {
    const usedMb = Math.round(used / (1024 * 1024));
    const limitMb = Math.round(DEMO_MAX_STORAGE_BYTES / (1024 * 1024));
    throw new BadRequestException(
      `Превышен лимит хранилища демо: занято ${usedMb} МБ из ${limitMb} МБ`,
    );
  }
}
