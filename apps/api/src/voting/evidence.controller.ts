import { Controller, Get, Param } from '@nestjs/common';
import { UserRole } from '@gsk/shared';
import type { EvidencePackage } from '@gsk/shared';
import { Roles } from '../common/roles.decorator';
import { VotingService } from './voting.service';

/** Пакет доказательств для протокола — доступен правлению и администратору. */
@Controller('admin/polls')
export class EvidenceController {
  constructor(private readonly voting: VotingService) {}

  @Get(':pollId/evidence')
  @Roles(UserRole.ADMIN, UserRole.BOARD_MEMBER)
  evidence(@Param('pollId') pollId: string): Promise<EvidencePackage> {
    return this.voting.evidencePackage(pollId);
  }
}
