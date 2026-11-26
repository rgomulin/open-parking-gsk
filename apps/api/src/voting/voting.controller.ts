import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import {
  OWNER_PORTAL_ROLES,
  ballotQuerySchema,
  batchVoteSchema,
  castVoteSchema,
} from '@gsk/shared';
import type {
  BallotPreview,
  BallotQueryDto,
  BallotSpot,
  BatchVoteDto,
  CastVoteDto,
  MemberEvidencePackage,
  PollResultsView,
} from '@gsk/shared';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { VotingService } from './voting.service';

/** Охрана не участвует в голосованиях; бухгалтер-собственник голосует через портал. */
@Controller('portal/polls')
@Roles(...OWNER_PORTAL_ROLES)
export class VotingController {
  constructor(private readonly voting: VotingService) {}

  private flags(user: RequestUser) {
    return {
      isMember: user.isMember,
      isOwnerNonMember: user.isOwnerNonMember,
      isStaff: user.isStaff,
    };
  }

  /** Места пользователя + места по подтверждённым доверенностям. */
  @Get(':pollId/ballot-spots')
  ballotSpots(
    @CurrentUser() user: RequestUser,
    @Param('pollId') pollId: string,
  ): Promise<BallotSpot[]> {
    return this.voting.myBallotSpots(user.sub, this.flags(user), pollId);
  }

  /** Итоги собрания доступны и до официального закрытия. */
  @Get(':pollId/results')
  results(@Param('pollId') pollId: string): Promise<PollResultsView> {
    return this.voting.results(pollId);
  }

  @Get(':pollId/ballot')
  ballot(
    @CurrentUser() user: RequestUser,
    @Param('pollId') pollId: string,
    @Query(new ZodPipe(ballotQuerySchema)) query: BallotQueryDto,
  ): Promise<BallotPreview> {
    return this.voting.getBallot(user.sub, this.flags(user), pollId, query);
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
      this.flags(user),
      pollId,
      dto,
      request.ip,
      request.headers['user-agent'],
    );
  }

  /** Один запрос — голоса по всем выбранным местам (своим и по доверенности). */
  @Post(':pollId/votes/batch')
  castVoteBatch(
    @CurrentUser() user: RequestUser,
    @Param('pollId') pollId: string,
    @Body(new ZodPipe(batchVoteSchema)) dto: BatchVoteDto,
    @Req() request: Request,
  ): Promise<{ count: number }> {
    return this.voting.castVoteBatch(
      user.sub,
      this.flags(user),
      pollId,
      dto,
      request.ip,
      request.headers['user-agent'],
    );
  }
}
