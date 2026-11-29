import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const execFileAsync = promisify(execFile);

export interface DemoStatus {
  demoMode: boolean;
  dataVersion: string;
  maxEmulation: boolean;
  /** Ближайший автоматический сброс демо-базы (ISO), если он включён. */
  nextResetAt: string | null;
  /** Период автоматического сброса в минутах. */
  resetIntervalMinutes: number;
  /** Серверное время в момент ответа — нужно фронтенду для точного отсчёта. */
  serverNow: string;
}

/**
 * Демо-режим: статус доступен анонимно, сброс пересоздаёт данные через тот же
 * seed, что и `pnpm db:seed`, без импорта seed.ts (он выполняется при импорте).
 */
@Injectable()
export class DemoService {
  private readonly logger = new Logger(DemoService.name);

  constructor(private readonly config: ConfigService) {}

  getStatus(): DemoStatus {
    const demoMode = this.isDemoMode();
    const intervalMinutes = this.resetIntervalMinutes();
    return {
      demoMode,
      dataVersion: this.config.get<string>('DEMO_DATA_VERSION')?.trim() || '1',
      // Реальные MAX/Web Push в демо не вызываются; мок чата рисует фронтенд (Спринт 8.2).
      maxEmulation: demoMode,
      nextResetAt: demoMode ? this.nextResetDate(intervalMinutes).toISOString() : null,
      resetIntervalMinutes: intervalMinutes,
      serverNow: new Date().toISOString(),
    };
  }

  private resetIntervalMinutes(): number {
    const raw = Number(this.config.get<string>('DEMO_RESET_INTERVAL_MINUTES') ?? '60');
    return Number.isFinite(raw) && raw > 0 ? raw : 60;
  }

  /**
   * Смещение от UTC для часового пояса cron-сброса. Europe/Moscow = +180 минут
   * и не меняется по DST, поэтому фиксированное смещение корректно.
   */
  private moscowOffsetMinutes(): number {
    const raw = Number(this.config.get<string>('DEMO_RESET_TZ_OFFSET_MINUTES') ?? '180');
    return Number.isFinite(raw) ? raw : 180;
  }

  private nextResetDate(intervalMinutes: number): Date {
    const step = intervalMinutes * 60_000;
    const offset = this.moscowOffsetMinutes() * 60_000;
    const shifted = Date.now() + offset;
    return new Date(Math.floor(shifted / step) * step + step - offset);
  }

  async reset(token?: string): Promise<{ ok: true }> {
    if (!this.isDemoMode()) {
      throw new ServiceUnavailableException(
        'Сброс демо-данных недоступен: включите DEMO_MODE=true',
      );
    }

    // Токен необязателен: без DEMO_RESET_TOKEN сброс разрешён просто в демо-режиме.
    const expectedToken = this.config.get<string>('DEMO_RESET_TOKEN')?.trim();
    if (expectedToken && token !== expectedToken) {
      throw new UnauthorizedException('Неверный демо-токен (заголовок x-demo-token)');
    }

    // API в демо-режиме подключено к демо-БД — тот же URL и используем для seed.
    const databaseUrl = this.config.get<string>('DATABASE_URL')?.trim();
    if (!databaseUrl) {
      throw new ServiceUnavailableException(
        'Сброс демо-данных недоступен: не задан DATABASE_URL демо-БД',
      );
    }

    // Запуск из корня apps/api: здесь лежит prisma/seed.ts и package.json с seed-скриптом.
    const apiRoot = path.resolve(__dirname, '../..');
    try {
      const { stdout, stderr } = await execFileAsync('pnpm', ['exec', 'prisma', 'db', 'seed'], {
        cwd: apiRoot,
        env: { ...process.env, DATABASE_URL: databaseUrl },
        timeout: 120_000,
        maxBuffer: 5 * 1024 * 1024,
      });
      const details = (stderr || stdout)
        .trim()
        .split('\n')
        .filter(Boolean)
        .slice(-5)
        .join(' | ')
        .slice(0, 500);
      this.logger.log(`Демо-данные пересозданы${details ? `: ${details}` : ''}`);
      return { ok: true };
    } catch (error) {
      const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
      this.logger.error(`Не удалось пересоздать демо-данные: ${message}`);
      throw new ServiceUnavailableException(`Не удалось сбросить демо-данные: ${message}`);
    }
  }

  private isDemoMode(): boolean {
    return this.config.get<string>('DEMO_MODE')?.trim().toLowerCase() === 'true';
  }
}
