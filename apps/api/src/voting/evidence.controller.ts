import { Controller, Get, Param, Query } from '@nestjs/common';
import { UserRole, memberEvidenceQuerySchema } from '@gsk/shared';
import type { EvidencePackage, MemberEvidenceQueryDto, MemberEvidencePackage } from '@gsk/shared';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
import { Roles } from '../common/roles.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { VotingService } from './voting.service';

/** Пакеты доказательств для протокола — доступны правлению, председателю и администратору. */
@Controller('admin/polls')
export class EvidenceController {
  constructor(private readonly voting: VotingService) {}

  @Get(':pollId/evidence')
  @Roles(UserRole.ADMIN, UserRole.CHAIRMAN, UserRole.BOARD_MEMBER)
  evidence(@Param('pollId') pollId: string): Promise<EvidencePackage> {
    return this.voting.evidencePackage(pollId);
  }

  /**
   * Пакет для конкретного пайщика: его итоги и только его бюллетени.
   * Правление/председатель/администратор могут подготовить его и передать пайщику.
   */
  @Get(':pollId/member-evidence')
  @Roles(UserRole.ADMIN, UserRole.CHAIRMAN, UserRole.BOARD_MEMBER)
  memberEvidence(
    @CurrentUser() current: RequestUser,
    @Param('pollId') pollId: string,
    @Query(new ZodPipe(memberEvidenceQuerySchema)) query: MemberEvidenceQueryDto,
  ): Promise<MemberEvidencePackage> {
    return this.voting.memberEvidencePackage(pollId, query.userId, current.sub);
  }
}
