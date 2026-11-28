import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { AdminController } from './admin.controller';
import { ModerationController } from './moderation.controller';
import { ModerationService } from './moderation.service';
import { SecurityAdminController } from './security-admin.controller';
import { SecurityAdminService } from './security-admin.service';

@Module({
  imports: [NotificationsModule],
  controllers: [AdminController, ModerationController, SecurityAdminController],
  providers: [ModerationService, SecurityAdminService],
})
export class AdminModule {}
