import { Module } from '@nestjs/common';
import { ProxyVoteController } from './proxy-vote.controller';
import { ProxiesController } from './proxies.controller';
import { ProxiesService } from './proxies.service';

@Module({
  controllers: [ProxiesController, ProxyVoteController],
  providers: [ProxiesService],
  exports: [ProxiesService],
})
export class ProxiesModule {}
