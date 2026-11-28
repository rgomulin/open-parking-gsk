import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { assertStorageQuota } from '../storage/quota';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import * as Minio from 'minio';

/** Фото счётчика: до 5 МБ, только изображения, хранятся в локальном MinIO. */
export const METER_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const METER_PHOTO_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;

const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
};
const PHOTO_EXPIRY_SECONDS = 24 * 60 * 60;

@Injectable()
export class MeterStorageService implements OnModuleInit {
  private readonly logger = new Logger(MeterStorageService.name);
  private readonly client: Minio.Client;
  private readonly publicClient: Minio.Client;
  private readonly bucket: string;

  constructor(private readonly config: ConfigService) {
    const endpoint = config.get<string>('MINIO_ENDPOINT') ?? 'localhost';
    const port = Number(config.get('MINIO_PORT') ?? 9000);
    const useSSL = config.get('MINIO_USE_SSL') === 'true';
    // Для подписанных ссылок можно задать адрес, доступный браузеру (например, reverse proxy).
    const publicEndpoint = config.get<string>('MINIO_PUBLIC_ENDPOINT') ?? endpoint;
    const publicPort = Number(config.get('MINIO_PUBLIC_PORT') ?? port);
    const publicUseSSL =
      publicEndpoint === endpoint ? useSSL : config.get('MINIO_PUBLIC_USE_SSL') === 'true';
    const accessKey = config.get<string>('MINIO_ROOT_USER') ?? 'minioadmin';
    const secretKey = config.get<string>('MINIO_ROOT_PASSWORD') ?? 'minioadmin';
    this.bucket = config.get<string>('MINIO_BUCKET') ?? 'gsk-docs';

    this.client = new Minio.Client({ endPoint: endpoint, port, useSSL, accessKey, secretKey });
    this.publicClient = new Minio.Client({
      endPoint: publicEndpoint,
      port: publicPort,
      useSSL: publicUseSSL,
      accessKey,
      secretKey,
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      if (!(await this.client.bucketExists(this.bucket))) {
        await this.client.makeBucket(this.bucket, 'us-east-1');
      }
    } catch (error) {
      // Приложение продолжает работать без фото: ошибка проявится при загрузке.
      this.logger.warn(`MinIO недоступен при старте: ${String(error)}`);
    }
  }

  async putMeterPhoto(meterId: string, file: Express.Multer.File): Promise<string> {
    const extension = MIME_EXTENSIONS[file.mimetype] ?? 'bin';
    const objectName = `meters/${meterId}/${randomUUID()}.${extension}`;
    await assertStorageQuota(this.client, this.bucket, file.size);
    await this.client.putObject(this.bucket, objectName, file.buffer, file.size, {
      'Content-Type': file.mimetype,
    });
    return objectName;
  }

  /** Удаление ошибочно загруженного фото из локального MinIO. */
  async removeObject(objectName: string): Promise<void> {
    try {
      await this.client.removeObject(this.bucket, objectName);
    } catch (error) {
      // Фото уже откреплено в БД: отсутствие объекта в MinIO не блокирует ответ.
      this.logger.warn(`Не удалось удалить фото ${objectName}: ${String(error)}`);
    }
  }

  /** Наружу отдаём только подписанную ссылку с ограниченным сроком жизни. */
  async signedUrl(objectName: string | null | undefined): Promise<string | null> {
    if (!objectName) return null;
    try {
      return await this.publicClient.presignedGetObject(
        this.bucket,
        objectName,
        PHOTO_EXPIRY_SECONDS,
      );
    } catch (error) {
      this.logger.warn(`Не удалось подписать фото ${objectName}: ${String(error)}`);
      return null;
    }
  }
}
