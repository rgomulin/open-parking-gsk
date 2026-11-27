import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { ModerationController } from './moderation.controller';
import { ModerationService } from './moderation.service';

@Module({
  controllers: [AdminController, ModerationController],
  providers: [ModerationService],
})
export class AdminModule {}
