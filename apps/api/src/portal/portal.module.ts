import { Module } from '@nestjs/common';
import { SecurityModule } from '../security/security.module';
import { PortalController } from './portal.controller';
import { PortalService } from './portal.service';

@Module({
  imports: [SecurityModule],
  controllers: [PortalController],
  providers: [PortalService],
})
export class PortalModule {}
