import { Module } from '@nestjs/common';
import { MaxWebhookController } from './max-webhook.controller';
import { MaxService } from './max.service';
import { NotificationScheduler } from './notification-scheduler.service';
import { NotificationService } from './notification.service';
import { NotificationsController } from './notifications.controller';
import { WebPushService } from './web-push.service';

@Module({
  controllers: [NotificationsController, MaxWebhookController],
  providers: [NotificationService, MaxService, WebPushService, NotificationScheduler],
  exports: [NotificationService, MaxService, WebPushService],
})
export class NotificationsModule {}
