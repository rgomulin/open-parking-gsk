import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { notificationTypeSchema } from '@gsk/shared';
import { z } from 'zod';
import { CurrentUser, type RequestUser } from '../common/current-user.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { NotificationService } from '../notifications/notification.service';

const emulateSchema = z.object({
  type: notificationTypeSchema.default('METER_REMINDER'),
});

/**
 * Эмуляция доставки в демо с бэкендом: создаёт настоящее уведомление в БД,
 * которое приходит через SSE и открывает мок чата MAX на клиенте.
 * Внешние вызовы (MAX, Web Push) в DEMO_MODE отключены в NotificationService.
 */
@Controller('demo/notifications')
export class DemoNotificationsController {
  constructor(
    private readonly config: ConfigService,
    private readonly notifications: NotificationService,
  ) {}

  @Post('emulate')
  @HttpCode(HttpStatus.OK)
  async emulate(
    @CurrentUser() user: RequestUser,
    @Body(new ZodPipe(emulateSchema)) dto: z.infer<typeof emulateSchema>,
  ) {
    if (this.config.get<string>('DEMO_MODE')?.trim().toLowerCase() !== 'true') {
      throw new ServiceUnavailableException('Эмуляция доступна только при DEMO_MODE=true');
    }
    await this.notifications.notify({
      userId: user.sub,
      type: dto.type,
      title: 'Демо-уведомление ГСК',
      body: 'Сообщение показано в моке чата MAX. В телефон ничего не отправляется.',
      link: '/profile',
    });
    return { ok: true, type: dto.type, delivery: 'EMULATED' };
  }
}
