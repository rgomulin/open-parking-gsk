import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { guestVoteSchema } from '@gsk/shared';
import type { GuestVoteDto, ProxyVoteAccess, ProxyVoteResult } from '@gsk/shared';
import { Public } from '../common/public.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { ProxiesService } from './proxies.service';

/**
 * Гостевой доступ по токену: без JWT и без согласия 152-ФЗ от представителя.
 * Отдаётся только безопасный DTO для голосования.
 */
@Public()
@Controller('proxy-vote')
export class ProxyVoteController {
  constructor(private readonly proxies: ProxiesService) {}

  @Get(':token')
  access(
    @Param('token') token: string,
    @Req() request: Request,
  ): Promise<ProxyVoteAccess> {
    return this.proxies.getByToken(token, request.ip);
  }

  @Post(':token/polls/:pollId/vote')
  vote(
    @Param('token') token: string,
    @Param('pollId') pollId: string,
    @Body(new ZodPipe(guestVoteSchema)) dto: GuestVoteDto,
    @Req() request: Request,
  ): Promise<ProxyVoteResult> {
    return this.proxies.voteByToken(token, pollId, dto, request.ip);
  }
}
