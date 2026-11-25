import { Injectable, Logger } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import { FlashCallProvider } from './flash-call.provider';

interface Challenge {
  code: string;
  requestId: string;
  expiresAt: Date;
}

/**
 * Мок-реализация для локальной разработки: печатает 4-значный код
 * в консоли бэкенда и хранит его в памяти 5 минут.
 */
@Injectable()
export class MockFlashCallProvider extends FlashCallProvider {
  private readonly logger = new Logger('FlashCall[MOCK]');
  private readonly challenges = new Map<string, Challenge>();
  private readonly ttlMs = 5 * 60 * 1000;

  async request(phone: string): Promise<{ requestId: string; expiresAt: Date }> {
    const code = String(randomInt(0, 10000)).padStart(4, '0');
    const requestId = randomUUID();
    const expiresAt = new Date(Date.now() + this.ttlMs);
    this.challenges.set(phone, { code, requestId, expiresAt });

    this.logger.warn(`Звонок-сброс на ${phone}: код ${code} (до ${expiresAt.toLocaleTimeString('ru-RU')})`);
    return { requestId, expiresAt };
  }

  async verify(phone: string, code: string): Promise<boolean> {
    const challenge = this.challenges.get(phone);
    if (!challenge || challenge.expiresAt.getTime() < Date.now()) {
      this.challenges.delete(phone);
      return false;
    }
    if (challenge.code !== code) return false;
    this.challenges.delete(phone);
    return true;
  }
}
