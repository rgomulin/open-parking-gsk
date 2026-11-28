import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { SecurityModule } from '../security/security.module';
import { PortalController } from './portal.controller';
import { PortalService } from './portal.service';

@Module({
  imports: [SecurityModule, NotificationsModule],
  controllers: [PortalController],
  providers: [PortalService],
})
export class PortalModule {}
