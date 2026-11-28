import { Injectable, Logger } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import { FlashCallProvider } from './flash-call.provider';

interface Challenge {
  phone: string;
  code: string;
  requestId: string;
  incomingPhone: string;
  expiresAt: Date;
}

/**
 * Эмуляция звонка-сброса: настоящий звонок не совершается, «входящий» номер
 * и его последние 4 цифры возвращаются в API для показа на экране входа.
 */
@Injectable()
export class MockFlashCallProvider extends FlashCallProvider {
  private readonly logger = new Logger('FlashCall[EMULATED]');
  private readonly challenges = new Map<string, Challenge>();
  private readonly byPhone = new Map<string, string>();
  private readonly ttlMs = 5 * 60 * 1000;

  async request(phone: string): Promise<{
    requestId: string;
    expiresAt: Date;
    incomingPhone: string;
  }> {
    const code = String(randomInt(0, 10000)).padStart(4, '0');
    const requestId = randomUUID();
    const incomingPhone = this.emulatedIncomingPhone(code);
    const expiresAt = new Date(Date.now() + this.ttlMs);
    this.challenges.set(requestId, { phone, code, requestId, incomingPhone, expiresAt });
    this.byPhone.set(phone, requestId);

    this.logger.warn(
      `ЭМУЛЯЦИЯ звонка-сброса на ${phone}: «входящий» ${incomingPhone}, код ${code} (до ${expiresAt.toLocaleTimeString('ru-RU')})`,
    );
    return { requestId, expiresAt, incomingPhone };
  }

  async verify(phone: string, code: string, requestId?: string): Promise<boolean> {
    const id = requestId ?? this.byPhone.get(phone);
    const challenge = id ? this.challenges.get(id) : undefined;
    if (!challenge || challenge.phone !== phone) return false;
    if (challenge.expiresAt.getTime() < Date.now()) {
      this.forget(challenge);
      return false;
    }
    if (challenge.code !== code) return false;
    this.forget(challenge);
    return true;
  }

  /** Вымышленный номер: код — последние 4 цифры, как у настоящего звонка-сброса. */
  private emulatedIncomingPhone(code: string): string {
    const middle = String(randomInt(0, 1000)).padStart(3, '0');
    return `+7800${middle}${code}`;
  }

  private forget(challenge: Challenge): void {
    this.challenges.delete(challenge.requestId);
    if (this.byPhone.get(challenge.phone) === challenge.requestId) {
      this.byPhone.delete(challenge.phone);
    }
  }
}
