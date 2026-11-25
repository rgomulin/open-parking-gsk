import { Module } from '@nestjs/common';
import { MetersController } from './meters.controller';
import { MeterStorageService } from './meter-storage.service';
import { MetersService } from './meters.service';

@Module({
  controllers: [MetersController],
  providers: [MetersService, MeterStorageService],
  exports: [MetersService],
})
export class MetersModule {}
