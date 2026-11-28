import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { assertStorageQuota } from './quota';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import * as Minio from 'minio';

/** Документы ГСК и сканы доверенностей: до 20 МБ, только локальный MinIO. */
export const GOV_DOC_MAX_BYTES = 20 * 1024 * 1024;
export const GOV_DOC_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;
export const PROXY_SCAN_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;
/** Фото к заявкам: до 5 МБ, только изображения, до 3 файлов на заявку. */
export const TICKET_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const TICKET_PHOTO_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;
export const TICKET_PHOTO_MAX_COUNT = 3;

const MIME_EXTENSIONS: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

const URL_EXPIRY_SECONDS = 24 * 60 * 60;

@Injectable()
export class GovernanceStorageService implements OnModuleInit {
  private readonly logger = new Logger(GovernanceStorageService.name);
  private readonly client: Minio.Client;
  private readonly publicClient: Minio.Client;
  private readonly bucket: string;

  constructor(private readonly config: ConfigService) {
    const endpoint = config.get<string>('MINIO_ENDPOINT') ?? 'localhost';
    const port = Number(config.get('MINIO_PORT') ?? 9000);
    const useSSL = config.get<string>('MINIO_USE_SSL') === 'true';
    const publicEndpoint = config.get<string>('MINIO_PUBLIC_ENDPOINT') ?? endpoint;
    const publicPort = Number(config.get('MINIO_PUBLIC_PORT') ?? port);
    const publicUseSSL =
      publicEndpoint === endpoint ? useSSL : config.get<string>('MINIO_PUBLIC_USE_SSL') === 'true';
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
      this.logger.warn(`MinIO недоступен при старте: ${String(error)}`);
    }
  }

  /** Ключ объекта в БД; префикс s3:// из демо-seed нормализуется. */
  objectKey(stored: string | null | undefined): string | null {
    if (!stored) return null;
    if (!stored.startsWith('s3://')) return stored;
    const rest = stored.slice('s3://'.length);
    const slash = rest.indexOf('/');
    return slash === -1 ? rest : rest.slice(slash + 1);
  }

  async put(
    prefix: 'documents' | 'proxies' | 'tickets' | 'maintenance' | 'violations',
    ownerId: string,
    file: Express.Multer.File,
  ): Promise<{ key: string; fileName: string; mimeType: string; sizeBytes: number }> {
    const extension = MIME_EXTENSIONS[file.mimetype] ?? 'bin';
    const key = `${prefix}/${ownerId}/${randomUUID()}.${extension}`;
    await assertStorageQuota(this.client, this.bucket, file.size);
    await this.client.putObject(this.bucket, key, file.buffer, file.size, {
      'Content-Type': file.mimetype,
    });
    return {
      key,
      fileName: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
    };
  }

  /** Наружу — только подписанная ссылка с ограниченным сроком жизни. */
  async signedUrl(stored: string | null | undefined): Promise<string | null> {
    const key = this.objectKey(stored);
    if (!key) return null;
    try {
      return await this.publicClient.presignedGetObject(this.bucket, key, URL_EXPIRY_SECONDS);
    } catch (error) {
      this.logger.warn(`Не удалось подписать объект ${key}: ${String(error)}`);
      return null;
    }
  }

  async remove(stored: string | null | undefined): Promise<void> {
    const key = this.objectKey(stored);
    if (!key) return;
    try {
      await this.client.removeObject(this.bucket, key);
    } catch (error) {
      this.logger.warn(`Не удалось удалить объект ${key}: ${String(error)}`);
    }
  }
}
