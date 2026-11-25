import { Module } from '@nestjs/common';
import { FlashCallProvider } from './flash-call.provider';
import { MockFlashCallProvider } from './mock-flash-call.provider';

@Module({
  providers: [{ provide: FlashCallProvider, useClass: MockFlashCallProvider }],
  exports: [FlashCallProvider],
})
export class FlashCallModule {}
