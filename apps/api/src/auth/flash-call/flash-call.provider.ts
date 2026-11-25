/**
 * Абстракция звонка-сброса (Flash Call).
 * Реализация должна быть российским шлюзом: никаких зарубежных сервисов.
 * Для локальной разработки используется MockFlashCallProvider.
 */
export abstract class FlashCallProvider {
  /** Инициирует звонок на номер, код выводится в консоль в mock-реализации. */
  abstract request(phone: string): Promise<{ requestId: string; expiresAt: Date }>;

  /** Проверяет 4-значный код, принятый вызовом. */
  abstract verify(phone: string, code: string): Promise<boolean>;
}
