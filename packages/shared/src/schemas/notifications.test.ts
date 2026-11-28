import { describe, expect, it } from 'vitest';
import {
  NOTIFICATION_CHANNEL_FLAG,
  NOTIFICATION_EVENT_FLAG,
  NotificationChannel,
  NotificationType,
  canNotify,
  notificationPreferenceSchema,
  updateNotificationPreferenceSchema,
  type NotificationChannelFlag,
  type NotificationEventFlag,
  type NotificationPreferenceView,
} from './notifications';

const allTypes = Object.values(NotificationType);
const allChannels = Object.values(NotificationChannel);

function allEnabled(): NotificationPreferenceView {
  return {
    userId: 'user-demo-1',
    remindMeters: true,
    remindInvoices: true,
    remindPolls: true,
    notifyTickets: true,
    notifyVehicleBlock: true,
    notifyViolations: true,
    notifyProxy: true,
    channelInApp: true,
    channelMax: true,
    channelWebPush: true,
  };
}

describe('canNotify — единая семантика настроек уведомлений', () => {
  it('отсутствующая запись (null) означает «всё включено»', () => {
    for (const type of allTypes) {
      for (const channel of allChannels) {
        expect(canNotify(null, type, channel)).toBe(true);
      }
    }
  });

  it('отсутствующая запись (undefined) означает «всё включено»', () => {
    for (const type of allTypes) {
      for (const channel of allChannels) {
        expect(canNotify(undefined, type, channel)).toBe(true);
      }
    }
  });

  it('пустой объект настроек (все поля отсутствуют) означает «всё включено»', () => {
    for (const type of allTypes) {
      for (const channel of allChannels) {
        expect(canNotify({}, type, channel)).toBe(true);
      }
    }
  });

  it('все включённые флаги разрешают любую отправку', () => {
    const pref = allEnabled();
    for (const type of allTypes) {
      for (const channel of allChannels) {
        expect(canNotify(pref, type, channel)).toBe(true);
      }
    }
  });

  const eventCases: Array<[NotificationEventFlag, NotificationType]> = [
    ['remindMeters', NotificationType.METER_REMINDER],
    ['remindInvoices', NotificationType.INVOICE],
    ['remindPolls', NotificationType.POLL],
    ['notifyTickets', NotificationType.TICKET],
    ['notifyVehicleBlock', NotificationType.VEHICLE_BLOCK],
    ['notifyViolations', NotificationType.VIOLATION],
    ['notifyProxy', NotificationType.PROXY],
  ];

  for (const [flag, type] of eventCases) {
    it(`выключенный ${flag} запрещает ${type} во всех каналах`, () => {
      const pref = { ...allEnabled(), [flag]: false } as Partial<NotificationPreferenceView>;
      for (const channel of allChannels) {
        expect(canNotify(pref, type, channel)).toBe(false);
      }
    });
  }

  const channelCases: Array<[NotificationChannelFlag, NotificationChannel]> = [
    ['channelInApp', NotificationChannel.IN_APP],
    ['channelMax', NotificationChannel.MAX],
    ['channelWebPush', NotificationChannel.WEB_PUSH],
  ];

  for (const [flag, channel] of channelCases) {
    it(`выключенный ${flag} запрещает доставку во все типы событий`, () => {
      const pref = { ...allEnabled(), [flag]: false } as Partial<NotificationPreferenceView>;
      for (const type of allTypes) {
        expect(canNotify(pref, type, channel)).toBe(false);
      }
    });
  }

  it('выключенный флаг одного события не блокирует остальные', () => {
    const pref: Partial<NotificationPreferenceView> = { remindMeters: false };
    expect(canNotify(pref, NotificationType.METER_REMINDER, NotificationChannel.IN_APP)).toBe(false);
    expect(canNotify(pref, NotificationType.INVOICE, NotificationChannel.IN_APP)).toBe(true);
    expect(canNotify(pref, NotificationType.PROXY, NotificationChannel.MAX)).toBe(true);
  });

  it('выключенный канал не блокирует другие каналы', () => {
    const pref: Partial<NotificationPreferenceView> = { channelMax: false };
    expect(canNotify(pref, NotificationType.INVOICE, NotificationChannel.MAX)).toBe(false);
    expect(canNotify(pref, NotificationType.INVOICE, NotificationChannel.IN_APP)).toBe(true);
    expect(canNotify(pref, NotificationType.INVOICE, NotificationChannel.WEB_PUSH)).toBe(true);
  });

  it('отсутствующее поле канала при включённом событии трактуется как true', () => {
    const pref: Partial<NotificationPreferenceView> = { remindInvoices: true };
    expect(canNotify(pref, NotificationType.INVOICE, NotificationChannel.WEB_PUSH)).toBe(true);
  });

  it('отсутствующее поле события при включённом канале трактуется как true', () => {
    const pref: Partial<NotificationPreferenceView> = { channelInApp: true };
    expect(canNotify(pref, NotificationType.POLL, NotificationChannel.IN_APP)).toBe(true);
  });

  it('выключенное событие блокирует отправку даже при отсутствии поля канала', () => {
    const pref: Partial<NotificationPreferenceView> = { notifyProxy: false };
    expect(canNotify(pref, NotificationType.PROXY, NotificationChannel.MAX)).toBe(false);
    expect(canNotify(pref, NotificationType.PROXY, NotificationChannel.WEB_PUSH)).toBe(false);
  });

  it('выключенный канал блокирует отправку даже при отсутствии поля события', () => {
    const pref: Partial<NotificationPreferenceView> = { channelWebPush: false };
    expect(canNotify(pref, NotificationType.VIOLATION, NotificationChannel.WEB_PUSH)).toBe(false);
  });

  it('таблицы соответствия покрывают все типы и каналы', () => {
    expect(Object.keys(NOTIFICATION_EVENT_FLAG).sort()).toEqual([...allTypes].sort());
    expect(Object.keys(NOTIFICATION_CHANNEL_FLAG).sort()).toEqual([...allChannels].sort());
    expect(NOTIFICATION_EVENT_FLAG.PROXY).toBe('notifyProxy');
    expect(NOTIFICATION_CHANNEL_FLAG.MAX).toBe('channelMax');
  });
});

describe('Zod-схемы настроек уведомлений', () => {
  it('notificationPreferenceSchema принимает полную запись со всеми десятью флагами', () => {
    const result = notificationPreferenceSchema.parse(allEnabled());
    expect(result).toEqual(allEnabled());
  });

  it('updateNotificationPreferenceSchema оставляет только переданные поля', () => {
    const result = updateNotificationPreferenceSchema.parse({
      remindMeters: false,
      channelMax: false,
    });
    expect(result).toEqual({ remindMeters: false, channelMax: false });
  });

  it('updateNotificationPreferenceSchema отклоняет не-булевы значения', () => {
    expect(() => updateNotificationPreferenceSchema.parse({ notifyProxy: 'no' })).toThrow();
  });
});
