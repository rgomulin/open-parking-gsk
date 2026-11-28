/**
 * Лёгкая шина событий для «колокольчика» и демо-эмуляции MAX.
 * Демо-мок-слой и живой SSE-поток приходят сюда одним и тем же сигналом,
 * поэтому UI обновляется одинаково в обоих режимах.
 */
export const NOTIFICATION_EVENT = 'gsk:notification';
export const NOTIFICATIONS_READ_EVENT = 'gsk:notifications-read';
export const PREFERENCES_SAVED_EVENT = 'gsk:preferences-saved';

/** Обезличенный сигнал: в нём нет ФИО, телефонов, госномеров и сумм. */
export interface NotificationSignal {
  id?: string;
  type?: string;
  title?: string;
  body?: string;
  unreadNotifications?: number;
  unread?: number;
  count?: number;
}

export function emitNotificationSignal(signal: NotificationSignal): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<NotificationSignal>(NOTIFICATION_EVENT, { detail: signal }));
}

/** Смысл события для чата MAX — только общая формулировка, детали — в ЛК (152-ФЗ). */
const MAX_TEXT_BY_TYPE: Record<string, string> = {
  METER_REMINDER: 'Напоминание: пора передать показания счётчиков',
  INVOICE: 'Новое уведомление по квитанции',
  POLL: 'Голосование скоро завершается',
  TICKET: 'Статус вашей заявки изменён',
  VEHICLE_BLOCK: 'Сообщение по вашему автомобилю',
  VIOLATION: 'Новое уведомление по нарушению',
  PROXY: 'Новое уведомление по доверенности',
};

export function maxChatTextFor(signal: NotificationSignal): string {
  const prefix = signal.type ? MAX_TEXT_BY_TYPE[signal.type] : undefined;
  return `${prefix ?? 'Новое уведомление ГСК'}. Подробности — в личном кабинете.`;
}
