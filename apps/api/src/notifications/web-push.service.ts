import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import * as webpush from 'web-push';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';

export const webPushSubscriptionSchema = z.object({
  endpoint: z.string().min(1),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export type WebPushSubscriptionDto = z.infer<typeof webPushSubscriptionSchema>;

export interface WebPushPayload {
  title: string;
  body: string;
  link?: string | null;
}

/** Web Push (VAPID). Приватный ключ остаётся на бэкенде, наружу — только публичный. */
@Injectable()
export class WebPushService implements OnModuleInit {
  private readonly logger = new Logger(WebPushService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    const publicKey = this.config.get<string>('VAPID_PUBLIC_KEY');
    const privateKey = this.config.get<string>('VAPID_PRIVATE_KEY');
    if (!publicKey || !privateKey) return;
    this.configure(publicKey, privateKey);
  }

  getPublicKey(): string {
    return this.config.get<string>('VAPID_PUBLIC_KEY') ?? '';
  }

  private configure(publicKey: string, privateKey: string): void {
    const subject =
      this.config.get<string>('VAPID_SUBJECT') ?? 'mailto:admin@example.invalid';
    webpush.setVapidDetails(subject, publicKey, privateKey);
  }

  async subscribe(userId: string, subscription: WebPushSubscriptionDto): Promise<void> {
    const current = await this.load(userId);
    const next = [
      ...current.filter((item) => item.endpoint !== subscription.endpoint),
      subscription,
    ];
    await this.save(userId, next);
  }

  async unsubscribe(userId: string, endpoint: string): Promise<void> {
    const current = await this.load(userId);
    await this.save(
      userId,
      current.filter((item) => item.endpoint !== endpoint),
    );
  }

  /** Доставка только обезличенного смысла: FIO, телефоны, номера и суммы не уходят. */
  async send(userId: string, payload: WebPushPayload): Promise<void> {
    const publicKey = this.config.get<string>('VAPID_PUBLIC_KEY');
    const privateKey = this.config.get<string>('VAPID_PRIVATE_KEY');
    if (!publicKey || !privateKey) return;
    this.configure(publicKey, privateKey);

    const subscriptions = await this.load(userId);
    if (subscriptions.length === 0) return;

    const body = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.link ?? '/',
    });
    const deadEndpoints: string[] = [];
    for (const subscription of subscriptions) {
      try {
        await webpush.sendNotification(
          subscription as webpush.PushSubscription,
          body,
          { TTL: 60 },
        );
      } catch (error: unknown) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          deadEndpoints.push(subscription.endpoint);
        } else {
          this.logFailure('Web Push delivery', error);
        }
      }
    }
    if (deadEndpoints.length > 0) {
      const alive = (await this.load(userId)).filter(
        (item) => !deadEndpoints.includes(item.endpoint),
      );
      await this.save(userId, alive);
    }
  }

  private async load(userId: string): Promise<WebPushSubscriptionDto[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { webPushSubs: true },
    });
    const raw = user?.webPushSubs;
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (item): item is WebPushSubscriptionDto => webPushSubscriptionSchema.safeParse(item).success,
    );
  }

  private async save(userId: string, subscriptions: WebPushSubscriptionDto[]): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { webPushSubs: subscriptions as unknown as Prisma.InputJsonValue },
    });
  }

  private logFailure(where: string, error: unknown): void {
    const name = error instanceof Error ? error.name : 'UnknownError';
    this.logger.warn(`${where} failed (${name})`);
  }
}
