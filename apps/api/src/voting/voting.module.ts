import { Module } from '@nestjs/common';
import { BallotSignatureVerifier } from './signatures/ballot-signature.verifier';
import { MockBallotSignatureVerifier } from './signatures/mock-ballot-signature.verifier';
import { EvidenceController } from './evidence.controller';
import { PollAdminController } from './poll-admin.controller';
import { PollAdminService } from './poll-admin.service';
import { VotingController } from './voting.controller';
import { VotingService } from './voting.service';

@Module({
  controllers: [VotingController, EvidenceController, PollAdminController],
  providers: [
    VotingService,
    PollAdminService,
    { provide: BallotSignatureVerifier, useClass: MockBallotSignatureVerifier },
  ],
  exports: [VotingService, PollAdminService],
})
export class VotingModule {}
