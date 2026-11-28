import { z } from 'zod';

// ==================== УВЕДОМЛЕНИЯ: ТИПЫ, КАНАЛЫ И НАСТРОЙКИ (СПРИНТ 8) ====================

/** Типы событий, по которым создаются уведомления. Должны совпадать с enum Prisma. */
export const NotificationType = {
  METER_REMINDER: 'METER_REMINDER',
  INVOICE: 'INVOICE',
  POLL: 'POLL',
  TICKET: 'TICKET',
  VEHICLE_BLOCK: 'VEHICLE_BLOCK',
  VIOLATION: 'VIOLATION',
  PROXY: 'PROXY',
} as const;
export type NotificationType = (typeof NotificationType)[keyof typeof NotificationType];

export const NotificationChannel = {
  IN_APP: 'IN_APP',
  MAX: 'MAX',
  WEB_PUSH: 'WEB_PUSH',
} as const;
export type NotificationChannel = (typeof NotificationChannel)[keyof typeof NotificationChannel];

/** Флаги настроек, отвечающие за отдельные типы событий. */
export type NotificationEventFlag =
  | 'remindMeters'
  | 'remindInvoices'
  | 'remindPolls'
  | 'notifyTickets'
  | 'notifyVehicleBlock'
  | 'notifyViolations'
  | 'notifyProxy';

/** Флаги настроек, отвечающие за каналы доставки. */
export type NotificationChannelFlag = 'channelInApp' | 'channelMax' | 'channelWebPush';

export const NOTIFICATION_EVENT_FLAG: Record<NotificationType, NotificationEventFlag> = {
  [NotificationType.METER_REMINDER]: 'remindMeters',
  [NotificationType.INVOICE]: 'remindInvoices',
  [NotificationType.POLL]: 'remindPolls',
  [NotificationType.TICKET]: 'notifyTickets',
  [NotificationType.VEHICLE_BLOCK]: 'notifyVehicleBlock',
  [NotificationType.VIOLATION]: 'notifyViolations',
  [NotificationType.PROXY]: 'notifyProxy',
};

export const NOTIFICATION_CHANNEL_FLAG: Record<NotificationChannel, NotificationChannelFlag> = {
  [NotificationChannel.IN_APP]: 'channelInApp',
  [NotificationChannel.MAX]: 'channelMax',
  [NotificationChannel.WEB_PUSH]: 'channelWebPush',
};

export interface NotificationPreferenceView {
  userId: string;
  remindMeters: boolean;
  remindInvoices: boolean;
  remindPolls: boolean;
  notifyTickets: boolean;
  notifyVehicleBlock: boolean;
  notifyViolations: boolean;
  notifyProxy: boolean;
  channelInApp: boolean;
  channelMax: boolean;
  channelWebPush: boolean;
}

export interface NotificationView {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export const notificationTypeSchema = z.enum([
  NotificationType.METER_REMINDER,
  NotificationType.INVOICE,
  NotificationType.POLL,
  NotificationType.TICKET,
  NotificationType.VEHICLE_BLOCK,
  NotificationType.VIOLATION,
  NotificationType.PROXY,
]);

export const notificationChannelSchema = z.enum([
  NotificationChannel.IN_APP,
  NotificationChannel.MAX,
  NotificationChannel.WEB_PUSH,
]);

const notificationFlagSchema = z.object({
  remindMeters: z.boolean(),
  remindInvoices: z.boolean(),
  remindPolls: z.boolean(),
  notifyTickets: z.boolean(),
  notifyVehicleBlock: z.boolean(),
  notifyViolations: z.boolean(),
  notifyProxy: z.boolean(),
  channelInApp: z.boolean(),
  channelMax: z.boolean(),
  channelWebPush: z.boolean(),
});

/** Полная запись настроек (как отдаёт API). Все флаги обязательны. */
export const notificationPreferenceSchema = notificationFlagSchema.extend({
  userId: z.string().min(1),
});

/** PATCH настроек: только переданные флаги меняются, остальные сохраняются. */
export const updateNotificationPreferenceSchema = notificationFlagSchema.partial();

export type NotificationPreferenceDto = z.infer<typeof notificationPreferenceSchema>;
export type UpdateNotificationPreferenceDto = z.infer<typeof updateNotificationPreferenceSchema>;

/**
 * Единая проверка «можно ли отправлять»: отсутствующая запись или отсутствующее поле
 * считается включённым (значение по умолчанию true) — в противном случае старые пользователи
 * без настроек перестали бы получать письма. Отправка разрешена, если включены И флаг события,
 * И флаг канала.
 */
export function canNotify(
  pref: Partial<NotificationPreferenceView> | null | undefined,
  type: NotificationType,
  channel: NotificationChannel,
): boolean {
  if (!pref) return true;
  const eventEnabled = pref[NOTIFICATION_EVENT_FLAG[type]];
  const channelEnabled = pref[NOTIFICATION_CHANNEL_FLAG[channel]];
  return eventEnabled !== false && channelEnabled !== false;
}
