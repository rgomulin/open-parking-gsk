import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationChannel, canNotify } from '@gsk/shared';
import type {
  NotificationPreferenceView,
  NotificationType as NotificationTypeValue,
  UpdateNotificationPreferenceDto,
} from '@gsk/shared';
import { Observable, Subject } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { MaxService } from './max.service';
import { WebPushService } from './web-push.service';

export interface NotifyInput {
  userId: string;
  type: NotificationTypeValue;
  title: string;
  body: string;
  link?: string | null;
  /** Уникальный ключ события для защиты Cron от повторной доставки. */
  eventKey?: string;
}

export interface NotificationStreamEvent {
  type: 'notification' | 'unread' | '_ping';
  data: unknown;
}

const PREFERENCE_KEYS = [
  'remindMeters',
  'remindInvoices',
  'remindPolls',
  'notifyTickets',
  'notifyVehicleBlock',
  'notifyViolations',
  'notifyProxy',
  'channelInApp',
  'channelMax',
  'channelWebPush',
] as const;

/**
 * Единый диспетчер уведомлений: одна запись в БД и не более одной доставки
 * в каждый канал. Ошибки MAX/Web Push не пробрасываются вызывающему коду.
 */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);
  private readonly streams = new Map<string, Subject<NotificationStreamEvent>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly max: MaxService,
    private readonly webPush: WebPushService,
    private readonly config: ConfigService,
  ) {}

  /** В демо внешние каналы подменяются моком на клиенте — SDK и push не вызываются. */
  private get demoMode(): boolean {
    return this.config.get<string>('DEMO_MODE')?.trim().toLowerCase() === 'true';
  }

  /**
   * Резервирует ключ без отправки уведомления — используется тихими часами Cron:
   * ключ остаётся, поэтому утром не придёт дубль.
   */
  async reserveEventKey(input: {
    userId: string;
    type: NotificationTypeValue;
    eventKey: string;
  }): Promise<boolean> {
    try {
      const result = await this.prisma.reminderLog.createMany({
        data: [{ key: input.eventKey, userId: input.userId, type: input.type as never }],
        skipDuplicates: true,
      });
      return result.count > 0;
    } catch (error: unknown) {
      this.logFailure('reminder key reservation', error);
      return false;
    }
  }

  async notify(input: NotifyInput): Promise<void> {
    try {
      if (input.eventKey && !(await this.reserveEventKey({
        userId: input.userId,
        type: input.type,
        eventKey: input.eventKey,
      }))) {
        return;
      }

      const pref = await this.prisma.notificationPreference.findUnique({
        where: { userId: input.userId },
      });

      if (canNotify(pref, input.type, NotificationChannel.IN_APP)) {
        const row = await this.prisma.notification.create({
          data: {
            userId: input.userId,
            type: input.type as never,
            title: input.title,
            body: input.body,
            link: input.link ?? null,
          },
        });
        this.emit(input.userId, {
          type: 'notification',
          data: { ...row, createdAt: row.createdAt.toISOString() },
        });
        await this.emitUnread(input.userId);
      }

      if (!this.demoMode && canNotify(pref, input.type, NotificationChannel.MAX)) {
        const user = await this.prisma.user.findUnique({
          where: { id: input.userId },
          select: { maxChatId: true },
        });
        if (user?.maxChatId) {
          // 152-ФЗ: во внешние каналы уходит только общий смысл события.
          await this.max.sendMessage(
            user.maxChatId,
            'Новое уведомление ГСК. Подробности в личном кабинете.',
          );
        }
      }

      if (!this.demoMode && canNotify(pref, input.type, NotificationChannel.WEB_PUSH)) {
        await this.webPush.send(input.userId, {
          title: 'ГСК: новое уведомление',
          body: 'Подробности в личном кабинете.',
          link: input.link ?? '/',
        });
      }
    } catch (error: unknown) {
      // Никогда не роняем вызывающую операцию (оплату, заявку, голосование).
      this.logFailure('notification dispatch', error);
    }
  }

  /** Персональный поток SSE: событие уведомления и счётчика непрочитанных. */
  stream(userId: string): Observable<NotificationStreamEvent> {
    let subject = this.streams.get(userId);
    if (!subject) {
      subject = new Subject<NotificationStreamEvent>();
      this.streams.set(userId, subject);
    }
    const target = subject;
    return new Observable<NotificationStreamEvent>((subscriber) => {
      const subscription = target.subscribe(subscriber);
      subscriber.next({ type: '_ping', data: { connected: true } });
      return () => {
        subscription.unsubscribe();
        if (target.observers.length === 0 && this.streams.get(userId) === target) {
          this.streams.delete(userId);
        }
      };
    });
  }

  async emitUnread(userId: string): Promise<void> {
    try {
      const unread = await this.prisma.notification.count({
        where: { userId, isRead: false },
      });
      this.emit(userId, { type: 'unread', data: { unread } });
    } catch (error: unknown) {
      this.logFailure('unread count broadcast', error);
    }
  }

  async markAllRead(userId: string): Promise<number> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    await this.emitUnread(userId);
    return result.count;
  }

  /** Отсутствующая запись = все флаги включены. */
  async preferenceView(userId: string): Promise<NotificationPreferenceView> {
    const pref = await this.prisma.notificationPreference.findUnique({
      where: { userId },
    });
    const record = pref as unknown as Partial<NotificationPreferenceView> | null;
    const view = { userId } as NotificationPreferenceView;
    for (const key of PREFERENCE_KEYS) {
      view[key] = record?.[key] !== false;
    }
    return view;
  }

  async updatePreference(
    userId: string,
    dto: UpdateNotificationPreferenceDto,
  ): Promise<NotificationPreferenceView> {
    const current = await this.preferenceView(userId);
    const next = { ...current, ...dto };
    await this.prisma.notificationPreference.upsert({
      where: { userId },
      create: next,
      update: dto,
    });
    return this.preferenceView(userId);
  }

  private emit(userId: string, event: NotificationStreamEvent): void {
    this.streams.get(userId)?.next(event);
  }

  private logFailure(where: string, error: unknown): void {
    const name = error instanceof Error ? error.name : 'UnknownError';
    this.logger.warn(`${where} failed (${name})`);
  }
}
