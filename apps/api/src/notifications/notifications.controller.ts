import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Query,
  Sse,
} from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import { updateNotificationPreferenceSchema } from '@gsk/shared';
import type { UpdateNotificationPreferenceDto } from '@gsk/shared';
import { interval, map, merge } from 'rxjs';
import type { Observable } from 'rxjs';
import { z } from 'zod';
import { CurrentUser, type RequestUser } from '../common/current-user.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { MaxService } from './max.service';
import { NotificationService } from './notification.service';
import {
  webPushSubscriptionSchema,
  WebPushService,
  type WebPushSubscriptionDto,
} from './web-push.service';

const maxBindSchema = z
  .object({ code: z.string().regex(/^[A-Za-z0-9_-]{4,64}$/).optional() })
  .strict();

const unsubscribeSchema = z.object({ endpoint: z.string().min(1) });

/** Портальные ручки уведомлений. Префикс задаётся полным путём намеренно. */
@Controller('portal/notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationService,
    private readonly max: MaxService,
    private readonly webPush: WebPushService,
  ) {}

  @Post('read-all')
  async readAll(@CurrentUser() user: RequestUser) {
    return { updated: await this.notifications.markAllRead(user.sub) };
  }

  @Get('preferences')
  preferences(@CurrentUser() user: RequestUser) {
    return this.notifications.preferenceView(user.sub);
  }

  @Patch('preferences')
  updatePreferences(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(updateNotificationPreferenceSchema)) dto: UpdateNotificationPreferenceDto,
  ) {
    return this.notifications.updatePreference(user.sub, dto);
  }

  @Sse('stream')
  stream(@CurrentUser() user: RequestUser): Observable<MessageEvent> {
    return merge(
      this.notifications.stream(user.sub),
      interval(25_000).pipe(
        map(() => ({ type: '_ping', data: { keepAlive: true } })),
      ),
    ).pipe(map((event) => ({ type: event.type, data: event.data }) as MessageEvent));
  }

  // ------------------------------- MAX ------------------------------------

  @Get('max')
  async maxStatus(@CurrentUser() user: RequestUser) {
    // chat_id не отдаётся наружу ни при каких условиях.
    return { isBound: await this.max.isBound(user.sub) };
  }

  /**
   * Два сценария: без body — код ЛК для команды боту /start <code>;
   * с code из бота — привязка chat_id к текущему пользователю.
   */
  @Post('max/bind')
  async bindMax(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(maxBindSchema)) body?: z.infer<typeof maxBindSchema>,
  ) {
    if (body?.code) {
      if (await this.max.bindWithCode(body.code, user.sub)) {
        return { isBound: true };
      }
      const pending = this.max.peekCode(body.code, user.sub);
      if (!pending) throw new BadRequestException('Код привязки не найден или истёк');
      return { code: body.code, ...pending };
    }
    return this.max.issueCode(user.sub);
  }

  @Delete('max')
  async unbindMax(@CurrentUser() user: RequestUser) {
    await this.max.unbindUser(user.sub);
    return { unbound: true };
  }

  // ----------------------------- WEB PUSH ---------------------------------

  @Get('push/vapid-public-key')
  vapidPublicKey() {
    return { publicKey: this.webPush.getPublicKey() };
  }

  @Post('push/subscribe')
  async subscribe(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(webPushSubscriptionSchema)) subscription: WebPushSubscriptionDto,
  ) {
    await this.webPush.subscribe(user.sub, subscription);
    return { ok: true };
  }

  @Delete('push/unsubscribe')
  async unsubscribe(
    @CurrentUser() user: RequestUser,
    @Body() body: unknown,
    @Query('endpoint') endpointQuery?: string,
  ) {
    const endpoint = endpointQuery ?? (body as { endpoint?: unknown } | undefined)?.endpoint;
    const parsed = unsubscribeSchema.safeParse({ endpoint });
    if (!parsed.success) throw new BadRequestException('Укажите endpoint подписки');
    await this.webPush.unsubscribe(user.sub, parsed.data.endpoint);
    return { ok: true };
  }
}
