import { Injectable, Logger } from '@nestjs/common';
import { BallotSignatureVerifier, VerifySignatureInput, VerifySignatureResult } from './ballot-signature.verifier';

interface MockEnvelope {
  ballotHash?: string;
  signerName?: string;
  signerSnils?: string;
}

/**
 * Мок-верификатор для локальной разработки. Проверяет только соответствие хеша
 * и структуру «конверта». НЕ является юридически значимой проверкой УКЭП —
 * результат помечается как verificationMode = MOCK и попадает в пакет доказательств.
 */
@Injectable()
export class MockBallotSignatureVerifier extends BallotSignatureVerifier {
  private readonly logger = new Logger('BallotSignature[MOCK]');

  async verify(input: VerifySignatureInput): Promise<VerifySignatureResult> {
    this.logger.warn('ДЕМО: проверка УКЭП имитируется, результат не имеет юридической силы');

    let envelope: MockEnvelope;
    try {
      envelope = JSON.parse(Buffer.from(input.signature, 'base64').toString('utf8')) as MockEnvelope;
    } catch {
      return this.rejected('Не удалось разобрать mock-подпись');
    }

    if (envelope.ballotHash !== input.ballotHash) {
      return this.rejected('Подпись не соответствует хешу бюллетеня');
    }
    if (!input.certificate) {
      return this.rejected('Отсутствует сертификат');
    }

    return {
      verified: true,
      method: 'ENHANCED_QUALIFIED',
      verificationMode: 'MOCK',
      signerName: envelope.signerName ?? null,
      signerSnils: envelope.signerSnils ?? null,
    };
  }

  private rejected(reason: string): VerifySignatureResult {
    return {
      verified: false,
      method: 'ENHANCED_QUALIFIED',
      verificationMode: 'MOCK',
      signerName: null,
      signerSnils: null,
      reason,
    };
  }
}
