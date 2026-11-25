import { Module } from '@nestjs/common';
import { BallotSignatureVerifier } from './signatures/ballot-signature.verifier';
import { MockBallotSignatureVerifier } from './signatures/mock-ballot-signature.verifier';
import { EvidenceController } from './evidence.controller';
import { VotingController } from './voting.controller';
import { VotingService } from './voting.service';

@Module({
  controllers: [VotingController, EvidenceController],
  providers: [
    VotingService,
    { provide: BallotSignatureVerifier, useClass: MockBallotSignatureVerifier },
  ],
  exports: [VotingService],
})
export class VotingModule {}
