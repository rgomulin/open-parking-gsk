/**
 * Абстракция звонка-сброса (Flash Call).
 * Боевой российский шлюз НЕ подключается: обе сборки работают на эмуляции.
 * Реализация должна быть российским шлюзом только если владелец системы заключит
 * договор и заменит провайдера самостоятельно (отдельный, пропущенный спринт).
 */
export abstract class FlashCallProvider {
  /** Инициирует эмулируемый вызов; код — последние 4 цифры номера. */
  abstract request(phone: string): Promise<{
    requestId: string;
    expiresAt: Date;
    incomingPhone: string;
  }>;

  /** Проверяет 4-значный код в рамках запроса requestId. */
  abstract verify(phone: string, code: string, requestId?: string): Promise<boolean>;
}
