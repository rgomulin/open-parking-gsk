import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { DemoController } from './demo.controller';
import { DemoNotificationsController } from './demo-notifications.controller';
import { DemoService } from './demo.service';

@Module({
  imports: [NotificationsModule],
  controllers: [DemoController, DemoNotificationsController],
  providers: [DemoService],
})
export class DemoModule {}
