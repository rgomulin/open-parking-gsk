import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { NotificationType } from '@gsk/shared';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from './notification.service';

const DEFAULT_TIMEZONE = 'Europe/Moscow';
const METER_CRON = process.env.CRON_METER_REMINDER ?? '0 9 * * *';
const INVOICE_CRON = process.env.CRON_INVOICE_REMINDER ?? '0 10 * * *';
const POLL_CRON = process.env.CRON_POLL_REMINDER ?? '0 11 * * *';

export function meterReminderKey(userId: string, period: string): string {
  return `METER:${userId}:${period}`;
}

export function invoiceReminderKey(invoiceId: string): string {
  return `INVOICE:${invoiceId}`;
}

export function pollReminderKey(pollId: string, userId: string, hours: number): string {
  return `POLL:${pollId}:${userId}:${hours}h`;
}

/** Календарный месяц в таймзоне Cron с возможностью сдвига на месяц назад. */
export function periodInTimeZone(
  date: Date,
  timeZone = DEFAULT_TIMEZONE,
  monthOffset = 0,
): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const shifted = new Date(Date.UTC(year, month - 1 + monthOffset, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Тихие часы 22:00–08:00 по Москве: ключ события оставляем, отправку пропускаем. */
export function isQuietHours(date: Date, timeZone = DEFAULT_TIMEZONE): boolean {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === 'hour')?.value);
  return hour >= 22 || hour < 8;
}

@Injectable()
export class NotificationScheduler {
  private readonly logger = new Logger(NotificationScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
  ) {}

  private get timeZone(): string {
    return process.env.CRON_TIMEZONE ?? DEFAULT_TIMEZONE;
  }

  private get pollHours(): number {
    const parsed = Number(process.env.POLL_REMINDER_HOURS ?? '24');
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 24;
  }

  @Cron(METER_CRON, { name: 'meter-reminders', timeZone: process.env.CRON_TIMEZONE ?? DEFAULT_TIMEZONE })
  async meterReminders(): Promise<void> {
    try {
      const period = periodInTimeZone(new Date(), this.timeZone, -1);
      const settings = await this.prisma.systemSettings.findUnique({ where: { id: 1 } });
      const deadline = settings?.meterSubmissionDeadlineDay ?? 10;
      const meters = await this.prisma.meter.findMany({
        where: {
          readings: { none: { period } },
          spot: { owner: { isActive: true } },
        },
        select: { spot: { select: { ownerId: true } } },
        take: 1000,
      });
      const ownerIds = [...new Set(meters.map((meter) => meter.spot.ownerId))];
      const quiet = isQuietHours(new Date(), this.timeZone);

      for (const userId of ownerIds) {
        const eventKey = meterReminderKey(userId, period);
        const input = {
          userId,
          type: NotificationType.METER_REMINDER,
          title: 'Напоминание: передайте показания счётчиков',
          body: `Показания за ${period} нужны до ${deadline}-го числа.`,
          link: '/meters',
        };
        if (quiet) {
          await this.notifications.reserveEventKey({ ...input, eventKey });
        } else {
          await this.notifications.notify({ ...input, eventKey });
        }
      }
    } catch (error: unknown) {
      this.logFailure('meter reminders', error);
    }
  }

  @Cron(INVOICE_CRON, { name: 'invoice-reminders', timeZone: process.env.CRON_TIMEZONE ?? DEFAULT_TIMEZONE })
  async invoiceReminders(): Promise<void> {
    try {
      const invoices = await this.prisma.invoice.findMany({
        where: {
          status: { in: ['UNPAID', 'OVERDUE'] },
          spot: { owner: { isActive: true } },
        },
        select: {
          id: true,
          period: true,
          totalKopecks: true,
          spot: { select: { ownerId: true } },
        },
        take: 1000,
      });
      const quiet = isQuietHours(new Date(), this.timeZone);

      for (const invoice of invoices) {
        const eventKey = invoiceReminderKey(invoice.id);
        const input = {
          userId: invoice.spot.ownerId,
          type: NotificationType.INVOICE,
          title: 'Новая квитанция',
          // Деньги только в копейках; перевод в рубли — задача frontend.
          body: `Квитанция за ${invoice.period} ожидает оплаты. Сумма: ${invoice.totalKopecks} коп.`,
          link: '/invoices',
        };
        if (quiet) {
          await this.notifications.reserveEventKey({ ...input, eventKey });
        } else {
          await this.notifications.notify({ ...input, eventKey });
        }
      }
    } catch (error: unknown) {
      this.logFailure('invoice reminders', error);
    }
  }

  @Cron(POLL_CRON, { name: 'poll-reminders', timeZone: process.env.CRON_TIMEZONE ?? DEFAULT_TIMEZONE })
  async pollReminders(): Promise<void> {
    try {
      const hours = this.pollHours;
      const now = new Date();
      const soon = new Date(now.getTime() + hours * 60 * 60 * 1000);
      const polls = await this.prisma.poll.findMany({
        where: { status: 'ACTIVE', endsAt: { gte: now, lte: soon } },
        select: {
          id: true,
          title: true,
          voterScope: true,
          quorumPercent: true,
          votes: { select: { ownerId: true } },
        },
        take: 100,
      });
      const quiet = isQuietHours(new Date(), this.timeZone);

      for (const poll of polls) {
        const eligibleWhere =
          poll.voterScope === 'MEMBERS_ONLY'
            ? { isActive: true, isMember: true }
            : {
                isActive: true,
                OR: [{ isMember: true }, { isOwnerNonMember: true }],
              };
        const [eligible, users] = await Promise.all([
          this.prisma.user.count({ where: eligibleWhere }),
          this.prisma.user.findMany({ where: eligibleWhere, select: { id: true }, take: 1000 }),
        ]);
        const participants = new Set(poll.votes.map((vote) => vote.ownerId)).size;
        const required = Math.ceil((eligible * Number(poll.quorumPercent)) / 100);
        if (eligible === 0 || participants >= required) continue;

        for (const user of users) {
          const eventKey = pollReminderKey(poll.id, user.id, hours);
          const input = {
            userId: user.id,
            type: NotificationType.POLL,
            title: 'Голосование скоро завершится',
            body: `До завершения голосования «${poll.title}» осталось менее ${hours} ч. Проголосуйте.`,
            link: '/polls',
          };
          if (quiet) {
            await this.notifications.reserveEventKey({ ...input, eventKey });
          } else {
            await this.notifications.notify({ ...input, eventKey });
          }
        }
      }
    } catch (error: unknown) {
      this.logFailure('poll reminders', error);
    }
  }

  private logFailure(where: string, error: unknown): void {
    const name = error instanceof Error ? error.name : 'UnknownError';
    this.logger.warn(`${where} failed (${name})`);
  }
}
