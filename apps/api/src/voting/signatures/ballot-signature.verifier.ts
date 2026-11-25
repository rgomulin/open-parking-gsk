import type { SignatureMethod, SignatureVerificationMode } from '@prisma/client';

export interface VerifySignatureInput {
  ballotHash: string;
  signature: string;
  certificate: string;
  timestampToken?: string | null;
}

export interface VerifySignatureResult {
  verified: boolean;
  method: SignatureMethod;
  verificationMode: SignatureVerificationMode;
  signerName: string | null;
  signerSnils: string | null;
  reason?: string;
}

/**
 * Абстракция проверки подписи бюллетеня.
 * Реальная реализация должна проверять УКЭП через доверенные сервисы ФНС/НУЦ,
 * сертификат на отзыв и квалифицированную метку времени.
 */
export abstract class BallotSignatureVerifier {
  abstract verify(input: VerifySignatureInput): Promise<VerifySignatureResult>;
}
