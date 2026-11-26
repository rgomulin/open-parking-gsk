import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ballotQuerySchema, castVoteSchema } from '@gsk/shared';
import type { BallotPreview, BallotQueryDto, CastVoteDto, MemberEvidencePackage } from '@gsk/shared';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { VotingService } from './voting.service';

@Controller('portal/polls')
export class VotingController {
  constructor(private readonly voting: VotingService) {}

  @Get(':pollId/ballot')
  ballot(
    @CurrentUser() user: RequestUser,
    @Param('pollId') pollId: string,
    @Query(new ZodPipe(ballotQuerySchema)) query: BallotQueryDto,
  ): Promise<BallotPreview> {
    return this.voting.getBallot(user.sub, {
      isMember: user.isMember,
      isOwnerNonMember: user.isOwnerNonMember,
      isStaff: user.isStaff,
    }, pollId, query);
  }

  /** Пакет для пайщика: обезличенные итоги и только его бюллетени. */
  @Get(':pollId/my-evidence')
  myEvidence(
    @CurrentUser() user: RequestUser,
    @Param('pollId') pollId: string,
  ): Promise<MemberEvidencePackage> {
    return this.voting.memberEvidencePackage(pollId, user.sub);
  }

  /** Подписание и приём бюллетеня: подпись проверяется на бэкенде до записи голоса. */
  @Post(':pollId/votes')
  castVote(
    @CurrentUser() user: RequestUser,
    @Param('pollId') pollId: string,
    @Body(new ZodPipe(castVoteSchema)) dto: CastVoteDto,
    @Req() request: Request,
  ) {
    return this.voting.castVote(
      user.sub,
      {
      isMember: user.isMember,
      isOwnerNonMember: user.isOwnerNonMember,
      isStaff: user.isStaff,
    },
      pollId,
      dto,
      request.ip,
      request.headers['user-agent'],
    );
  }
}
