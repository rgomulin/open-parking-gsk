import { Global, Module } from '@nestjs/common';
import { GovernanceStorageService } from './storage.service';

@Global()
@Module({
  providers: [GovernanceStorageService],
  exports: [GovernanceStorageService],
})
export class StorageModule {}
